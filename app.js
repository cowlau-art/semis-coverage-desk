// Draws the whole page from state.json: the brief, the calls, the eight names and their evidence.
const $ = s => document.querySelector(s);
const escapeHtml = v =>
  String(v ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const href = u => (/^https?:\/\//.test(u || '') ? escapeHtml(u) : '');
const link = (l, u) => (href(u) ? `<a href="${href(u)}">${escapeHtml(l)}</a>` : escapeHtml(l));
const sourceLinks = a =>
  (a || [])
    .filter(x => x && x[0])
    .map(x => link(x[0], x[1]))
    .join(', ');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = d => {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || '');
  return m ? `${MONTHS[+m[2] - 1]} ${+m[3]}` : escapeHtml(d);
};
const days = d => {
  const t = new Date(d + 'T12:00:00');
  return Math.round((t - new Date(desk.asof + 'T12:00:00')) / 864e5);
};
const GRADES = { hard: 'Hard data', company: 'Company', forecast: 'Forecast', sellside: 'Sell-side', press: 'Press' };
const GRADE_WEIGHT = { hard: 3, company: 2, forecast: 1, sellside: 1, press: 1 };
const KINDS = {
  fundamental: 'Fundamental',
  flow: 'Flow',
  governance: 'Governance',
  legal: 'Legal',
  insider: 'Insider',
  macro: 'Macro',
  data: 'Data',
};
const STATUS = { draft: 'Draft', intact: 'Intact', watch: 'Watch', atrisk: 'At risk', broken: 'Broken' };
const KILL_STATES = { clear: 'Clear', watch: 'Watch', near: 'One print away', hit: 'Hit', open: 'Not yet tested' };
const VERDICTS = { against: 'Against it', for: 'Supports it', contested: 'Contested', early: 'Too early' };
const GROUPS = {
  nvda: 'Compute',
  amd: 'Compute',
  avgo: 'Compute',
  intc: 'CPU & foundry',
  tsmc: 'Foundry',
  mu: 'Memory',
  skhynix: 'Memory',
  samsung: 'Memory',
};
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const longDate = d => {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || '');
  if (!m) return escapeHtml(d);
  const x = new Date(+m[1], +m[2] - 1, +m[3]);
  return `${WEEKDAYS[x.getDay()]}, ${MONTHS[x.getMonth()]} ${x.getDate()}`;
};
const fn = v => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const WORD = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];
const storage = {
  get(k) {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch (e) {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  },
};
const SEEN_KEY = 'scd.seen.v1',
  PICKS_KEY = 'scd.picks.v1';
let desk = null,
  lastVisit = null,
  changes = [],
  newRows = {},
  changedKills = {},
  addedNames = new Set(),
  picks = {},
  pickMode = 'loading',
  pickNote = '',
  DB = null;
const lkey = l => l.date + '|' + String(l.what).slice(0, 60);
const kkey = k => String(k.text).slice(0, 48);
const snapshot = () => ({
  updated: desk.updated,
  at: new Date().toISOString(),
  headline: desk.brief.headline,
  verdicts: Object.fromEntries(desk.calls.map(c => [c.id, c.verdict])),
  names: Object.fromEntries(
    desk.names.map(n => [n.id, { top: n.log[0] ? lkey(n.log[0]) : '', kills: n.kills.map(k => [kkey(k), k.state]) }]),
  ),
  settled: (desk.daily_calls || []).filter(c => c.outcome != null).map(c => c.id),
});
const optLabel = (c, id) => ((c.options || []).find(o => o.id === id) || {}).label || id;
const diff = () => {
  const p = lastVisit,
    out = [];
  if (!p || !p.names) return out;
  for (const n of desk.names) {
    const pn = p.names[n.id];
    if (!pn) {
      addedNames.add(n.id);
      out.push({ to: n.id, t: `${n.name} added to coverage` });
      continue;
    }
    const nw = [];
    if (pn.top)
      for (const l of n.log) {
        if (lkey(l) === pn.top) break;
        nw.push(l);
      }
    newRows[n.id] = new Set(nw.map(lkey));
    const pk = new Map(pn.kills || []);
    n.kills.forEach((k, i) => {
      const was = pk.get(kkey(k));
      if (was && was !== k.state) {
        (changedKills[n.id] = changedKills[n.id] || new Set()).add(i);
        out.push({
          to: n.id,
          hot: k.state === 'near' || k.state === 'hit',
          t: `${n.name}: kill line now ${KILL_STATES[k.state]} (was ${KILL_STATES[was]}): ${k.text}`,
        });
      }
    });
    if (nw.length)
      out.push({ to: n.id, t: `${n.name}: ${nw[0].what}${nw.length > 1 ? ` (and ${nw.length - 1} more)` : ''}` });
  }
  for (const c of desk.calls) {
    const w = (p.verdicts || {})[c.id];
    if (w && w !== c.verdict)
      out.unshift({ to: 'calls', hot: true, t: `${c.title}: now ${VERDICTS[c.verdict]} (was ${VERDICTS[w]})` });
  }
  for (const c of desk.daily_calls || [])
    if (c.outcome != null && !(p.settled || []).includes(c.id)) {
      const mine = picks[c.id];
      out.unshift({
        to: 'today',
        t: `Settled: ${c.question} Answer: ${optLabel(c, c.outcome)}.${mine ? (mine.pick === c.outcome ? ' You had it.' : ' You missed it.') : ''}`,
      });
    }
  if (p.headline && p.headline !== desk.brief.headline)
    out.push({ to: '', t: 'New lead story at the top of the page' });
  return out;
};
let shownAt = 0,
  visMs = 0;
const saveSeen = () => {
  if (desk) storage.set(SEEN_KEY, snapshot());
};
const trackSeen = () => {
  shownAt = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      visMs += Date.now() - shownAt;
      if (visMs > 15000) saveSeen();
    } else shownAt = Date.now();
  });
  addEventListener('pagehide', () => {
    visMs += Date.now() - shownAt;
    if (visMs > 15000) saveSeen();
  });
};
const ago = iso => {
  const d = new Date(iso);
  if (isNaN(d)) return 'your last visit';
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`;
};
const nameOf = id => (id === 'all' ? 'All' : (desk.names.find(n => n.id === id) || {}).name || id);
const gradeChip = g => `<span class="chip g-${escapeHtml(g)}">${escapeHtml(GRADES[g] || g)}</span>`;

const briefItem = (it, i) => `<div class="item${i ? '' : ' lead'}">
<div class="chips">${gradeChip(it.grade)}<span class="chip">${escapeHtml(KINDS[it.kind] || it.kind)}</span>${it.names.map(n => `<a class="chip" href="#${escapeHtml(n)}">${escapeHtml(nameOf(n))}</a>`).join('')}</div>
<p>${escapeHtml(it.text)}</p>
<div class="settle"><b>Settles it:</b> ${escapeHtml(it.settles)}</div>
<div class="settle">${sourceLinks(it.src)}</div></div>`;
const edition = () => {
  const e = desk.edition || {},
    old = days(desk.asof) < -3;
  return `<div class="ed${old ? ' stale' : ''}"><span class="edk">Snapshot</span><span class="edd">${longDate(e.date)}</span><span class="edl">${escapeHtml(e.line)}</span></div>`;
};
const since = () => {
  if (!lastVisit || !changes.length) return '';
  return `<div class="since" id="since"><div class="sh"><h3>Since you last looked <span class="tag">${escapeHtml(ago(lastVisit.at))} · ${changes.length} change${changes.length > 1 ? 's' : ''}</span></h3><button type="button" class="lnk" id="markseen">Mark as seen</button></div>
 ${(() => {
   const L = changes.slice().sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0)),
     li = c => `<li class="${c.hot ? 'hot' : ''}"><a href="#${escapeHtml(c.to)}">${escapeHtml(c.t)}</a></li>`;
   return `<ul>${L.slice(0, 4).map(li).join('')}</ul>${L.length > 4 ? `<details><summary class="lnk" style="list-style:none">Show ${L.length - 4} more</summary><ul>${L.slice(4).map(li).join('')}</ul></details>` : ''}`;
 })()}</div>`;
};
const brief = () => {
  const b = desk.brief,
    wk = desk.calendar.filter(e => {
      const d = days(e.date);
      return d >= -1 && d <= 10;
    });
  return `<div class="hero"><div><h1>${escapeHtml(b.headline)}</h1>${b.items[0] ? briefItem(b.items[0], 0) : ''}</div>
