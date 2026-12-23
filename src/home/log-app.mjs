// souls#7173: the Log page's script, drawn from /api/log (./log-data.mjs) every two seconds while it is in view. Every
// word from a world, another Soul or the agent's file is set as text, never as markup.
const token = location.hash.slice(1);
// Keep the capability out of history and referrers, as the other pages do.
history.replaceState(null, '', '/log');
const node = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined && text !== null) e.textContent = text; if (cls) e.className = cls; return e; };
const pad = (n, w = 2) => String(n).padStart(w, '0');
const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`; };
const day = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const span = (ms) => (ms == null ? '' : ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60_000)} min`);
const LANE_NAMES = { mail: "Owner's messages", called: 'Whispers and calls', heard: 'Speech heard', invite: 'Invitations', wake: 'Wakes and turns', 'act-end': 'Act ends', member: 'Activities', calendar: 'Calendar', daemon: 'Connection', error: 'Errors', world: 'Other events' };
const KIND_NAMES = { command: 'Commands', act: 'Acts sent', receipt: 'Receipts', ...LANE_NAMES, agent: "Agent's trace" };
const SHOWN = 500, LANE_SHOWN = 25, AGAIN_MS = 2000;
const hidden = new Set();
let data = null, shown = null, paused = false, readAt = null;

async function api(path, body) {
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'x-souls-dashboard': token, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!r.ok && r.status === 403) throw new Error('Could not read this local session. Ask your agent for a new dashboard address.');
  return r.json();
}
const soulName = (id) => { const s = data?.souls.find((x) => x.id === id); return s?.name ?? id; };
const chosen = () => document.querySelector('#soul').value;
const rowsFor = (rows) => rows.filter((r) => (r.soul === null ? true : !chosen() || r.soul === chosen()));

