// Host screens: answer reveal, category awards, overall podium, review queue.
// Shown on a 1280x720 stage that is scaled to fit the window (screen-share friendly).
(function () {
  'use strict';
  var h = UI.h, stage = document.getElementById('stage');
  var D = null, slides = [], si = 0, pStep = 0, panel = false, wpanel = false, lpanel = false, editing = null, pass = '', busy = {};
  var audio = null;

  // ---------- stage scaling ----------
  function fit() {
    var k = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    stage.style.transform = 'translate(-50%,-50%) scale(' + k + ')';
  }
  window.addEventListener('resize', fit); fit();

  // ---------- data ----------
  function load(p) {
    return UI.api({ action: 'hostData', passcode: p }).then(function (r) {
      if (!r.ok) throw r;
      return fetch('questions.public.json?v=12').then(function (x) { return x.json(); }).then(function (pub) {
        var a = pub.rounds.map(function (x) { return x.id; }).join(), b = r.key.rounds.map(function (x) { return x.id; }).join();
        if (a !== b) alert('Your Google Sheet is running an OLD Code.gs (its rounds do not match this site), so review items will be tagged to the wrong rounds.\n\nIn Apps Script: paste the newest Code.gs, then Deploy > Manage deployments > Edit > Version: New version > Deploy.');
        return r;
      }).catch(function () { return r; });
    });
  }
  function apply(data) {
    D = data;
    D.itemById = {}; D.items.forEach(function (it) { D.itemById[it.id] = it; });
    D.byItem = {}; D.answers.forEach(function (a) { (D.byItem[a.i] = D.byItem[a.i] || []).push(a); });
    slides = [{ t: 'intro' }];
    D.key.rounds.forEach(function (r, ri) {
      r.questions.forEach(function (q, i) { slides.push({ t: 'reveal', ri: ri, r: r, q: q, i: i }); });
      if (r.award) slides.push({ t: 'award', ri: ri, r: r });
    });
    slides.push({ t: 'recap' }, { t: 'podium' });
    if (si >= slides.length) si = slides.length - 1;
  }

  // ---------- login ----------
  function login(msg) {
    stage.textContent = '';
    var inp = h('input', { class: 'txt', type: 'password', autocomplete: 'current-password', placeholder: 'Host passcode', 'aria-label': 'Host passcode' });
    var out = h('p', { class: 'err', style: { display: msg ? 'block' : 'none' } }, msg || '');
    stage.appendChild(h('div', { class: 'login' }, h('form', { onsubmit: function (e) {
      e.preventDefault();
      out.style.display = 'none';
      load(inp.value).then(function (d) { pass = inp.value; try { sessionStorage.setItem('trivia.host', pass); } catch (x) {} apply(d); render(); })
        .catch(function (r) {
          if (r instanceof Error) console.error(r);
          out.style.display = 'block';
          out.textContent = r && r.error === 'no_passcode_set' ? 'No host passcode is set in the sheet’s Config tab.' : r && r.error === 'bad_passcode' ? 'That passcode is not right.' : 'Could not reach the sheet. Try again.';
        });
    } }, h('div', { class: 'eyebrow' }, 'Host only'), h('h1', null, 'Awards ceremony'), inp, out, h('button', { class: 'hbtn primary', type: 'submit', style: { justifyContent: 'center' } }, 'Enter'))));
    inp.focus();
  }

  // ---------- helpers ----------
  function pillFor(r, big) { return h('span', { class: 'hpill', style: { '--rc': r.color, '--fg': r.fg } }, h('span', { class: 'n' }, r.number == null ? '+' : r.number), r.name); }
  function names(list) { return list.map(function (a) { return a.p; }).sort(function (a, b) { return a.localeCompare(b); }).join(' · '); }
  function answeredBy(ids) {
    var seen = {};
    ids.forEach(function (id) { (D.byItem[id] || []).forEach(function (a) { if (a.a) seen[a.p] = 1; }); });
    return Object.keys(seen).length;
  }
  function stopAudio() { if (audio) { audio.pause(); audio = null; } }

  function footer(extra) {
    var q = D.queue.length;
    var atEnd = si === slides.length - 1 && (slides[si].t !== 'podium' || pStep >= podiumSteps().length);
    return h('div', { class: 'hfoot' },
      h('span', { class: 'hgroup' },
        h('button', { class: 'hbtn q', type: 'button', onclick: function () { panel = true; render(); } }, 'Review', q ? h('span', { class: 'badge' }, q) : null),
        h('button', { class: 'hbtn', type: 'button', title: 'Host-only view of every player\'s scores (L)', onclick: function () { lpanel = true; render(); } }, 'Leaderboard'),
        h('button', { class: 'hbtn', type: 'button', title: 'Change who wins an award (W)', onclick: function () { wpanel = true; render(); } }, 'Winners'),
        h('button', { class: 'hbtn', type: 'button', title: 'Reload scores from the sheet', onclick: refresh }, 'Refresh'),
        extra || null),
      h('span', { class: 'hgroup' },
        h('span', null, (si + 1) + ' / ' + slides.length),
        h('button', { class: 'hbtn', type: 'button', onclick: prev, disabled: si === 0 && pStep === 0 }, 'Previous'),
        h('button', { class: 'hbtn primary', type: 'button', onclick: next, disabled: atEnd }, nextLabel())));
  }
  function nextLabel() {
    var s = slides[si];
    if (s.t === 'podium') { var st = podiumSteps(); return pStep < st.length ? 'Reveal ' + ordinal(st[pStep]) : 'Done'; }
    if (s.t === 'intro') return 'Start';
    if (s.t === 'award') return 'Next round';
    var n = slides[si + 1];
    return n && n.t === 'award' ? 'Round winner' : n && n.t === 'recap' ? 'Category recap' : n && n.t === 'podium' ? 'Overall awards' : 'Next question';
  }
  function ordinal(n) { return n === 1 ? '1st' : n === 2 ? '2nd' : '3rd'; }

  // ---------- slides ----------
  function intro() {
    var counts = D.players.length;
    return h('div', { class: 'dark' }, h('div', { class: 'hf' }, h('div', { class: 'hb' }, h('div', { class: 'hi' },
      h('div', { class: 'centered' },
        h('div', { class: 'eyebrow' }, 'Virtual Christmas Game Night'),
        h('h1', { style: { fontSize: '96px', lineHeight: '.95' } }, 'Christmas', h('br'), 'Trivia'),
        h('div', { class: 'award-pts' }, 'Answer reveal and awards ceremony' + (D.gameDate ? ' · ' + D.gameDate : '')),
        h('div', { class: 'hmeta', style: { opacity: .8 } }, UI.plural(counts, 'player') + ' played')),
      footer()))));
  }

  function reveal(s) {
    var r = s.r, q = s.q, items = D.items.filter(function (x) { return x.qid === q.id; });
    var mains = items.filter(function (x) { return x.kind !== 'bonus'; }), bonus = items.filter(function (x) { return x.kind === 'bonus'; })[0];
    var m = answeredBy(mains.map(function (x) { return x.id; }));
    var wordUp = q.type === 'tune' ? 'Clip' : 'Question';
    var head = h('div', { class: 'htop' }, pillFor(r), h('span', { class: 'hmeta' }, wordUp + ' ' + (s.i + 1) + ' of ' + r.questions.length + ' · ' + UI.plural(m, 'player') + ' answered'));
    var body, prompt;

    if (q.type === 'choice') {
      var main = mains[0], rows = D.byItem[main.id] || [];
      var got = rows.filter(function (a) { return a.s >= main.points; });
      prompt = h('h1', { class: 'hq' }, UI.rich(q.prompt));
      var bars = h('div', { class: 'hleft' }, q.options.map(function (text, i) {
        var L = 'ABCD'[i], n = rows.filter(function (a) { return (a.a || '').toUpperCase() === L; }).length, ok = L === q.answer;
        var p = m ? Math.round(n / m * 100) : 0, long = text.length > 40;
        function label(color) { return h('div', { class: 'tx' + (long ? ' long' : ''), style: { color: color } }, h('span', null, text), h('b', null, UI.plural(n, 'player'))); }
        var layers = [h('div', { class: 'fill', style: { width: p + '%', background: ok ? '#2F4A3A' : r.color } }), label('#390C1E')];
        if (ok && p > 0) { // same label again in cream, clipped to the green part of the bar
          var cream = label('#F5EBD7');
          Object.assign(cream.style, { position: 'absolute', left: '0', top: '0', bottom: '0', right: 'auto', width: (10000 / p) + '%' });
          layers.push(h('div', { class: 'fill', style: { width: p + '%', overflow: 'hidden' } }, cream));
        }
        return h('div', { class: 'brow' },
          h('span', { class: 'bl', style: { background: ok ? '#2F4A3A' : r.color, color: ok ? '#F5EBD7' : '#390C1E' } }, L),
          h('div', { class: 'bt' }, layers));
      }));
      var right = [h('div', { class: 'acard' },
        h('span', { class: 'k' }, 'The answer'),
        h('span', { class: 'v' }, q.answer + (q.options[q.answer.charCodeAt(0) - 65].length > 16 ? '' : ' · ' + q.options[q.answer.charCodeAt(0) - 65])),
        q.options[q.answer.charCodeAt(0) - 65].length > 16 ? h('span', { class: 's', style: { fontSize: '22px', lineHeight: 1.3 } }, q.options[q.answer.charCodeAt(0) - 65]) : null,
        h('span', { class: 's' }, got.length + ' of ' + m + ' got it.' + (bonus ? ' Bonus: ' + bonus.shown + '.' : '')),
        q.note ? h('span', { class: 's', style: { fontStyle: 'italic' } }, q.note) : null)];
      if (bonus) {
        var bg = (D.byItem[bonus.id] || []).filter(function (a) { return a.s > 0; });
        right.push(h('div', { class: 'bcard' }, h('span', { class: 'k' }, 'Got the bonus too'), h('span', { class: 'v' }, bg.length ? names(bg) : 'Nobody this time')));
      }
      body = h('div', { class: 'hbody' }, bars, h('div', { class: 'hright' }, right));
    } else {
      if (q.type === 'tune') {
        prompt = h('div', { style: { display: 'flex', alignItems: 'center', gap: '24px' } },
          h('h1', { class: 'hq', style: { fontSize: '40px', fontFamily: 'var(--jost)', fontWeight: 600, textTransform: 'uppercase' } }, 'Name that tune'),
          h('button', { class: 'hbtn', type: 'button', onclick: function () { stopAudio(); audio = new Audio(q.clip); audio.play(); } }, '▶ Play clip'));
      } else if (q.type === 'emoji') prompt = h('div', { class: 'emojibig', role: 'img' }, q.emoji);
      else prompt = h('h1', { class: 'hq' }, UI.rich(q.prompt));
      var cols = mains.concat(bonus ? [bonus] : []).map(function (it) {
        var rows = (D.byItem[it.id] || []).filter(function (a) { return a.a; });
        var full = rows.filter(function (a) { return a.s >= it.points; }), part = rows.filter(function (a) { return a.s > 0 && a.s < it.points; });
        var pts = it.kind === 'main' && !q.bonus && !q.parts && q.type !== 'tune' ? '' : ' · ' + UI.half(it.points) + (it.points === 1 ? ' point' : ' point');
        return h('div', null,
          h('div', { class: 'acard' },
            h('span', { class: 'k' }, (it.kind === 'bonus' ? 'Bonus' : q.type === 'tune' || q.parts ? it.label : 'The answer') + pts),
            h('span', { class: 'v' + (it.shown.length > 20 ? ' sm' : ''), style: it.shown.length > 60 ? { font: '600 20px/1.3 var(--jost)', textTransform: 'none' } : null }, it.shown),
            h('span', { class: 's' }, full.length + ' of ' + rows.length + ' got it' + (part.length ? ', ' + part.length + ' for half' : '') + '.')),
          h('div', { class: 'bcard' }, h('span', { class: 'k' }, it.kind === 'bonus' ? 'Got the bonus' : 'Accepted'),
            h('span', { class: 'names' + (full.length ? '' : ' none') }, full.length ? names(full) : 'Nobody this time'),
            part.length ? h('span', { class: 'names' }, h('b', { style: { font: '600 13px var(--jost)', letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--red)' } }, 'Half credit: '), names(part)) : null));
      });
      body = h('div', { class: 'cards' }, cols);
      if (q.note) body = [body, h('div', { class: 'hmeta', style: { textTransform: 'none', letterSpacing: '.02em', fontStyle: 'italic', fontFamily: 'var(--serif)', fontSize: '18px' } }, q.note)];
    }
    var el = h('div', { style: { '--rc': r.color } }, h('div', { class: 'hf' }, h('div', { class: 'hb' }, h('div', { class: 'hi' }, head, prompt, body, footer()))));
    return el;
  }

  function awardSlide(s) {
    var c = D.categories.filter(function (x) { return x.roundId === s.r.id; })[0];
    var win = c && c.winners.length;
    return h('div', { class: 'dark' }, h('div', { class: 'hf' }, h('div', { class: 'hb' }, h('div', { class: 'hi' },
      h('div', { class: 'centered' },
        h('span', { class: 'hpill', style: { '--rc': s.r.color, '--fg': s.r.fg } }, h('span', { class: 'n' }, s.r.number), s.r.name),
        h('div', { class: 'eyebrow', style: { fontSize: '16px' } }, 'Category award'),
        h('div', { class: 'award-name' }, s.r.award.name),
        win ? h('div', { class: 'award-win' }, c.winners.join(' & ')) : h('div', { class: 'award-win', style: { opacity: .7 } }, 'No one scored in this round'),
        win ? h('div', { class: 'award-pts' }, '+' + c.points + ' points' + (c.winners.length > 1 ? ' each' : '') + ' · ' + UI.half(c.score) + ' of ' + UI.half(roundMax(s.ri)) + ' round points') : null),
      footer()))));
  }
  function roundMax(ri) { return D.items.filter(function (x) { return x.round === ri; }).reduce(function (a, x) { return a + x.points; }, 0); }

  function recap() {
    var cells = D.key.rounds.filter(function (r) { return r.award; }).map(function (r) {
      var c = D.categories.filter(function (x) { return x.roundId === r.id; })[0];
      return h('div', { class: 'ccard', style: { '--rc': r.color, '--fg': r.fg } },
        h('span', { class: 'pill-s' }, h('i', null, r.number), r.name),
        h('span', { class: 'an' }, r.award.name),
        h('span', { class: 'wn' }, c && c.winners.length ? c.winners.join(' & ') : 'No winner'),
        h('span', { class: 'pt' }, c && c.winners.length ? '+' + c.points + ' points' + (c.winners.length > 1 ? ' each' : '') : ' '));
    });
    return h('div', { class: 'dark' }, h('div', { class: 'hf' }, h('div', { class: 'hb' }, h('div', { class: 'hi' },
      h('div', { style: { textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '8px' } }, h('span', { class: 'eyebrow', style: { fontSize: '16px' } }, 'One winner per round'), h('h1', null, 'Category Awards')),
      h('div', { class: 'cgrid' }, cells),
      h('div', { class: 'award-pts', style: { textAlign: 'center' } }, '+' + D.key.categoryPoints + ' points for each round winner · one award per player'), footer()))));
  }

  function podiumSteps() { return [3, 2, 1].filter(function (p) { return D.overall[p - 1].winners.length; }); }
  function podium() {
    var steps = podiumSteps(), shown = steps.slice(0, pStep);
    var heights = { 1: 240, 2: 170, 3: 120 }, colors = { 1: '#D88A3B', 2: '#849585', 3: '#E5B1AE' };
    function col(place) {
      var o = D.overall[place - 1], vis = shown.indexOf(place) >= 0 || !o.winners.length;
      var pts = o.winners.length ? o.winners[0].total : 0;
      return h('div', { class: 'pcol' + (place === 1 ? ' first' : '') + (vis && o.winners.length ? '' : ' hidden') },
        h('span', { class: 'lbl' }, o.name),
        h('span', { class: 'nm' }, o.winners.length ? o.winners.map(function (w) { return w.player; }).join(' & ') : '—'),
        h('span', { class: 'pp' }, o.winners.length ? UI.half(pts) + ' trivia points · +' + o.points + (o.winners.length > 1 ? ' each' : '') + ' prize points' : 'No one in this place'),
        h('div', { class: 'blk', style: { height: heights[place] + 'px', background: colors[place], fontSize: place === 1 ? '64px' : '48px' } }, place));
    }
    var none = !steps.length;
    return h('div', { class: 'dark' }, h('div', { class: 'hf' }, h('div', { class: 'hb' }, h('div', { class: 'hi', style: { gap: '20px' } },
      h('div', { style: { textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '8px' } }, h('span', { class: 'eyebrow', style: { fontSize: '16px' } }, 'And the overall winners are'), h('h1', null, 'The Christmas Trivia Awards')),
      none ? h('div', { class: 'centered' }, h('div', { class: 'award-win', style: { opacity: .7 } }, 'No scores yet')) : h('div', { class: 'podium' }, [col(2), col(1), col(3)]),
      footer(h('span', { style: { opacity: .8 } }, 'Overall prizes: ' + D.overall.map(function (o) { return o.points; }).join(' · ') + ' points'))))));
  }

  // ---------- review queue (grouped by question) ----------
  function reviewGroups() {
    var by = {}, order = [];
    D.queue.forEach(function (e) {
      if (!D.itemById[e.id]) return;
      if (!by[e.id]) { by[e.id] = []; order.push(e.id); }
      by[e.id].push(e);
    });
    order.sort(function (a, b) { return D.items.indexOf(D.itemById[a]) - D.items.indexOf(D.itemById[b]); });
    return order.map(function (id) {
      var rows = by[id].slice().sort(function (a, b) {
        if (a.status !== b.status) return a.status === 'review' ? -1 : 1;
        return a.player.localeCompare(b.player);
      });
      return { id: id, it: D.itemById[id], rows: rows };
    });
  }
  function reviewPanel() {
    var groups = reviewGroups(), total = D.queue.filter(function (e) { return D.itemById[e.id]; }).length;
    var cards = groups.map(function (g) {
      var it = g.it, q = null;
      D.key.rounds.forEach(function (r) { r.questions.forEach(function (x) { if (x.id === it.qid) q = x; }); });
      var rd = D.key.rounds[it.round], gb = !!busy['g\u0000' + g.id];
      function bulk(dec, label, cls) { return h('button', { class: 'hbtn' + (cls ? ' ' + cls : ''), type: 'button', disabled: gb, onclick: function () { decideMany(g.id, g.rows, dec); } }, label + ' (' + g.rows.length + ')'); }
      var title = rd.name + ' · ' + (q.type === 'tune' ? 'Clip ' : 'Q') + (rd.questions.indexOf(q) + 1) + ' · ' + (q.type === 'emoji' ? q.emoji : q.type === 'tune' ? 'name that tune' : q.prompt.replace(/\*/g, '').slice(0, 90));
      var rows = g.rows.map(function (e) {
        var key = e.player + '\u0000' + e.id, b = !!busy[key] || gb;
        function act(dec, label, cls) { return h('button', { class: 'hbtn' + (cls ? ' ' + cls : ''), type: 'button', disabled: b, onclick: function () { decide(e, dec); } }, label); }
        return h('div', { class: 'revrow' },
          h('div', { class: 'rw' }, h('b', null, e.player), h('em', null, e.status === 'fuzzy' ? 'Close match, auto-accepted' : 'Needs review')),
          h('div', { class: 'ra' }, '“' + e.answer + '”'),
          h('div', { class: 'acts' }, act('accept', 'Accept', 'primary'), it.kind === 'emoji' ? act('half', 'Half') : null, act('reject', 'Reject')));
      });
      return h('div', { class: 'rgroup' },
        h('div', { class: 'rghead' },
          h('div', null, h('div', { class: 'rgt' }, title), h('div', { class: 'exp' }, it.label + ': expected ' + it.shown + ' · worth ' + UI.half(it.points))),
          h('div', { class: 'acts' }, bulk('accept', 'Accept all', 'primary'), it.kind === 'emoji' ? bulk('half', 'Half all') : null, bulk('reject', 'Reject all'))),
        rows);
    });
    return h('div', { class: 'overlay', onclick: function (ev) { if (ev.target.classList.contains('overlay')) { panel = false; render(); } } },
      h('div', { class: 'panel', role: 'dialog', 'aria-label': 'Review queue' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, h('h3', null, 'Review queue · ' + total + ' answer' + (total === 1 ? '' : 's') + ' · ' + groups.length + ' question' + (groups.length === 1 ? '' : 's')),
          h('button', { class: 'hbtn', type: 'button', onclick: function () { panel = false; render(); } }, 'Close')),
        h('div', { class: 'exp', style: { font: '400 15px/1.4 var(--serif)' } }, 'Grouped by question. “Accept all” and “Reject all” apply to every answer under that question. Accept gives full credit, Reject gives none. Emoji answers can also get half. You can also type a score in the Reviewed column of the sheet.'),
        h('div', { class: 'qlist' }, cards.length ? cards : h('p', { style: { font: 'italic 400 20px var(--serif)' } }, 'Nothing to review.'))));
  }
  function decideMany(id, rows, decision) {
    var gk = 'g\u0000' + id; busy[gk] = 1; render();
    UI.api({ action: 'reviewMany', passcode: pass, decisions: rows.map(function (e) { return { player: e.player, id: e.id, decision: decision }; }) }).then(function (r) {
      delete busy[gk];
      if (r.ok) apply(r); else alert('The sheet refused that decision (' + (r.error || 'unknown') + '). Make sure the newest Code.gs is deployed as a New version.');
      render();
    }).catch(function () { delete busy[gk]; alert('Could not reach the sheet to save those decisions. Check your connection and try again.'); render(); });
  }

  // ---------- leaderboard (host only) ----------
  function leaderboardPanel() {
    var rows = D.scores.slice().sort(function (a, b) { return a.rank - b.rank || a.player.localeCompare(b.player); });
    var rounds = D.key.rounds;
    var head = h('tr', null, h('th', null, '#'), h('th', { class: 'l' }, 'Player'),
      rounds.map(function (r) { return h('th', { title: r.name, style: { color: r.number == null ? null : null } }, r.number == null ? '+' : r.number); }),
      h('th', null, 'Total'), h('th', null, 'Prizes'));
    var body = rows.map(function (p) {
      var prize = p.categoryPrize + p.overallPrize;
      return h('tr', null, h('td', null, p.rank), h('td', { class: 'l' }, p.player),
        p.rounds.map(function (v) { return h('td', { class: v ? '' : 'z' }, v ? UI.half(v) : '·'); }),
        h('td', { class: 'tot' }, UI.half(p.total)), h('td', null, prize ? '+' + prize : ''));
    });
    var legend = rounds.map(function (r) { return (r.number == null ? '+' : r.number) + ' ' + r.name; }).join('  ·  ');
    return h('div', { class: 'overlay', onclick: function (ev) { if (ev.target.classList.contains('overlay')) { lpanel = false; render(); } } },
      h('div', { class: 'panel', role: 'dialog', 'aria-label': 'Leaderboard' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' } }, h('h3', null, 'Leaderboard · host only'),
          h('span', { class: 'hgroup' },
            h('button', { class: 'hbtn', type: 'button', onclick: function () { refresh(); } }, 'Refresh'),
            h('button', { class: 'hbtn', type: 'button', onclick: function () { lpanel = false; render(); } }, 'Close'))),
        h('div', { class: 'exp', style: { font: '400 15px/1.4 var(--serif)' } }, 'Live scores from the sheet, including reviewed answers. Prizes are the round and overall award points, which never change the ranking. Careful: if you are sharing your screen, everyone sees this.'),
        h('div', { class: 'qlist' }, rows.length
          ? h('table', { class: 'lb' }, h('thead', null, head), h('tbody', null, body))
          : h('p', { style: { font: 'italic 400 20px var(--serif)' } }, 'No players yet.')),
        h('div', { class: 'exp', style: { font: '400 13px/1.4 var(--jost)' } }, legend)));
  }

  // ---------- winners panel: override who wins, export award slides ----------
  function awardList() {
    var list = [];
    D.key.rounds.forEach(function (r) {
      if (!r.award) return;
      var c = D.categories.filter(function (x) { return x.roundId === r.id; })[0];
      list.push({ id: 'round:' + r.id, title: r.award.name, sub: r.name, winners: c ? c.winners : [], manual: !!(c && c.manual) });
    });
    D.overall.forEach(function (o) {
      list.push({ id: 'overall:' + o.place, title: o.name, sub: 'Overall place ' + o.place, winners: o.winners.map(function (w) { return w.player; }), manual: !!o.manual });
    });
    return list;
  }
  function setOverride(award, winners) {
    return UI.api({ action: 'override', passcode: pass, award: award, winners: winners }).then(function (r) {
      if (r.ok) { apply(r); editing = null; } else alert('The sheet refused that change (' + (r.error || 'unknown') + '). Make sure the newest Code.gs is deployed as a New version.');
      render();
    }).catch(function () { alert('Could not reach the sheet to save that change.'); render(); });
  }
  function winnersPanel() {
    var rows = awardList().map(function (a) {
      var ed = editing && editing.award === a.id;
      var head = h('div', { class: 'who' }, a.title, h('em', null, a.sub + (a.manual ? ' · set by host' : '')));
      var cur = h('div', { class: 'ans' }, a.winners.length ? a.winners.join(' & ') : 'No winner');
      if (!ed) return h('div', { class: 'qitem' }, head, cur,
        h('div', { class: 'acts' }, h('button', { class: 'hbtn', type: 'button', onclick: function () { editing = { award: a.id, sel: a.winners.slice() }; render(); } }, 'Change winners'),
          a.manual ? h('button', { class: 'hbtn', type: 'button', onclick: function () { setOverride(a.id, null); } }, 'Back to automatic') : null));
      var chips = D.players.map(function (n) {
        var on = editing.sel.indexOf(n) >= 0;
        return h('button', { class: 'hbtn' + (on ? ' primary' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', onclick: function () {
          var i = editing.sel.indexOf(n); if (i >= 0) editing.sel.splice(i, 1); else editing.sel.push(n); render();
        } }, n);
      });
      return h('div', { class: 'qitem edit' }, head,
        h('div', { class: 'exp' }, 'Tap names to choose the winner(s). Everyone chosen gets the full prize points.'),
        h('div', { class: 'acts', style: { flexWrap: 'wrap' } }, chips.length ? chips : h('span', { class: 'exp' }, 'No players yet.')),
        h('div', { class: 'acts' }, h('button', { class: 'hbtn primary', type: 'button', onclick: function () { setOverride(a.id, editing.sel); } }, 'Save winners'),
          h('button', { class: 'hbtn', type: 'button', onclick: function () { editing = null; render(); } }, 'Cancel')));
    });
    return h('div', { class: 'overlay', onclick: function (ev) { if (ev.target.classList.contains('overlay')) { wpanel = false; editing = null; render(); } } },
      h('div', { class: 'panel', role: 'dialog', 'aria-label': 'Winners' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' } }, h('h3', null, 'Winners'),
          h('span', { class: 'hgroup' },
            h('button', { class: 'hbtn primary', type: 'button', onclick: function () { exportAwards(true); } }, 'Export full deck (PDF)'),
            h('button', { class: 'hbtn', type: 'button', onclick: function () { exportAwards(false); } }, 'Awards only (PDF)'),
            h('button', { class: 'hbtn', type: 'button', onclick: function () { wpanel = false; editing = null; render(); } }, 'Close'))),
        h('div', { class: 'exp', style: { font: '400 15px/1.4 var(--serif)' } }, 'Winners are worked out automatically from the scores. Change them here and the award slides, recap, podium and Scores tab all follow. “Back to automatic” undoes a change. Exports open your print dialog: choose “Save as PDF”. The full deck has every slide, including the answer reveals.'),
        h('div', { class: 'qlist' }, rows)));
  }
  function exportAwards(all) { // all = true: the whole deck (intro, every answer reveal, awards); otherwise awards only
    var root = document.getElementById('printroot');
    if (root) root.remove();
    root = h('div', { id: 'printroot' });
    var savedStep = pStep, pages = [];
    slides.forEach(function (s) {
      if (s.t === 'intro' || s.t === 'reveal') { if (all === true) pages.push(s.t === 'intro' ? intro() : reveal(s)); }
      else if (s.t === 'award') pages.push(awardSlide(s));
      else if (s.t === 'recap') pages.push(recap());
      else if (s.t === 'podium') { pStep = podiumSteps().length; pages.push(podium()); pStep = savedStep; }
    });
    pages.forEach(function (pg) { root.appendChild(h('div', { class: 'printpage' }, pg)); });
    document.body.appendChild(root);
    var st = h('style', { id: 'pagesize' }); st.textContent = '@page{size:1280px 720px;margin:0}'; document.head.appendChild(st);
    document.body.classList.add('printing');
    var done = function () { document.body.classList.remove('printing'); root.remove(); st.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function () { window.print(); }, 100);
  }

  function decide(e, decision) {
    busy[e.player + '\u0000' + e.id] = 1; render();
    UI.api({ action: 'review', passcode: pass, player: e.player, id: e.id, decision: decision }).then(function (r) {
      delete busy[e.player + '\u0000' + e.id];
      if (r.ok) apply(r); else alert('The sheet refused that decision (' + (r.error || 'unknown') + '). Make sure the newest Code.gs is deployed as a New version.');
      render();
    }).catch(function () { delete busy[e.player + '\u0000' + e.id]; alert('Could not reach the sheet to save that decision. Check your connection and try again.'); render(); });
  }

  // ---------- navigation ----------
  function next() {
    var s = slides[si];
    if (s.t === 'podium') { if (pStep < podiumSteps().length) { pStep++; return render(); } return; }
    if (si < slides.length - 1) { si++; pStep = 0; arrive(); render(); }
  }
  function prev() {
    var s = slides[si];
    if (s.t === 'podium' && pStep > 0) { pStep--; return render(); }
    if (si > 0) { si--; pStep = 0; render(); }
  }
  var lastFresh = Date.now();
  function arrive() { // pull the latest sheet scores before showing awards
    var t = slides[si].t;
    if ((t === 'award' || t === 'recap' || t === 'podium') && Date.now() - lastFresh > 15000) refresh(true);
  }
  function refresh(quiet) {
    return load(pass).then(function (d) { lastFresh = Date.now(); apply(d); render(); }).catch(function () { if (!quiet) alert('Could not refresh from the sheet.'); });
  }

  function render() {
    stopAudio();
    stage.textContent = '';
    var s = slides[si];
    stage.appendChild(s.t === 'intro' ? intro() : s.t === 'reveal' ? reveal(s) : s.t === 'award' ? awardSlide(s) : s.t === 'recap' ? recap() : podium());
    if (panel) stage.appendChild(reviewPanel());
    if (wpanel) stage.appendChild(winnersPanel());
    if (lpanel) stage.appendChild(leaderboardPanel());
  }
  document.addEventListener('keydown', function (e) {
    if (!D || e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape' && (panel || wpanel || lpanel)) { panel = false; wpanel = false; lpanel = false; editing = null; render(); }
    else if (panel || wpanel || lpanel) return;
    else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    else if (e.key === 'r') { panel = true; render(); }
    else if (e.key === 'w') { wpanel = true; render(); }
    else if (e.key === 'l') { lpanel = true; render(); }
  });

  // ---------- boot ----------
  var saved = null; try { saved = sessionStorage.getItem('trivia.host'); } catch (e) {}
  if (saved) load(saved).then(function (d) { pass = saved; apply(d); render(); }).catch(function () { login(); });
  else login();
})();