<aside class="wk"><h3>Next ten days</h3><ul class="cal">${wk.map(e => `<li class="${e.confirmed ? 'soon' : ''}"><span class="d ${e.confirmed ? '' : 'tba'}">${shortDate(e.date)}</span><span>${escapeHtml(e.text)}<br><span class="tag">${e.names.map(nameOf).join(', ')}${e.confirmed ? '' : ' · not confirmed'}</span></span></li>`).join('') || '<li>Nothing scheduled</li>'}</ul></aside></div>
<div class="items2">${b.items
    .slice(1, 3)
    .map((it, i) => briefItem(it, i + 1))
    .join('')}</div>
<p class="quiet">${escapeHtml(b.quiet)}</p>`;
};

const isOpen = c => c.outcome == null && days(c.closes) >= 0;
const canPick = () => pickMode === 'db' || pickMode === 'local';
const optBtns = (c, sm) => {
  const mine = picks[c.id],
    live = isOpen(c) && canPick();
  return `<div class="opts">${c.options.map(o => `<button type="button" class="pk${sm ? ' sm' : ''}" data-call="${escapeHtml(c.id)}" data-opt="${escapeHtml(o.id)}" aria-pressed="${mine && mine.pick === o.id}"${live ? '' : ' disabled'}>${escapeHtml(o.label)}</button>`).join('')}</div>`;
};
const pnote = c => {
  const mine = picks[c.id];
  if (pickMode === 'loading') return 'Loading your saved picks';
  if (pickMode === 'readonly') return 'Only the owner records picks on this page';
  return mine
    ? `Your pick: ${escapeHtml(optLabel(c, mine.pick))}, saved ${escapeHtml(ago(mine.at))}${pickMode === 'local' ? ' on this device only' : ''}. You can change it until ${shortDate(c.closes)}.`
    : `Closes ${longDate(c.closes)}. Settles on ${escapeHtml(c.resolves_on)}.`;
};
const record = () => {
  const r = {},
    T = { compute: 'Compute', memory: 'Memory', foundry: 'Foundry', macro: 'Macro', flows: 'Flows' };
  let a = 0,
    b = 0;
  for (const c of desk.daily_calls || []) {
    if (c.outcome == null || !picks[c.id]) continue;
    const x = (r[c.topic] = r[c.topic] || [0, 0]);
    x[1]++;
    b++;
    if (picks[c.id].pick === c.outcome) {
      x[0]++;
      a++;
    }
  }
  if (!b) {
    const nx = (desk.daily_calls || [])
      .filter(c => c.outcome == null)
      .map(c => c.resolves)
      .sort()[0];
    return `<p class="rec">Your record starts when the first call settles${nx ? ` (${longDate(nx)})` : ''}. It's kept by topic so you can see where your read is good.</p>`;
  }
  return `<p class="rec">Your record: <b>${a} of ${b}</b>${Object.entries(r)
    .map(([k, v]) => ` · ${escapeHtml(T[k] || k)} <b>${v[0]} of ${v[1]}</b>`)
    .join('')}</p>`;
};
const todayInner = () => {
  const dc = desk.daily_calls || [],
    op = dc
      .filter(isOpen)
      .sort((x, y) => (x.posted < y.posted ? 1 : x.posted > y.posted ? -1 : x.closes < y.closes ? -1 : 1));
  const main = op[0],
    rest = op.slice(1),
    done = dc
      .filter(c => c.outcome != null)
      .sort((x, y) => (x.resolves < y.resolves ? 1 : -1))
      .slice(0, 4);
  return `<div class="today"><div><h2>Call of the day</h2>${main ? `<p class="q">${escapeHtml(main.question)}</p><p class="qctx">${escapeHtml(main.context)} <span class="tag">${link(main.src[0], main.src[1])}</span></p>${optBtns(main)}<div class="pnote">${pnote(main)}</div>` : '<p class="lede">No open call. The pre-market edition posts the next one.</p>'}${pickNote ? `<p class="tag" style="color:var(--red)">${escapeHtml(pickNote)}</p>` : ''}</div>
 <div>${rest.length ? `<h3>Also open</h3><ul class="also">${rest.map(c => `<li><p>${escapeHtml(c.question)}</p>${optBtns(c, 1)}<div class="pnote">${pnote(c)}</div></li>`).join('')}</ul>` : ''}${record()}
 ${
   done.length
     ? `<h3>Recently settled</h3><ul class="also res">${done
         .map(c => {
           const m = picks[c.id];
           return `<li>${escapeHtml(c.question)} <b>${escapeHtml(optLabel(c, c.outcome))}</b>. ${m ? (m.pick === c.outcome ? '<span class="ok">You had it</span>' : '<span class="no">You missed it</span>') : '<span class="tag">No pick</span>'} <span class="tag">${escapeHtml(c.outcome_note)}</span></li>`;
         })
         .join('')}</ul>`
     : ''
 }</div></div>`;
};
const today = () => `<section class="sec" id="today">${todayInner()}</section>`;
const renderToday = () => {
  const el = document.getElementById('today');
  if (el) el.innerHTML = todayInner();
};
const writing = {},
  queued = {};