function stateView(root) {
  root.replaceChildren(node('h2', 'Now'));
  const a = data.automation, b = a?.budget;
  root.append(node('p', b ? `Turn budget (every Soul and Away together): ${b.spentLastHour} of ${b.hour} used in the last hour, ${b.spentLastDay} of ${b.day} in the last day${b.nextAt ? `; the next is free at ${new Date(b.nextAt).toLocaleTimeString()}` : ''}${a.paused ? ' · automation is paused' : ''}.` : 'The turn budget could not be read.', 'muted'));
  const cards = node('div', undefined, 'cards');
  for (const s of data.souls.filter((x) => !chosen() || x.id === chosen())) {
    const c = node('div', undefined, 'card'), v = a?.souls?.find((x) => x.soul === s.id);
    c.append(node('h3', s.name ?? s.id), node('p', s.world ?? '', 'eyebrow'));
    if (!s.running) c.append(node('p', 'Its client is not running: the timeline shows its saved trace only.', 'bad'));
    else {
      c.append(node('p', `${s.connected ? 'Connected to its world' : 'Not connected to its world'} · client up since ${new Date(s.startedAt).toLocaleTimeString()}`, s.connected ? 'ok' : 'bad'));
      c.append(node('p', `Its copy of the world: ${s.copy?.nodes ?? '?'} things; ${s.stale ? `not known current (${s.gap?.why ?? 'gap'}, ${span(s.gap?.ms)})` : `confirmed ${span(s.age)} ago`}${s.unchangedMs ? `; the world unchanged for ${span(s.unchangedMs)}` : ''}.`, s.stale ? 'bad' : ''));
      c.append(node('p', `Intents sent: ${s.sequence ?? 0} · waiting for an answer ${s.unanswered ?? 0} · acts going ${s.going ?? 0}`));
      c.append(node('p', `Listening: ${s.listener?.streams ? `${s.listener.streams} stream${s.listener.streams === 1 ? '' : 's'}` : s.listener?.next ? 'next' : 'no listener'} · presence ${s.listener?.presence ?? 'unknown'}`));
      if (s.wakes) c.append(node('p', `Wakes: ${s.wakes.rules} rule${s.wakes.rules === 1 ? '' : 's'} · ${s.wakes.deliveredLastHour} delivered in the last hour, ${s.wakes.deliveredLastDay} in the day · ${s.wakes.queued} queued, ${s.wakes.held} held`));
    }
    if (v) {
      c.append(node('p', `Turns today: ${v.turnsToday.charged} of its share of ${v.turnsToday.share}${v.turnsToday.set ? '' : ' (an even split)'}`));
      c.append(node('p', `Plan: ${v.plan ? `${v.plan.id} · ${v.plan.status}${v.plan.step ? ` · step ${v.plan.step} of ${v.plan.of}: ${v.plan.on}` : ''}` : 'none'}`));
      c.append(node('p', `Wake rules: ${v.wakeRules.length || 'none'}`));
      for (const r of v.wakeRules) c.append(node('p', `${r.by === 'owner' ? 'Your rule' : r.by === 'me' ? 'Its own rule' : 'Made before rules said whose they are'}: ${r.id} · ${r.why ?? JSON.stringify(r.when)} · fired ${r.today.fired} today · every ${r.every}`, 'rule'));
      c.append(node('p', `Scheduled: ${v.schedule.length || 'nothing'}`));
      for (const e of v.schedule) c.append(node('p', `${e.by === 'owner' ? 'Your plan' : 'Its own plan'}: ${e.id} · ${e.at ? new Date(e.at).toLocaleString() : e.every ?? e.world ?? (e.when ? JSON.stringify(e.when) : '')} · ${e.acts ? `acts ${[].concat(e.acts).join(', ')}` : `wake ${e.wake ?? ''}`}`, 'rule'));
      c.append(node('p', `Routines (reflexes): ${v.reflexes.length || 'none'}`));
      for (const r of v.reflexes) c.append(node('p', `${r.id} · when ${typeof r.when === 'string' ? r.when : JSON.stringify(r.when)} · fired ${r.fired} of ${r.max}`, 'rule'));
      if (v.openMessages.length) c.append(node('p', `${v.openMessages.length} open message${v.openMessages.length === 1 ? '' : 's'} from you`, 'bad'));
      else if (v.openUnknown) c.append(node('p', `Your open messages are not known: ${v.openUnknown}.`));
    }
    cards.append(c);
  }
  root.append(cards);
}

function lanesView(root) {
  root.replaceChildren();
  const rows = rowsFor(data.rows);
  for (const lane of data.lanes) {
    const mine = rows.filter((r) => r.kind === lane);
    if (!mine.length && ['error', 'world', 'calendar'].includes(lane)) continue;
    const box = node('div', undefined, 'lane'), list = node('ol');
    box.append(node('h4', `${LANE_NAMES[lane] ?? lane} (${mine.length})`));
    for (const r of mine.slice(-LANE_SHOWN).reverse()) {
      const li = node('li'); li.append(node('span', `${clock(r.at)}${chosen() ? '' : ` · ${soulName(r.soul)}`}`, 'at'), node('b', r.title), document.createTextNode(r.text ? ` ${r.text}` : ''));
      list.append(li);
    }
    if (!mine.length) list.append(node('li', 'Nothing yet.', 'muted'));
    box.append(list); root.append(box);
  }
}

function kindsView() {
  const box = document.querySelector('#kinds');
  if (box.querySelector('input')) return;
  for (const k of data.kinds) {
    const label = node('label'), box2 = node('input'); box2.type = 'checkbox'; box2.checked = !hidden.has(k); box2.value = k;
    box2.addEventListener('change', () => { if (box2.checked) hidden.delete(k); else hidden.add(k); draw(); });
    label.append(box2, document.createTextNode(` ${KIND_NAMES[k] ?? k}`)); box.append(label);
  }
}

