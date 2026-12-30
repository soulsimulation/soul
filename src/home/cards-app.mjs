// The dashboard's first screen in words (soulsimulation/soulsimulation#11828, #11829): each card's facts (./cards.mjs) as lines a
// person reads without knowing this program: no id, no name of ours. Words from a world or another Soul are quoted as theirs.
const valid = (v) => { const d = new Date(v); return v !== null && v !== undefined && Number.isFinite(d.getTime()) ? d : null; };
const sameDay = (a, b) => a.toDateString() === b.toDateString();
/** A time as a person says it: `2:10 PM`, `yesterday, 2:10 PM`, `Fri, Jan 2, 2:10 PM`. */
export function timeWords(v, now = Date.now()) {
  const d = valid(v), today = new Date(now);
  if (!d) return '';
  const clock = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }), next = (n) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
  if (sameDay(d, today)) return clock;
  if (sameDay(d, next(-1))) return `yesterday, ${clock}`;
  if (sameDay(d, next(1))) return `tomorrow, ${clock}`;
  return `${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}, ${clock}`;
}
/** Dollars as a person says them: `$1.24`, `6 cents`, `under a cent`. */
export function dollars(v) {
  if (!Number.isFinite(v)) return null;
  if (v < 0.01) return v === 0 ? '0 cents' : 'under a cent';
  const cents = v < 0.0995 ? Math.round(v * 1000) / 10 : Math.round(v * 100);
  return cents < 100 ? `${cents} cent${cents === 1 ? '' : 's'}` : `$${v.toFixed(2)}`;
}
const n = (k, one) => `${Number(k).toLocaleString('en-US')} ${one}${k === 1 ? '' : 's'}`;
const start = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** What the turns of one day cost: `41,000 tokens, 6 cents`; what is not known is said. */
export function costWords(d) {
  if (!d?.turns) return '';
  if (d.unreported === d.turns) return 'what it cost is not known: the agent app reported no tokens';
  const left = d.unreported ? ` (${d.unreported} of ${d.turns} turns reported none)` : '';
  return `${n(d.tokens, 'token')}${left}, ${d.costUsd === null ? 'its app gives no price' : `${d.unpriced > d.unreported ? 'at least ' : ''}${dollars(d.costUsd)}`}`;
}

/** The same on a card, in one sentence without tokens; those are behind "more". */
export function costShort(d) {
  if (d.costUsd === null || d.unreported === d.turns) return `Not known: its agent app gave no price for ${d.turns === 1 ? 'its turn' : `its ${d.turns} turns`} while you were away.`;
  return `${start(`${d.unpriced ? 'at least ' : ''}${dollars(d.costUsd)}`)}, for ${n(d.turns, 'turn')} while you were away.`;
}

/** A card's lines: `[{label, text, quote?, warn?}]`, in the order they are read. */
export function cardLines(c, now = Date.now()) {
  if (c.state === 'retired') return [{ label: 'Now', text: 'Retired. It lives in no world any more; what it remembers is kept here.' }];
  const lines = [], add = (label, text, more = {}) => lines.push({ label, text, ...more });
  const world = c.world ? `, in ${c.world}` : '', seen = c.seenAt ? timeWords(c.seenAt, now) : '';
  const away = c.state !== 'here';
  if (c.doing.inWorld === false) add('Where', `Not in its world yet${world}.`);
  else if (!c.where) add('Where', c.state === 'here' ? `Somewhere without a name${world}.` : 'Not known on this computer yet.');
  else add('Where', `${c.where.metres ? `Near ${c.where.name}, about ${c.where.metres} m away` : start(c.where.name)}${world}.${away && seen ? ` Last seen there ${seen}.` : ''}`);
  const { status, body } = c.doing, does = [status, body && body !== status ? body : null].filter(Boolean).map(start).join('. ');
  if (c.state === 'down') add('Doing', `Its client is not running on this computer, so it does nothing by itself.${does ? ` Before: ${does}.` : ''}`, { warn: true });
  else if (c.state === 'slow') add('Doing', `${does ? `${does}. ` : ''}This computer is slow to answer just now.`);
  else if (c.state === 'offline') add('Doing', `It cannot reach its world just now.${does ? ` Before: ${does}.` : ''}`, { warn: true });
  else add('Doing', does ? `${does}.` : 'Nothing just now.');
  if (c.said) add('Last words', `${c.said.to.length ? `To ${listed(c.said.to)}` : 'Aloud'}, ${timeWords(c.said.at, now)}`, { quote: c.said.words });
  else add('Last words', 'It has said nothing yet.');
  add('Next', nextWords(c.next, now));
  const t = c.turns, cost = c.spent.today;
  add('Turns today', `${t.today ? t.today : 'None'}${t.away ? `, ${t.away === t.today ? 'all' : t.away} while you were away` : ''}.`);
  if (cost?.turns) add('Cost today', costShort(cost));
  if (c.waiting && !c.listened && !c.declined) add('Waiting', `${n(c.waiting, 'thing')} ${c.waiting === 1 ? 'waits' : 'wait'} for it, and no agent is listening. Open your agent app and say its name.`, { warn: true });
  return lines;
}

/** What comes next, in a sentence. */
export function nextWords(x, now = Date.now()) {
  if (!x) return 'Nothing is planned. Tell your agent what its day should hold.';
  const more = x.more ? ` And ${x.more} more.` : '', text = String(x.text ?? '').replace(/[.\s]+$/, '');
  if (x.kind === 'plan') return `Step ${x.step} of ${x.of} of its plan${x.paused ? ', which waits for its agent' : ''}: ${text}.${more}`;
  if (x.kind === 'promise') return `It promised ${x.to}: ${text}.${more}`;
  if (x.kind === 'goal') return `For its goal: ${text}.`;
  return `${start(x.at ? timeWords(x.at, now) : x.when)}: ${text}.${more}`;
}

/** The cards on the page. `node(tag, text, class)` makes an element; `more(card)` gives the element that opens the rest. */
export function cardsView(root, cards, node, more, now = Date.now()) {
  const list = node('div', undefined, 'cards');
  for (const c of cards) {
    const card = node('article', undefined, `card ${c.state}`); card.id = `card-${encodeURIComponent(c.soul)}`;
    card.append(node('h2', c.name));
    const facts = node('dl');
    for (const l of cardLines(c, now)) {
      const dd = node('dd', l.text, l.warn ? 'asks' : '');
      if (l.quote) dd.append(node('q', l.quote));
      facts.append(node('dt', l.label), dd);
    }
    card.append(facts, more(c)); list.append(card);
  }
  root.append(list);
}

/** The cost of each day behind "more". */
export function spentView(section, days, node) {
  section.append(node('h3', 'What it cost while you were away'));
  if (!days?.length) { section.append(node('p', 'Nothing on record: no turn was taken for it while you were away.', 'empty')); return; }
  for (const d of days) { const [y, m, day] = d.day.split('-').map(Number); section.append(node('p', `${new Date(y, m - 1, day).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}: ${n(d.turns, 'turn')}, ${costWords(d)}.`, 'rule')); }
  section.append(node('p', 'As your agent app reported it when each turn ended. A turn for several Souls is shared evenly among them. The dollars are that app\'s own estimate; with a subscription a turn counts against its limits instead.', 'muted'));
}