const pick = async (id, opt) => {
  const c = (desk.daily_calls || []).find(x => x.id === id);
  if (!c || !isOpen(c) || !canPick()) return;
  const prev = picks[id];
  picks = { ...picks, [id]: { pick: opt, at: new Date().toISOString() } };
  pickNote = '';
  renderToday();
  if (pickMode === 'local') {
    const all = storage.get(PICKS_KEY) || {};
    all[id] = picks[id];
    storage.set(PICKS_KEY, all);
    return;
  }
  if (writing[id]) {
    queued[id] = true;
    return;
  }
  writing[id] = true;
  try {
    do {
      queued[id] = false;
      await DB.doc('picks/' + id).set({ pick: picks[id].pick, at: picks[id].at, call: id, topic: c.topic });
    } while (queued[id]);
  } catch (e) {
    if (prev) picks = { ...picks, [id]: prev };
    else {
      const x = { ...picks };
      delete x[id];
      picks = x;
    }
    if (e && e.code === 'invalid_argument') {
      pickMode = 'readonly';
      pickNote = 'This view can’t save picks.';
    } else pickNote = 'Couldn’t save that pick; try again.';
    renderToday();
  } finally {
    writing[id] = false;
  }
};
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('button.pk');
  if (b && !b.disabled) pick(b.dataset.call, b.dataset.opt);
  if (e.target.id === 'markseen') {
    saveSeen();
    lastVisit = snapshot();
    changes = [];
    newRows = {};
    changedKills = {};
    addedNames = new Set();
    const s = document.getElementById('since');
    if (s) s.outerHTML = `<div class="since none" id="since">Marked as seen.</div>`;
    for (const x of document.querySelectorAll('.newb')) x.remove();
  }
});
const startPicks = async () => {
  const local = () => {
    pickMode = 'local';
    picks = storage.get(PICKS_KEY) || {};
    renderToday();
  };
  return local();
};
const gauge = m => {
  const below = m.wrong_if === 'below',
    cush = ((below ? m.now - m.line : m.line - m.now) / m.now) * 100,
    w = (Math.max(0, Math.min(cush, 20)) / 20) * 100,
    cls = cush <= 0 ? 'hit' : cush < 3 ? 'near' : cush < 8 ? 'watch' : 'ok';
  return `<div class="gauge g-${cls}"><div class="gl"><b>${escapeHtml(m.label)}</b><span>${fn(m.now)} · wrong ${below ? 'below' : 'above'} ${fn(m.line)}</span></div>
 <div class="gt" role="img" aria-label="${cush <= 0 ? 'Past the wrong-if line' : cush.toFixed(1) + ' percent from the wrong-if line'}"><span class="gf" style="width:${w.toFixed(1)}%"></span><span class="gx"${w < 30 ? ` style="left:calc(${w.toFixed(1)}% + 8px);color:var(--ink)"` : ''}>${cush <= 0 ? 'Past the line' : cush.toFixed(1) + '% from wrong'}</span></div>
 <div class="ga"><span>Wrong</span><span>${shortDate(m.asof)} · ${link(m.src[0], m.src[1])}</span><span>20% away</span></div></div>`;
};
const calls = () => `<section class="sec" id="calls"><h2>Your calls vs the evidence</h2>
<p class="lede">Each bar weighs what's on the record. Left of the line argues against the call, right supports it; longer segments are harder evidence. The gauge under it shows how far the market is from proving you wrong.</p>
<div class="calls">${desk.calls
  .map(c => {
    const ag = c.evidence.filter(e => e.side === 'against'),
      fo = c.evidence.filter(e => e.side === 'for');
    const tot = Math.max(
      ag.reduce((s, e) => s + GRADE_WEIGHT[e.grade], 0),
      fo.reduce((s, e) => s + GRADE_WEIGHT[e.grade], 0),
      1,
    );
    const seg = e =>
      `<span class="seg ${e.side} w${GRADE_WEIGHT[e.grade]}" style="width:${((GRADE_WEIGHT[e.grade] / tot) * 96).toFixed(1)}%" title="${escapeHtml(GRADES[e.grade] + ': ' + e.text)}"></span>`;
    return `<div class="call"><div><h3>${escapeHtml(c.title)}</h3>