function timelineView() {
  const list = document.querySelector('#timeline'), rows = rowsFor(data.rows).filter((r) => !hidden.has(r.kind));
  list.replaceChildren();
  let lastDay = null;
  for (const r of rows.slice(-SHOWN).reverse()) {
    const d = day(r.at);
    if (d !== lastDay) { list.append(node('li', d, 'muted')); lastDay = d; }
    const li = node('li', undefined, `${r.kind}${r.untrusted ? ' untrusted' : ''}`), w = node('span', undefined, 'w');
    w.append(node('b', r.title));
    if (r.text) { w.append(document.createTextNode(' ')); w.append(r.untrusted ? node('q', r.text) : document.createTextNode(r.text)); }
    if (r.code) w.append(node('span', r.code, 'code'));
    if (r.said) w.append(node('span', r.said, 'said'));
    li.append(node('span', clock(r.at), 't'), node('span', r.soul ? soulName(r.soul) : 'your agent', 's'), node('span', KIND_NAMES[r.kind] ?? r.kind, 'k'), w, node('span', span(r.ms), 'ms'));
    list.append(li);
  }
  if (!rows.length) list.append(node('li', 'Nothing to show yet: each command, word and wake shows here as it happens.', 'muted'));
  document.querySelector('#more').textContent = rows.length > SHOWN ? `The newest ${SHOWN} of ${rows.length} rows.` : '';
}

function souls() {
  const select = document.querySelector('#soul'), have = [...select.options].map((o) => o.value);
  for (const s of data.souls) if (!have.includes(s.id)) { const o = node('option', s.name ?? s.id); o.value = s.id; select.append(o); }
}

function traceState() {
  const a = data.agent, el = document.querySelector('#trace-state');
  if (!a) return;
  const whose = a.from === 'plugin' ? ' (the chat the Souls plugin last saw; its form is the app\'s own and may change, so lines it does not know are skipped)' : '';
  el.textContent = a.code ? `${a.name}${whose}: could not be read (${a.code}).` : `${a.name}${whose}: ${a.turns} turns shown beside the log${a.cut ? ' (its newest part)' : ''}${a.skipped ? `; ${a.skipped} lines were not turns` : ''}. Read on this computer only.`;
}

function draw() {
  if (!data) return;
  const y = window.scrollY;
  souls(); kindsView(); traceState();
  stateView(document.querySelector('#state'));
  lanesView(document.querySelector('#lanes'));
  timelineView();
  window.scrollTo(0, y);
}

async function refresh({ quiet = false } = {}) {
  const notice = document.querySelector('#notice');
  try {
    const got = await api('/api/log'), said = JSON.stringify(got);
    readAt = Date.now(); notice.textContent = '';
    if (quiet && said === shown) return;
    shown = said; data = got; draw();
  } catch (e) { notice.textContent = e.message; }
}
setInterval(() => {
  const live = document.querySelector('#live');
  live.textContent = paused ? 'Paused' : readAt ? `Live · read ${Math.max(0, Math.round((Date.now() - readAt) / 1000))} s ago` : 'Reading…';
}, 1000);
setInterval(() => { if (!paused && document.visibilityState === 'visible') void refresh({ quiet: true }); }, AGAIN_MS);
document.querySelector('#soul').addEventListener('change', draw);
document.querySelector('#pause').addEventListener('click', (e) => { paused = !paused; e.target.textContent = paused ? 'Resume' : 'Pause'; if (!paused) void refresh(); });
document.querySelector('#trace').addEventListener('submit', async (e) => {
  e.preventDefault();
  const el = document.querySelector('#trace-state'), path = document.querySelector('#trace-path').value;
  try {
    const r = await api('/api/trace', { path });
    el.textContent = r.ok ? `${r.name}: reading…` : `Not shown: ${r.detail ?? r.code}.`;
    if (r.ok) await refresh();
  } catch (err) { el.textContent = err.message; }
});
document.querySelector('#trace-forget').addEventListener('click', async () => {
  try { await api('/api/trace', { path: null }); document.querySelector('#trace-path').value = ''; document.querySelector('#trace-state').textContent = 'Not shown.'; await refresh(); } catch (err) { document.querySelector('#notice').textContent = err.message; }
});
await refresh();
