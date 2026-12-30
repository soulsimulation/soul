import { mapView } from './map-app.mjs';
import { awayModeLine, inboxSummary, pendingNote, reasonWords, settingsLine, tokensLine } from './inbox-review.mjs';
import { dayView } from './soul-day-app.mjs';
import { cardsView, spentView } from './cards-app.mjs';
const token = location.hash.slice(1);
// Keep the capability out of history/referrers; it is never read from world or log text.
history.replaceState(null, '', '/');
// souls#7173: the Log page, every command, answer, word and wake, opened with the same capability.
{ const a = document.createElement('a'); a.textContent = 'The whole log'; a.href = `/log#${token}`; a.rel = 'noreferrer'; document.querySelector('#log')?.append(a); }
const node = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const time = (v) => { if (v === null || v === undefined) return 'Time not recorded'; const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Time not recorded'; };
const key = (soul, id) => `intention-${encodeURIComponent(soul)}-${encodeURIComponent(id)}`;
async function api(path, body) {
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'x-souls-dashboard': token, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!r.ok) throw new Error('Could not read this local session. Ask your agent for a new dashboard address.');
  return r.json();
}
// #6086: a kept recording, as a blob the page shows (its CSP allows blob: pictures only).
const picture = async (path) => { const r = await fetch(path, { headers: { 'x-souls-dashboard': token } }); return r.ok ? URL.createObjectURL(await r.blob()) : null; };
function outcome(parent, rows) {
  if (!rows?.some((r) => r.action || r.receipt)) { parent.append(node('p', 'No act result recorded for this wake.', 'muted')); return; }
  for (const r of rows.filter((r) => r.action || r.receipt)) parent.append(node('p', `${r.action?.verbs.join(', ') || 'Act'} · receipt ${r.receipt?.sequence ?? r.action?.sequence ?? 'not recorded'} · ${r.receipt?.phase ?? 'sent; final result not recorded'}${r.receipt?.code ? ` · ${r.receipt.code}` : ''}`, 'evidence'));
}
// #6084 (K33): where the Soul is and what it is doing, its client, what runs by itself, and its journal.
const CURRENT = { current: 'current', behind: 'a newer client is served: ask your agent to upgrade', restart: 'running an older client than the one installed: it changes at its next restart', source: 'run from a source checkout', unknown: 'version not reported' };
// #6201 (K50): from the first act on, where it is and what it did, from its client's own records; nothing to run.
function whereLine(b, meta) {
  const n = b.now, w = b.where;
  if (n?.placeName) return `${n.metres ? `Near ${n.placeName}, about ${n.metres} m away` : `In ${n.placeName}`}${n.live ? ' · now, as its client sees it' : n.seenAt ? ` · last seen ${time(n.seenAt)}` : ''}`;
  if (w?.placeName || w?.place) return `At ${w.placeName ?? w.place} in ${w.world ?? meta?.world ?? 'its world'}${w.posture ? ` · ${w.posture}` : ''}${w.seenAt ? ` · seen ${time(w.seenAt)}` : ''}${w.worldDay !== null && w.time ? ` (world day ${w.worldDay}, ${w.time})` : ''}`;
  if (n) return `In ${w?.world ?? meta?.world ?? 'its world'}, away from any named place${n.live ? ' · now, as its client sees it' : ''}`;
  return 'Where it is: not known on this computer yet. It shows here by itself once its client has seen it in the world.';
}
const verbWords = (verbs) => (verbs?.length ? verbs.map((v) => String(v).split(':').at(-1).replace(/[_-]+/g, ' ')).join(', or else ') : 'an act');
const OUTCOME = { done: 'done', going: 'accepted, under way', ended: 'ended before it finished', waiting: "sent, waiting for the world's answer" };
const outcomeWords = (a) => (a.outcome === 'refused' ? `refused ${a.by === 'client' ? 'by its client before it went' : 'by the world'}${a.code ? ` (${a.code})` : ''}` : OUTCOME[a.outcome] ?? a.outcome);
function actsView(section, acts) {
  section.append(node('h3', 'What it did'));
  if (!acts?.list?.length) { section.append(node('p', 'No acts yet. Each act it makes shows here by itself, with how it went.', 'empty')); return; }
  const list = node('ol', undefined, 'journal');
  for (const a of acts.list) { const li = node('li', undefined, a.outcome === 'refused' || a.outcome === 'ended' ? 'warning' : ''); li.append(node('span', time(a.at), 'day'), document.createTextNode(` ${verbWords(a.verbs)}: ${outcomeWords(a)}`)); list.append(li); }
  section.append(list);
  if (acts.count > acts.list.length) section.append(node('p', `The newest ${acts.list.length} of ${acts.count} kept on this computer.`, 'muted'));
}
function basicsOf(section, b, meta, after) {
  if (!b) { section.append(node('p', 'Nothing more is recorded for this Soul on this computer.', 'muted')); after?.(); return; }
  const c = b.client, w = b.where, d = b.doing, a = b.automation;
  mapView(section, b.soul, api, node); // #6110: its overhead map, from its own client's copy
  section.append(node('h3', 'Now'));
  if (!c.running) section.append(node('p', 'Its client is not running on this computer: what follows is what is on disk, as last saved.', 'warning'));
  section.append(node('p', whereLine(b, meta)));
  if (d.status) section.append(node('p', `Its status line: ${d.status}`));
  if (d.inWorld === false && d.say) section.append(node('p', d.say, 'warning'));
  section.append(node('p', `Last act sent: ${d.lastActAt ? time(d.lastActAt) : 'none yet'}${d.unanswered ? ` · ${d.unanswered} waiting for the world's answer` : ''}${d.lastCommand ? ` · last asked of its client: ${d.lastCommand.op}, ${time(d.lastCommand.at)}` : ''}`, 'muted'));
  if (c.running) section.append(node('p', `Client: ${c.connected ? 'connected to its world' : 'running, not connected to its world'} · ${c.version ? `${c.version}, ` : ''}${CURRENT[c.current] ?? c.current}${c.latest && c.current === 'behind' ? ` (${c.latest})` : ''}.`, c.running && c.connected && c.current === 'current' ? '' : 'warning'));
  actsView(section, b.acts);
  after?.();   // #6085: its day, between where it is now and what runs by itself
  section.append(node('h3', 'What runs by itself'));
  if (!a.saved) section.append(node('p', 'No saved client state: no wake rules or reflexes recorded.', 'muted'));
  for (const h of a.habits ?? []) section.append(node('p', h));
  const budget = a.budget ? `${a.budget.hour ?? 'default'} an hour${a.budget.day !== null ? `, at most ${a.budget.day} a day` : ''}` : 'not set';
  section.append(node('p', `Wake rules: ${a.wakes.length} · budget ${budget} · ${a.deliveredLastDay} delivered in the last 24 hours${a.queued ? ` · ${a.queued} waiting` : ''}`));
  for (const r of a.wakes) section.append(node('p', `${r.by === 'owner' ? 'Your rule' : r.by === 'me' ? 'Its own rule' : 'Made before rules said whose they are'}: ${r.id} · ${r.why}${r.called ? ' · when its name is said' : ''} · fired ${r.fired}${r.expiresAt ? ` · until ${time(r.expiresAt)}` : ''}`, 'rule'));
  section.append(node('p', `Schedule: ${a.schedule.length ? `${a.schedule.length} entries` : 'nothing scheduled'}${a.scheduleUnread ? ` · ${a.scheduleUnread} lines could not be read` : ''}`));
  for (const e of a.schedule) section.append(node('p', `${e.by === 'owner' ? 'Your plan' : 'Its own plan'}: ${e.line} · ${e.status}`, 'rule'));
  section.append(node('p', `Reflexes: ${a.reflexes.length || 'none'}`));
  for (const r of a.reflexes) section.append(node('p', `${r.id} · when ${r.when} · send ${r.send ?? '?'} · fired ${r.fired}`, 'rule'));
  section.append(node('h3', 'Journal'));
  if (!b.journal.lines.length) section.append(node('p', 'No journal on this computer yet.', 'empty'));
  else {
    section.append(node('p', `Newest first, from ${b.journal.days} day${b.journal.days === 1 ? '' : 's'} kept. Words from worlds and other Souls are theirs, shown as written.`, 'muted'));
    const list = node('ol', undefined, 'journal');
    for (const l of b.journal.lines) { const li = node('li'); li.append(node('span', l.day, 'day'), document.createTextNode(` ${l.line}`)); list.append(li); }
    section.append(list);
  }
  section.append(node('h3', 'While you were away'));
}
// souls#6440: the home's moments on the first screen, newest first: when, where, who of the home was there, what
// happened. Each opens on the world's page; with recordings on and a browser that can draw, a 10-second clip is made on a
// click and played in place. Words from a world are set as text; a link is opened only as the server gave it (https:,
// or a world on this machine), never built here.
const media = new Map();   // kept stills and clips, as blobs, so a redraw does not fetch them again
const blobOf = (path) => { if (!media.has(path)) media.set(path, picture(path).then((u) => { if (!u) media.delete(path); return u; })); return media.get(path); };
const names = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
function clipPlayer(row, path, play = false) {
  const v = node('video', undefined, 'recording'); v.controls = true; v.muted = true; v.playsInline = true;
  v.setAttribute('aria-label', `A clip of this moment, made afterwards from the world's history`);
  void blobOf(path).then((u) => { if (!u) { v.remove(); return; } v.src = u; if (play) void v.play().catch(() => {}); });
  return v;
}
function momentsView(root, m) {
  const section = node('section'); section.id = 'moments';
  section.append(node('h2', 'Moments'), node('p', `What your Souls did in the last ${m?.days ?? 7} days that was worth seeing, newest first. It fills in by itself.`, 'muted'));
  root.append(section);
  if (!m) { section.append(node('p', 'Moments could not be read on this computer.', 'empty')); return; }
  if (m.off.length) {
    const line = node('p', `Recordings are off for ${names(m.off.map((s) => s.name))}. When on, a clip of a moment is made only when you ask for it, afterwards, from the world's public history as any visitor would see it, and kept on this computer, oldest removed first. `, 'muted');
    const b = node('button', 'Turn recordings on'); b.type = 'button';
    b.addEventListener('click', async () => { b.disabled = true; try { for (const s of m.off) await api('/api/recordings', { soul: s.soul, on: true }); await refresh(); } catch (e) { line.textContent = e.message; b.disabled = false; } });
    line.append(b); section.append(line);
  }
  if (!m.browser && m.rows.some((r) => r.cannot)) section.append(node('p', 'This computer has no browser set up for making clips. Your agent can set one up with `recordings setup`; each moment still opens on the world\'s page.', 'warning'));
  if (!m.rows.length) { section.append(node('p', 'No notable moment in these days yet. Each shows here by itself as your Souls go about their days.', 'empty')); return; }
  const list = node('ol', undefined, 'timeline');
  for (const r of m.rows) {
    const li = node('li', undefined, 'moment');
    li.append(node('span', `${time(r.at)}${r.worldTime ? ` · world day ${r.worldTime.worldDay}${r.worldTime.time ? `, ${r.worldTime.time}` : ''}` : ''} · ${r.place ?? 'place not recorded'}`, 'at'),
      node('p', undefined), node('p', r.text));
    li.children[1].append(node('strong', names(r.souls.map((s) => s.name))));
    if (r.clip) li.append(clipPlayer(r, `/api/clip?soul=${encodeURIComponent(r.clip.soul)}&row=${encodeURIComponent(r.id)}`));
    else if (r.still) { const img = node('img', undefined, 'recording'); img.alt = `A picture of this moment, made afterwards from the world's history`; void blobOf(`/api/recording?soul=${encodeURIComponent(r.still.soul)}&record=${encodeURIComponent(r.still.record)}`).then((u) => { if (u) img.src = u; else img.remove(); }); li.append(img); }
    // A chosen camera (souls#6306) goes in this row, beside the link and the clip.
    const acts = node('p', undefined, 'acts');
    if (r.gone) acts.append(node('span', 'The world no longer keeps this day of its history, so this moment cannot be watched or clipped.', 'muted'));
    else if (!r.link) acts.append(node('span', 'No place is on record for this moment, so there is nothing to watch.', 'muted'));
    else {
      const a = node('a', 'Watch on the world\'s page'); a.href = r.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; acts.append(a);
      if (r.make) {
        const b = node('button', 'Make a clip'), note = node('span', '', 'muted'); b.type = 'button';
        b.addEventListener('click', async () => {
          b.disabled = true; note.textContent = ' Making a 10-second clip from the world\'s history. This takes a minute or two…';
          try {
            const made = await api('/api/clip', { soul: r.film, row: r.id });
            if (made.ok) { note.textContent = ''; b.remove(); li.insertBefore(clipPlayer(r, `/api/clip?soul=${encodeURIComponent(r.film)}&row=${encodeURIComponent(r.id)}`, true), acts); }
            else { note.textContent = made.code === 'busy' ? ' Another clip is being made for this home; ask again when it is done.' : ` ${made.detail ?? made.code}`; b.disabled = false; }
          } catch (e) { note.textContent = ` ${e.message}`; b.disabled = false; }
        });
        acts.append(document.createTextNode(' '), b, note);
      } else if (r.cannot) acts.append(node('span', ` ${r.cannot}`, 'muted'));
    }
    li.append(acts); list.append(li);
  }
  section.append(list);
}
// soulsimulation/soulsimulation#11828: the first screen is the cards; the rest of the page stands behind each card's "more" and the
// home's, drawn when it is opened and kept open over a redraw.
const opened = new Set();
function moreOf(key, title, draw) {
  const box = node('details', undefined, 'more'), inner = node('div');
  box.append(node('summary', title), inner);
  const fill = () => { if (box.open && !inner.childNodes.length) draw(inner); };
  box.open = opened.has(key); fill();
  box.addEventListener('toggle', () => { if (box.open) opened.add(key); else opened.delete(key); fill(); });
  return box;
}
// #6201: the page fills in by itself: read again every few seconds while it is in view, redrawn only when what it shows
// changed and nothing the owner clicked is still in flight; the scroll stays where it was.
let shown = null;
const AGAIN_MS = 5000;
// souls#6440: nor while a clip plays.
const playing = () => [...document.querySelectorAll('#review video')].some((v) => !v.paused);
setInterval(() => { if (document.visibilityState === 'visible' && !document.querySelector('#review button:disabled') && !playing()) void refresh({ quiet: true }); }, AGAIN_MS);
async function refresh({ quiet = false } = {}) {
  const notice = document.querySelector('#notice'), y = window.scrollY;
  try {
    const data = await api('/api/review'), review = data.away, said = JSON.stringify(data);
    if (quiet && said === shown) return;
    shown = said;
    const awayLine = awayModeLine(review, time).text + tokensLine(review.tokens) + settingsLine(review.settings);
    const warnings = [];
    if (review.dropped) warnings.push(`${review.dropped} older log rows are no longer retained.`);
    if (review.invalid) warnings.push(`${review.invalid} incomplete or invalid log rows could not be read.`);
    if (review.unreadable) warnings.push('The log could not be read.');
    if (review.mode === 'unknown') warnings.push('Away mode could not be read; its state is unknown.');
    notice.textContent = warnings.join(' ');
    // souls#6439: one banner at the top when Souls have items waiting and no listener (not those whose owner said no).
    const u = data.unattended, plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    let banner = document.querySelector('#unattended');
    if (!banner) { banner = node('p', undefined, 'warning'); banner.id = 'unattended'; banner.setAttribute('role', 'status'); document.querySelector('main').prepend(banner); }
    banner.hidden = !(u?.souls > 0);
    banner.textContent = u?.souls > 0 ? `${plural(u.souls, 'Soul')} of yours ${u.souls === 1 ? 'has' : 'have'} ${plural(u.items, 'thing')} waiting, and no agent listens${u.since ? ` since ${time(u.since)}` : ''}. Open your agent app and say a Soul's name.` : '';
    const root = document.querySelector('#review'); root.replaceChildren();
    const cards = data.cards ?? [], others = [...new Set(review.events.map((e) => e.soul))].filter((id) => !cards.some((c) => c.soul === id));
    if (!cards.length) root.append(node('p', 'No Souls live in this home yet. Ask your agent to bring one.', 'empty'));
    const soulView = (id, spent = null) => {
      const meta = data.souls.find((s) => s.id === id), snapshot = review.souls.find((s) => s.soul === id), events = review.events.filter((e) => e.soul === id);
      const section = node('section'); section.id = `soul-${encodeURIComponent(id)}`;
      if (!meta) section.append(node('h3', id));
      basicsOf(section, (data.basics ?? []).find((b) => b.soul === id), meta, () => dayView(section, (data.days ?? []).find((d) => d.soul === id), node, { soul: id, api, picture, browser: data.browser, again: refresh }));
      if (!snapshot?.available) section.append(node('p', 'Client unavailable. Current intentions and cancellations cannot be verified; this history may be incomplete.', 'warning'));
      else {
        const state = node('p', snapshot.ownerPresent ? 'Owner chat is present.' : snapshot.restingReason ? `Resting: ${reasonWords(snapshot.restingReason)}.` : snapshot.connected ? 'Client connected.' : 'Client disconnected.');
        if (snapshot.restingReason) state.title = snapshot.restingReason;
        section.append(state);
        // #5864: the owner's own agent, rung when a word is kept while this computer is away.
        const bell = node('p', snapshot.bell ? `Bell: ${snapshot.bell.url} · ${snapshot.bell.say}` : 'Bell: off. Your own agent can set one up, to be told when a word is kept while this computer is away.', snapshot.bell?.reason ? 'warning' : 'muted');
        if (snapshot.bell?.reason) bell.title = snapshot.bell.reason;
        section.append(bell);
        if (snapshot.pending.length) {
          section.append(node('h3', 'Waiting for review'));
          for (const p of snapshot.pending) {
            const wake = node('p', `${time(p.happenedAt)} · ${p.reason ?? 'Reason not recorded'}${pendingNote(p, snapshot.restingReason)}${p.missed ? ' · missed while offline' : ''}`);
            if (!p.eligible && snapshot.restingReason) wake.title = snapshot.restingReason;
            section.append(wake);
          }
        }
      }
      if (spent) spentView(section, spent.days, node);
      section.append(node('h3', 'Kept inbox'));
      for (const row of inboxSummary(snapshot?.inbox, time)) section.append(node('p', row.text, row.style));
      section.append(node('h3', 'Intentions'), node('p', 'Cancelling one prevents future work; an act already sent is unchanged.', 'muted'));
      if (snapshot?.discardedOutcomes || snapshot?.discardedCancellations) section.append(node('p', `${snapshot.discardedOutcomes} older outcomes and ${snapshot.discardedCancellations} older cancellations no longer retained.`, 'warning'));
      const intentions = new Map((snapshot?.intentions ?? []).map((i) => [i.intentionId, i]));
      // Old history is navigable, but is never sufficient authority to enable cancellation.
      for (const c of [...(snapshot?.cancelled ?? []), ...(snapshot?.outcomes ?? [])].filter((r) => r.intentionId)) if (!intentions.has(c.intentionId)) intentions.set(c.intentionId, { ...c, historical: true });
      for (const e of events) if (e.intentionId && !intentions.has(e.intentionId)) intentions.set(e.intentionId, { intentionId: e.intentionId, reason: e.reason, historical: true });
      if (!intentions.size) section.append(node('p', snapshot?.available ? 'No current intentions reported.' : 'Current intentions unknown.', 'muted'));
      for (const i of intentions.values()) {
        const card = node('div', undefined, 'intention'); card.id = key(id, i.intentionId);
        card.append(node('strong', i.reason ?? i.intentionId), node('p', `${i.intentionId}${i.kind ? ` · ${i.kind}` : ''}${i.status ? ` · ${i.status}` : ''}`, 'muted'));
        const cancelled = snapshot?.cancelled?.find((c) => c.intentionId === i.intentionId);
        if (cancelled) card.append(node('p', `Cancelled · ${time(cancelled.happenedAt)}`));
        else if (i.historical) card.append(node('p', 'History only; current status is not reported.', 'muted'));
        else {
          const button = node('button', 'Cancel intention'); button.type = 'button';
          button.addEventListener('click', async () => {
            button.disabled = true;
            try {
              const result = await api('/api/cancel', { soul: id, intentionId: i.intentionId });
              if (!result.ok) throw new Error(result.detail ?? result.code ?? 'Cancellation was not confirmed.');
              await refresh(); document.querySelector('#notice').textContent = 'Intention cancelled. Future work is prevented. An already sent act is unchanged.';
            } catch (e) { notice.textContent = e.message; button.disabled = false; }
          }); card.append(button);
        }
        section.append(card);
      }
      if (snapshot?.outcomes?.length) {
        section.append(node('h3', 'Confirmed turn records'));
        for (const r of [...snapshot.outcomes].reverse()) {
          const record = node('article', undefined, 'event');
          record.append(node('p', `${r.event ?? 'recorded'} · ${time(r.happenedAt)}`, 'eyebrow'), node('p', r.outcome ?? 'No review outcome recorded.'), node('p', `Wake: ${r.wakeId ?? 'not recorded'} · Turn: ${r.turnId ?? 'not recorded'}`, 'muted'));
          if (r.intentionId) { const a = node('a', `Intention: ${r.intentionId}`); a.href = `#${key(id, r.intentionId)}`; record.append(a); }
          outcome(record, [r]); section.append(record);
        }
      }
      section.append(node('h3', 'Wake history'));
      if (!events.length) section.append(node('p', 'No retained wake history. This does not prove that no work happened.', 'empty'));
      for (const e of [...events].reverse()) {
        const card = node('article', undefined, `event ${e.event}`);
        card.append(node('p', `${e.event.toUpperCase()} · ${time(e.at)}`, 'eyebrow'), node('h4', e.reason ?? 'Reason not recorded'));
        card.append(node('p', `Wake originally ${time(e.happenedAt)} · ${e.wakeId}`, 'muted'));
        if (e.intentionId) { const a = node('a', `Intention: ${e.intentionId}`); a.href = `#${key(id, e.intentionId)}`; card.append(a); }
        card.append(node('p', `Turn: ${e.turnId ?? 'not started / not recorded'}`, 'muted'), node('p', e.outcome ?? (e.event === 'started' ? 'Turn started; its result is not recorded here.' : e.event === 'queued' ? 'Waiting; no completion recorded.' : 'No outcome recorded.')));
        const recorded = (snapshot?.outcomes ?? []).filter((r) => r.wakeId === e.wakeId && r.turnId === e.turnId);
        outcome(card, recorded.length ? recorded : [e]);
        section.append(card);
      }
      return section;
    };
    cardsView(root, cards, node, (c) => moreOf(c.soul, `More about ${c.name}`, (inner) => inner.append(soulView(c.soul, c.spent))));
    root.append(moreOf('home', 'More about your home: its moments, and what ran while you were away', (inner) => {
      inner.append(node('p', awayLine, 'muted')); momentsView(inner, data.moments);
      for (const id of others) inner.append(soulView(id));
    }));
    if (quiet) window.scrollTo(0, y);
  } catch (e) { notice.textContent = e.message; }
}
document.querySelector('#refresh').addEventListener('click', () => refresh());
await refresh();