<div class="vline"><span class="verdict v-${escapeHtml(c.verdict)}">${escapeHtml(VERDICTS[c.verdict] || c.verdict)}</span>${escapeHtml(c.verdict_line)}</div>
<div class="settle"><b>Settles it:</b> ${escapeHtml(c.settles)}</div>${c.invalidation ? `<div class="settle"><b>Wrong if:</b> ${escapeHtml(c.invalidation)}</div>` : ''}</div>
<div><div class="ends"><span>Against</span><span>For</span></div>
<div class="bal" role="img" aria-label="${ag.length} pieces against, ${fo.length} for"><div class="l">${ag.slice().reverse().map(seg).join('')}</div><div class="mid"></div><div class="r">${fo.map(seg).join('')}</div></div>
${(c.meters || []).length ? c.meters.map(gauge).join('') : '<div class="settle"><b>Distance to wrong:</b> no wrong-if price set yet</div>'}
<details class="ev"><summary>${c.evidence.length} pieces of evidence</summary><ul class="evl">${ag
      .concat(fo)
      .map(
        e =>
          `<li class="${e.side}">${escapeHtml(e.text)} <span class="tag">${escapeHtml(GRADES[e.grade])}${e.src && e.src[0] ? ' · ' + link(e.src[0], e.src[1]) : ''}</span></li>`,
      )
      .join('')}</ul></details></div></div>`;
  })
  .join('')}</div>
<div class="legend"><span><i class="sw" style="background:var(--red)"></i>Against</span><span><i class="sw" style="background:var(--blue)"></i>For</span><span>Full colour: hard data · lighter: company statement · palest: forecast, sell-side or press</span></div></section>`;

const pips = n =>
  `<div class="pips" aria-label="Kill lines">${n.kills.map(k => `<span class="pip k-${escapeHtml(k.state)}" title="${escapeHtml(KILL_STATES[k.state] + ': ' + k.text)}"></span>`).join('')}</div>`;
const cards =
  () => `<section class="sec" id="names"><h2>The ${WORD[desk.names.length] || desk.names.length} names</h2><p class="lede">Each bar under the price is one kill line: blue clear, grey watch, red outline one print away, solid red hit, hollow not yet tested.</p>
<div class="cards">${desk.names
    .map(
      n => `<a class="card s-${escapeHtml(n.status)}" href="#${escapeHtml(n.id)}">
<div class="grp">${escapeHtml(GROUPS[n.id] || '')}</div><div class="top"><span class="tk">${escapeHtml(n.name)}${addedNames.has(n.id) ? '<span class="newb">New</span>' : newRows[n.id] && newRows[n.id].size ? `<span class="newb">${newRows[n.id].size} new</span>` : ''}</span><span class="st">${escapeHtml(STATUS[n.status])}</span></div>
${n.price.text === '\u2014' ? `<div class="px" style="color:var(--mute);font-size:16px;font-weight:400">No close on file yet</div><div class="vs">The next sweep adds it</div>` : `<div class="px">${escapeHtml(n.price.text)}<small>${escapeHtml(n.price.day)}</small></div><div class="vs">${escapeHtml(n.price.date)} · ${escapeHtml(n.price.vs)}</div>`}
${pips(n)}<p>${escapeHtml(n.line)}</p>
<div class="nx"><b>${shortDate(n.next_event.date)}</b> ${escapeHtml(n.next_event.text)}</div></a>`,
    )
    .join('')}</div></section>`;

const calendar = () => {
  const up = desk.calendar.filter(e => days(e.date) > 10);
  return `<section class="sec" id="calendar"><div class="two"><div><h2>Further out</h2><p class="lede">Grey dates are estimates; the sweep replaces them once a company announces.</p>
<ul class="cal">${up
    .map(e => {
      const dd = days(e.date);
      return `<li class="${dd <= 7 && e.confirmed ? 'soon' : ''}"><span class="d ${e.confirmed ? '' : 'tba'}">${shortDate(e.date)}<small>${e.confirmed ? (dd <= 0 ? 'today' : dd === 1 ? 'tomorrow' : 'in ' + dd + ' days') : 'TBA'}${e.tz ? ' · ' + escapeHtml(e.tz) : ''}</small></span><span>${e.src ? link(e.text, e.src) : escapeHtml(e.text)}<br><span class="tag">${e.names.map(nameOf).join(', ')}</span></span></li>`;
    })
    .join('')}</ul></div>
</div></section>`;
};

const ideas =
  () => `<section class="sec" id="ideas"><h2>Ideas the sweep raised</h2><p class="lede">New theses with graded evidence. None is a position until you say so.</p>
<div class="ideas">${desk.ideas
    .map(
      i => `<article class="idea"><span class="tag">${shortDate(i.date)}</span><h3>${escapeHtml(i.title)}</h3><p>${escapeHtml(i.claim)}</p>
<div class="lbl f">For</div><ul>${i.for.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul><div class="lbl a">Against</div><ul>${i.against.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
<p class="k"><span class="lbl">Wrong if:</span> ${escapeHtml(i.kill)}</p><p class="k"><span class="lbl">Next test:</span> ${escapeHtml(i.next)}</p></article>`,
    )
    .join('')}</div></section>`;

const ledger = () => {
  const rows = desk.claims.rows,
    cos = ['SK hynix', 'Samsung', 'Micron'];
  const O = ['kept', 'mixed', 'missed', 'pending'];
  return `<section class="sec" id="ledger"><h2>Did management do what it said?</h2><p class="lede">Every on-record memory claim in the ledger. Near-term promises have mostly held; the open ones are about 2028, which is the whole debate.</p>
<div class="bars">${cos
    .map(c => {
      const r = rows.filter(x => x.company === c);
      const n = r.length;
      const cnt = o => r.filter(x => x.outcome === o).length;
      const p = desk.claims.summary.find(s => s.company === c);
      return `<div class="brow"><strong>${escapeHtml(c)}</strong><div><div class="stack" role="img" aria-label="${O.map(o => cnt(o) + ' ' + o).join(', ')}">${O.map(o => `<span class="o-${o}" style="width:${((cnt(o) / n) * 100).toFixed(1)}%" title="${cnt(o)} ${o}"></span>`).join('')}</div><div class="tag" style="margin-top:4px">${escapeHtml(p ? p.pattern : '')}</div></div><span class="num">${cnt('kept')} kept · ${cnt('pending')} open</span></div>`;
    })
    .join('')}</div>
<div class="legend">${O.map(o => `<span><i class="sw o-${o}"></i>${o[0].toUpperCase() + o.slice(1)}</span>`).join('')}</div>
<details class="fold"><summary>All ${rows.length} claims</summary><div class="filters" id="cf">${['All', ...cos].map((c, i) => `<button type="button" aria-pressed="${i === 0}" data-c="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>
<div class="scroll"><table class="stk" id="ct"><thead><tr><th>Date</th><th>Company</th><th>Who</th><th>Claim</th><th>Outcome</th><th>Evidence</th></tr></thead><tbody></tbody></table></div></details></section>`;
};
const ledgerRows = c =>
  desk.claims.rows
    .filter(r => c === 'All' || r.company === c)
    .map(
      r =>
        `<tr><td data-l="Date" class="num">${escapeHtml(r.date)}</td><td data-l="Company">${escapeHtml(r.company)}</td><td data-l="Who">${escapeHtml(r.speaker)}</td><td data-l="Claim">${r.src ? link(r.claim, r.src[1]) : escapeHtml(r.claim)}</td><td data-l="Outcome"><span class="chip o-${escapeHtml(r.outcome)}" style="color:${r.outcome === 'pending' ? 'var(--mute)' : '#fff'}">${escapeHtml(r.outcome)}</span></td><td data-l="Evidence">${escapeHtml(r.evidence)} <span class="tag">${sourceLinks(r.ev_src)}</span></td></tr>`,
    )
    .join('');

const cycle = () => {
  const M = desk.memory_history,
    lo = -1,
    hi = 26,
    x = v => (((v - lo) / (hi - lo)) * 100).toFixed(2);
  return `<section class="sec" id="cycle"><h2>Stocks have never led a price turn by this much</h2><p class="lede">${escapeHtml(M.summary)}</p>
<div class="two"><div><div class="lead">${M.cycles.map(c => `<div class="lrow"><span>${escapeHtml(c.cycle)}</span><div class="track">${c.lead_lo == null ? `<span class="tx" style="left:${x(0)}%;padding-left:6px">stocks peaked after the turn</span>` : `<span class="bar${c.now ? ' now' : ''}" style="left:${x(0)}%;width:${x(c.lead_lo) - x(0)}%"></span>${c.lead_hi > c.lead_lo ? `<span class="bar rng" style="left:${x(c.lead_lo)}%;width:${x(c.lead_hi) - x(c.lead_lo)}%"></span>` : ''}<span class="tx" style="left:calc(${x(c.lead_hi)}% + 6px)">${c.lead_lo === c.lead_hi ? c.lead_lo : c.lead_lo + '–' + c.lead_hi} mo</span>`}</div></div>`).join('')}</div>
<div class="axis"><i></i><div>${[0, 6, 12, 18, 24].map(v => `<span style="left:${x(v)}%">${v}</span>`).join('')}</div></div><p class="tag">Months by which the stock peak led the contract-price turn; the pale end is the range across names. Red: this cycle if TrendForce's 1Q28 call is right.</p></div>
<div><h3>This cycle so far</h3><ul>${M.now.map(t => `<li style="font-size:15px;margin-bottom:6px">${escapeHtml(t)}</li>`).join('')}</ul>
<table><thead><tr><th>Cycle</th><th>Drawdown</th></tr></thead><tbody>${M.cycles.map(c => `<tr><td>${escapeHtml(c.cycle)}</td><td>${escapeHtml(c.drawdown)}</td></tr>`).join('')}</tbody></table></div></div></section>`;
};

const context =
  () => `<section class="sec" id="context"><h2>What moves all ${WORD[desk.names.length] || desk.names.length} at once</h2><p class="lede">In a selloff these names trade as one AI-and-memory factor, so the shared drivers can outweigh any one company's news.</p>
<div class="ctx">${desk.context.map(c => `<div><h3>${escapeHtml(c.title)}</h3><p>${escapeHtml(c.text)}</p><span class="s">${sourceLinks(c.src)}</span></div>`).join('')}</div>
<details class="fold"><summary>Watch tier: ${desk.watch_tier.length} companies checked each sweep</summary><div class="scroll"><table class="stk"><thead><tr><th>Company</th><th>Group</th><th>What to check</th><th>Tests</th><th>Weight</th></tr></thead><tbody>${desk.watch_tier.map(w => `<tr>${w.map((v, i) => `<td data-l="${['Company', 'Group', 'Check', 'Tests', 'Weight'][i]}">${escapeHtml(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>
<details class="fold"><summary>Data tools</summary><ul>${desk.tools.map(t => `<li>${link(t[0], t[1])}: ${escapeHtml(t[2])}</li>`).join('')}</ul></details></section>`;

const overview =
  () => `<section>${edition()}${since()}${brief()}</section>${today()}${cards()}${calls()}${calendar()}${ideas()}${ledger()}${cycle()}${context()}
<footer class="foot">A snapshot from December 29, 2026. Picks you make are saved in this browser. Prices come from search results and carry their date. Every figure links to its source. Not investment advice.</footer>`;

const detail = n => {
  const st = k =>
    `<span class="kst"><span class="pip k-${escapeHtml(k.state)}"></span>${escapeHtml(KILL_STATES[k.state])}</span>`;
  return `<a class="back" href="#names">All names</a><div class="dhead"><div><span class="tag">${escapeHtml(n.ticker)}</span><h1>${escapeHtml(n.name)}: ${escapeHtml(n.line)}</h1></div>
<div><div class="st" style="color:var(${n.status === 'intact' ? '--blue' : n.status === 'watch' ? '--amb' : '--red'})">${escapeHtml(STATUS[n.status])}</div><div class="px">${escapeHtml(n.price.text)}<small>${escapeHtml(n.price.day)}</small></div><div class="vs">${escapeHtml(n.price.date)} · ${escapeHtml(n.price.vs)}</div></div></div>
<section class="sec" style="border-top:0"><div class="two"><div><h2>Kill lines</h2><p class="lede">${n.kills.filter(k => k.state === 'near' || k.state === 'hit').length ? 'One is close. ' : ''}${n.kills.filter(k => k.state === 'watch').length} on watch, ${n.kills.filter(k => k.state === 'clear').length} clear, ${n.kills.filter(k => k.state === 'open').length} not yet testable.</p>
<ul class="kl">${n.kills.map((k, i) => `<li class="${changedKills[n.id] && changedKills[n.id].has(i) ? 'chg' : ''}">${st(k)}<div>${escapeHtml(k.text)}<div class="note">${escapeHtml(k.note)}${k.since ? ` · since ${shortDate(k.since)}` : ''}</div></div></li>`).join('')}</ul>
<p style="font-size:15px"><span class="lbl f">Confirms:</span> ${escapeHtml(n.confirms)}</p></div>
<div><h2>Working thesis</h2><p>${escapeHtml(n.thesis)}</p>
<h3 style="margin-top:20px">${escapeHtml(n.quarter.label)}</h3><div class="scroll"><table><tbody>${n.quarter.rows.map(r => `<tr><td>${escapeHtml(r[0])}</td><td class="num" style="text-align:left">${r[2] ? link(r[1], r[2]) : escapeHtml(r[1])}</td></tr>`).join('')}</tbody></table></div><p class="tag">${escapeHtml(n.quarter.checked)}</p>
<h3 style="margin-top:20px">Coming up</h3><ul class="cal">${n.events.map(e => `<li><span class="d ${e.confirmed ? '' : 'tba'}">${shortDate(e.date)}<small>${e.confirmed ? '' : 'TBA'}</small></span><span>${escapeHtml(e.text)}</span></li>`).join('')}</ul></div></div></section>
<section class="sec"><h2>Log</h2><div class="filters" id="lf">${['All', ...new Set(n.log.map(l => l.kind))].map((k, i) => `<button type="button" aria-pressed="${i === 0}" data-k="${escapeHtml(k)}">${escapeHtml(KINDS[k] || k)}</button>`).join('')}</div>
<div class="scroll"><table class="stk"><thead><tr><th>Date</th><th>What happened</th><th>What it means</th><th>Source</th></tr></thead><tbody id="lt"></tbody></table></div>
<p class="tag" style="margin-top:14px">Sources the sweep reads: ${n.sources.map(escapeHtml).join('; ')}</p></section>`;
};
const logRows = (n, k) =>
  n.log
    .filter(l => k === 'All' || l.kind === k)
    .map(
      l =>
        `<tr class="${newRows[n.id] && newRows[n.id].has(lkey(l)) ? 'new' : ''}"><td data-l="Date" class="num">${shortDate(l.date)}${newRows[n.id] && newRows[n.id].has(lkey(l)) ? '<span class="newb">New</span>' : ''}</td><td data-l="What">${escapeHtml(l.what)}<div class="chips" style="margin-top:4px"><span class="chip">${escapeHtml(KINDS[l.kind] || l.kind)}</span>${gradeChip(l.grade)}</div></td><td data-l="Means">${escapeHtml(l.impact)}</td><td data-l="Source">${sourceLinks(l.src)}</td></tr>`,
    )
    .join('');

const bindFilters = (id, fn) => {
  const f = $(id);
  if (!f) return;
  f.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    for (const x of f.querySelectorAll('button')) x.setAttribute('aria-pressed', x === b);
    fn(b);
  });
};
const route = () => {
  if (!desk) return;
  const h = location.hash.slice(1);
  const n = desk.names.find(x => x.id === h);
  const app = $('#app');
  if (n) {
    app.innerHTML = detail(n);
    const t = $('#lt');
    t.innerHTML = logRows(n, 'All');
    bindFilters('#lf', b => (t.innerHTML = logRows(n, b.dataset.k)));
    window.scrollTo(0, 0);
    document.title = n.name + ' · Semis coverage desk';
  } else {
    if (!app.querySelector('#calls')) {
      app.innerHTML = overview();
      const t = $('#ct tbody');
      t.innerHTML = ledgerRows('All');
      bindFilters('#cf', b => (t.innerHTML = ledgerRows(b.dataset.c)));
    }
    document.title = 'Semis coverage desk';
    if (h) {
      const el = document.getElementById(h);
      if (el) el.scrollIntoView();
    }
  }
};
fetch('state.json', { cache: 'no-store' })
  .then(r => {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  })
  .then(d => {
    desk = d;
    desk.daily_calls = desk.daily_calls || [];
    lastVisit = storage.get(SEEN_KEY);
    if (lastVisit && lastVisit.names) changes = diff();
    else {
      lastVisit = null;
      saveSeen();
    }
    trackSeen();
    startPicks();
    $('#asof').textContent = `Snapshot, ${shortDate(d.asof)}, 2026`;
    route();
  })
  .catch(e => {
    $('#app').innerHTML = `<p class="err">Couldn't load the latest data (${escapeHtml(e.message)}). Try reloading.</p>`;
  });
addEventListener('hashchange', route);
