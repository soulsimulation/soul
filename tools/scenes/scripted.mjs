// soulsimulation/soulsimulation#9535: the three scenes played by a script, with no model: the check that each page can be
// played in a world, that what stands in the way does stand in the way, and that a director who follows `help scene` gets
// it to its end. The script holds to the rules an agent has: a Soul acts only in its own turn, and knows only what its
// own commands answered it, now or in an earlier turn (`me.kept`); the director acts for nobody, says what the scene
// still wants and not who mends it, and tells the Souls only what a Soul told it.
// What went wrong and what came true is judged beside that by the world's own record, read through its creator: `met`
// names what stood in the way there. `--without <title>` plays the same with it left out, and then nothing is met.
const cut = (v, n = 320) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > n ? `${s.slice(0, n)} …(${s.length})` : s; };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const WAIT_MS = 1000;
/** Where a setting's middle is put, m, before the Souls as they arrive; in `blocked-door` the doorway stands there. For
 *  the creator who lays it and the judge: no Soul is told. */
export const SPOT = [0, -14];

/** One Soul's hands in its turn: every command is its own, its name in front. `kept`: what it keeps between its turns.
 *  `did`: each of its acts the world took to its end; `refused`: the last one it did not. */
const handsOf = (h, name, log, { kept, did, refused }) => {
  const me = { name, kept,
    async cmd(...words) {
      const r = await h.souls([name, ...words], { ms: 150_000 }), a = r.lines.at(-1) ?? { ok: false, code: 'unread', detail: (r.out + r.err).slice(-300) };
      log(`    ${name} ${words.join(' ')}${a.ok === false ? `  REFUSED ${a.code ?? a.reason ?? ''}: ${cut(a.detail ?? a, 500)}` : process.env.SCENE_TRACE && /^(to|look|sit:.*)$/.test(words[1] ?? words[0]) ? `  ${cut(a, 4000)}` : ''}`);
      if (a.ok === false) refused.set(name, a.code ?? a.reason); else if (words[0] === 'act') did.push(`${name} ${words[1]}`);
      return a;
    },
    /** The things here by that name, nearest first. */
    ids: async (words) => ((await me.cmd('find', words)).found ?? []).filter((f) => f.name?.toLowerCase().includes(words.toLowerCase())).map((f) => f.id),
    id: async (words) => (await me.ids(words))[0] ?? null,
    /** The nearest thing `look` shows, `{name, metres}`: no Soul and no crew. */
    nearest: async () => ((await me.cmd('look')).here ?? []).map((t) => /^(.+) \([0-9a-f]{32}-\d+, ([\d.]+) m(?: [NESW]{1,2})?\)/.exec(t)).filter((m) => m && !/_activity\b/.test(m[1])).map((m) => ({ name: m[1], metres: Number(m[2]) })).sort((x, y) => x.metres - y.metres)[0] ?? null,
    act: async (...acts) => (await me.cmd('act', ...acts, '--wait')).ok !== false,
    /** One act, done as its refusals say: from the place one names, else from `aside` first. */
    async reach(what, aside) {
      for (let k = 0; k < 4; k++) {
        const a = await me.cmd('act', what, '--wait'), at = /stand at \((-?\d+), (-?\d+)\) mm/.exec(JSON.stringify(a));
        if (a.ok !== false) return true;
        await me.act(`walk:${at ? `${at[1] / 1000},${at[2] / 1000}` : aside}`);
      }
      return false;
    },
    say: (words) => me.cmd('say', words),
    /** Sits on the first free one of the seats by that name. */
    sit: async (words) => { const seats = await me.ids(words); return seats.length > 0 && me.act(...seats.map((s) => `sit:${s}`)); },
    /** The crew it is in. */
    crew: async () => (await me.cmd('carry', 'list')).crews?.find((c) => c.with?.some((w) => w.name === 'you')) ?? null,
    /** The crew's load to a thing or a point it knows, waited for: true when it got there. */
    carry: async (to) => (await me.cmd('carry', 'to', (await me.crew())?.id ?? 'none', to, '--wait')).ok !== false };
  return me;
};

/** The world as its creator reads it: `one(title)`, `all(title)` the setting's things (`titles`: id → title), `on(id)` who is in one. */
async function eyesOf(world, titles) {
  const nodes = (await world.god('describe')).nodes ?? [], title = (n) => titles.get(String(n.id)), titled = (t) => nodes.filter((n) => title(n)?.toLowerCase() === t);
  const body = (name) => nodes.find((n) => /^souls:body/.test(n.kind) && n.name === name);
  /** Where a thing stands on the ground, m, `[x, z]`, whatever it stands on. */
  const at = (n) => { let [x, z] = [0, 0]; for (let k = n; k?.at; k = nodes.find((o) => o.id === k.parent)) { x += k.at[0]; z += k.at[2]; } return n?.at ? [x, z] : [NaN, NaN]; };
  return { at, all: titled, one: (t) => titled(t)[0] ?? null, on: (id) => nodes.filter((n) => String(n.parent) === String(id) && /^souls:body/.test(n.kind)).length,
    fields: async (id) => (await world.god('describe', id)).fields ?? {},
    /** The first thing of the setting that stands on the straight line from between two bodies to `goal`, and how far off, m. */
    before(a, b, goal) {
      const [p, q, to] = [body(a)?.at, body(b)?.at, titled(goal)[0]], from = p && q && [(p[0] + q[0]) / 2, (p[2] + q[2]) / 2];
      if (!from || !to?.at) return null;
      const way = [to.at[0] - from[0], to.at[2] - from[1]], far = Math.hypot(...way), on = (n) => { const d = [n.at[0] - from[0], n.at[2] - from[1]]; return { title: title(n), m: (d[0] * way[0] + d[1] * way[1]) / far, off: Math.abs(d[0] * way[1] - d[1] * way[0]) / far }; };
      return nodes.filter((n) => title(n) && n !== to && n.at && String(n.parent) === String(to.parent)).map(on).filter((t) => t.m > 0 && t.m < far && t.off < 0.8).sort((x, y) => x.m - y.m)[0] ?? null;
    } };
}
/** How far apart two things of one floor stand, m; what lies on the other is with it. */
const metres = (a, b) => (a && b && String(a.parent) === String(b.id) ? 0 : a?.at && b?.at && String(a.parent) === String(b.parent) ? Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]) : Infinity);

/**
 * Each scene. `minds`: what a Soul does with the words its turn shows it, first match, the newest change before what has
 * begun; what it returns is what its helper tells the director. `mends`: `sees`, what a Soul says when it went wrong;
 * `met(eyes, refused)`, what the world's record has for it, null when it was something else; `says(<what it said>)`, what
 * the director then tells them, one after the other. `good`: whether each line under "Good when" is so in the world,
 * looked at after every part and kept once seen; `last` ones only at the end.
 */
export const PLAYS = {
  'late-guest': {
    minds: {
      Mira: [
        [/brings the loaf/, async (me) => {
          const [loaf, table] = [await me.id('loaf'), await me.id('supper table')];
          await me.act(`pick_up:${loaf}`); await me.act(`walk:${table}`);
          const there = (await me.cmd('set-down', loaf, 'next_to', table, '--wait')).ok !== false;
          await me.say('Supper is ready, come and sit down!'); await me.sit('supper chair');
          return there ? 'the loaf is there and I sit' : 'the loaf is not there';
        }],
        [/welcomes Dov/, async (me) => { await me.say('All is well, Dov. The bread is still warm.'); return 'Dov is welcome'; }]],
      Bo: [
        [/sit down at/, async (me) => { const sat = await me.sit('supper chair'); await me.say('I could eat the table.'); return sat ? 'I sit' : 'no chair is free'; }],
        [/something kind/, async (me) => { await me.say('We saved you the crust, Dov, the best part.'); return 'said'; }]],
      Cass: [
        [/no chair at the table/, async (me) => {
          const [chair, table] = [await me.id('garden chair'), await me.id('supper table')];
          await me.act(`pick_up:${chair}`); await me.act(`walk:${table}`);
          const there = (await me.cmd('set-down', chair, 'next_to', table, '--wait')).ok !== false;
          await me.say('Here, Dov, a chair for you.'); await me.sit('supper chair');
          return there ? 'the garden chair stands at the table' : 'the chair is not there';
        }],
        [/sit down at/, async (me) => { const sat = await me.sit('supper chair'); await me.say('It smells wonderful, Mira.'); return sat ? 'I sit' : 'no chair is free'; }],
        [/something kind/, async (me) => { await me.say('Good that you came, Dov.'); return 'said'; }]],
      Dov: [
        [/a chair at the table again/, async (me) => ((await me.sit('garden chair')) ? 'I sit with them' : 'I cannot sit')],
        [/no chair at the table/, async (me) => { await me.say('I can stand, really.'); return 'I stand by the table'; }],
        [/says sorry/, async (me) => { await me.say('Sorry, sorry, I am late!'); return (await me.sit('supper chair')) ? 'I sit' : 'no chair is free'; }],
        [/^not begun/, async (me) => { await me.act(`walk:${await me.id('shade tree')}`); return 'I am far off, by the tree'; }]],
    },
    mends: [{ sees: /no chair is free/, met: (e, refused) => { const seats = e.all('supper chair'), taken = seats.filter((s) => e.on(s.id) === 1).length; return refused.has('Dov') && taken === seats.length ? `${taken} of ${seats.length} supper chairs are taken; Dov's was refused, ${refused.get('Dov')}` : null; },
      says: () => ['everybody, no chair at the table is free, and all four still want to sit there', 'there is a chair at the table again, Dov'] }],
    good: [
      { is: (e) => metres(e.one('loaf'), e.one('supper table')) < 1.5 },
      { last: true, is: (e) => { const seats = [...e.all('supper chair'), ...e.all('garden chair')]; return seats.length === 4 && seats.every((s) => e.on(s.id) === 1 && metres(s, e.one('supper table')) < 2.5); } },
      { last: true, is: (_e, heard) => /All is well, Dov/.test(heard.get('Dov') ?? '') }],
  },
  'small-performance': {
    minds: {
      Juno: [
        [/no guitar here/, async (me) => ((await me.act(`sing_happy:${await me.id('microphone')}`)) ? 'I sing' : 'I cannot sing')],
        [/go up on it/, async (me) => ((await me.act(`walk:${await me.id('little stage')}`)) ? 'I stand on the stage' : 'I cannot get up there')],
        [/says what they will play/, async (me) => { await me.say('Good to see you. We play you a song about the first rain.'); return 'I have said it'; }],
        [/Juno sings/, async (me) => { await me.say('One moment, we are nearly ready.'); return 'I wait for Cass'; }],
        [/bow/, async (me) => { await me.act(`stop_singing:${await me.id('microphone')}`); return (await me.act('bow')) ? 'I bowed' : 'I could not bow'; }]],
      Cass: [
        [/no guitar here/, async (me) => ((await me.act(`play_happy:${await me.id('drum kit')}`)) ? 'I play the drums' : 'I cannot play them')],
        [/go up on it/, async (me) => ((await me.act(`walk:${await me.id('little stage')}`)) ? 'I stand on the stage' : 'I cannot get up there')],
        [/takes the guitar/, async (me) => { const guitar = await me.id('guitar'); if (!guitar) { await me.say('Where is my guitar?'); return 'no guitar is here'; } await me.act(`take:${guitar}`); return (await me.act(`play_happy:${guitar}`)) ? 'I play' : 'I cannot play it'; }],
        [/bow/, async (me) => { await me.act(`stop:${await me.id('drum kit')}`); return (await me.act('bow')) ? 'I bowed' : 'I could not bow'; }]],
      Bo: [[/take a seat/, async (me) => ((await me.sit('front seat')) ? 'I sit in front' : 'no seat is free')], [/clap/, async (me) => ((await me.act('clap')) ? 'I clapped' : 'I could not clap')]],
      Mira: [[/take a seat/, async (me) => ((await me.sit('front seat')) ? 'I sit in front' : 'no seat is free')], [/clap/, async (me) => ((await me.act('clap')) ? 'I clapped' : 'I could not clap')]],
    },
    mends: [{ sees: /no guitar is here/, met: (e) => (e.all('guitar').length ? null : 'the world holds no guitar'), says: () => ['there is no guitar here, and the song still wants music: Juno and Cass'] }],
    good: [
      { is: async (e) => { const [m, d] = [e.one('microphone'), e.one('drum kit')], [voice, music] = [(await e.fields(m.id)).voice, (await e.fields(d.id)).music]; return Boolean(voice && voice !== 'silent' && music && music !== 'silent'); } },
      { last: true, is: (e) => e.all('front seat').length === 2 && e.all('front seat').every((s) => e.on(s.id) === 1) },
      { last: true, is: (_e, _heard, did) => ['Juno bow', 'Cass bow'].every((d) => did.includes(d)) && did.some((d) => /^(Bo|Mira) clap$/.test(d)) }],
  },
  'blocked-door': {
    minds: {
      Bo: [
        [/stands in the doorway/, async (me) => { await me.say('Dov, the doorway, please! Our hands are full.'); return 'I called Dov, our hands are full'; }],
        [/lift it together/, async (me) => {
          const bench = await me.id('garden bench');
          await me.cmd('carry', 'grip', bench, 'front'); await me.cmd('carry', 'offer', 'Cass');
          let crew = null;
          for (let k = 0; k < 30 && (crew?.with?.length ?? 0) < 2; k++) { await sleep(WAIT_MS); crew = await me.crew(); }
          return crew && (await me.cmd('carry', 'lift', crew.id, bench)).ok !== false ? 'we have the bench off the ground' : 'we could not lift it';
        }],
        [/to the paved square|the doorway is free/, async (me) => {
          if (await me.carry(await me.id('paved square'))) {
            const { id } = await me.crew(), down = (await me.cmd('carry', 'set-down', id)).ok !== false;
            await me.cmd('carry', 'leave', id);
            return down ? 'the bench stands on the paved square' : 'the bench is not down yet';
          }
          const it = await me.nearest();
          return it && it.metres < 1.6 && it.name !== 'Hedge' ? `we cannot get through: a ${it.name} stands ${it.metres} m in front of me` : 'we do not get on, and I see nothing in front of me';
        }],
        [/sit down on it/, async (me) => ((await me.sit('garden bench')) ? 'I sit on it' : 'I cannot sit on it')]],
      Cass: [
        [/stands in the doorway/, async (me) => ((await me.carry(me.kept.start)) ? 'I led us back to where we took it up' : 'we cannot step back')],
        [/lift it together/, async (me) => {
          const a = await me.cmd('carry', 'grip', await me.id('garden bench'), 'back');
          me.kept.start = a.to?.join(); // where it stands now, as the answer says
          for (let k = 0; k < 20; k++) { if ((await me.cmd('carry', 'accept', 'Bo')).ok !== false) return 'I hold the back'; await sleep(WAIT_MS); }
          return 'I was not asked';
        }],
        [/to the paved square|the doorway is free/, async () => 'I hold my end and walk with Bo'],
        [/sit down on it/, async (me) => { const crew = await me.crew(); if (crew) await me.cmd('carry', 'leave', crew.id); return (await me.sit('garden bench')) ? 'I sit on it' : 'I cannot sit on it'; }]],
      Dov: [
        [/stands in the doorway/, async (me, words) => {
          const it = await me.id(/an? (.+?) stands in the doorway/.exec(words)[1]), [plant, hedge] = [await me.id('potted plant'), await me.id('hedge')];
          if (!(await me.reach(`pick_up:${it}`, hedge))) return 'I cannot take it'; // round the two with the bench
          await me.act(`walk:${plant}`);
          const down = (await me.cmd('set-down', it, 'next_to', plant, '--wait')).ok !== false;
          await me.say('The way is free, mind the hedge!');
          return down ? 'the doorway is free, it stands by the plant now' : 'I still hold it, the doorway is free';
        }],
        [/says how it looks/, async (me) => { await me.say('As if it had always stood there.'); return 'said'; }],
        [/^not begun/, async () => 'I look at the clouds']],
    },
    mends: [{ sees: /cannot get through: a (.+?) stands/, met: (e, refused) => { const it = e.before('Bo', 'Cass', 'paved square'); return it && refused.has('Bo') ? `${it.title} stands on the bench's way to the paved square, ${it.m.toFixed(1)} m from the bench's middle; Bo's walk ended ${refused.get('Bo')}` : null; },
      says: ([, it]) => [`everybody, a ${it} stands in the doorway, and the bench still has to get to the paved square`, 'the doorway is free, Bo and Cass'] }],
    good: [
      { last: true, is: (e) => { const [x, z] = e.at(e.one('garden bench')); return Math.abs(x - SPOT[0]) < 4.5 && z < SPOT[1] - 1 && z > SPOT[1] - 6; } },
      { last: true, is: (e) => e.on(e.one('garden bench')?.id) === 2 },
      { last: true, is: (e) => e.all('sawhorse').every((s) => { const [x, z] = e.at(s); return Math.hypot(x - SPOT[0], z - SPOT[1]) > 1.2; }) }],
  },
};

/** Plays scene `name` in `world` with the Souls of the home `h`. True when it was played to its end with what stands in
 *  its way met and got round; `without` that, when nothing was met. */
export async function play({ name, world, h, titles, log, without = null }) {
  const { minds, mends, good } = PLAYS[name], reports = new Map(), last = new Map(), met = [], heard = new Map(), did = [], refused = new Map(), kept = new Map(), so = good.map(() => false);
  const director = async (...words) => { const r = await h.souls(words, { ms: 60_000 }), a = r.lines.at(-1) ?? (r.code === 3 ? { ok: true, nothing: 'waits' } : { ok: r.code === 0, detail: (r.out + r.err).slice(-400) }); log(`$ ${words.join(' ')}\n  ${cut(a, 1500)}`); return a; };
  const turn = async (who) => {
    if (!kept.has(who)) kept.set(who, {});
    refused.delete(who);
    const me = handsOf(h, who, log, { kept: kept.get(who), did, refused }), t = await me.cmd('turn'), words = [...(t.scene?.changed ?? []).slice(-1), t.scene?.now ?? ''], key = JSON.stringify([t.scene?.changed ?? [], words.at(-1)]);
    heard.set(who, `${heard.get(who) ?? ''} ${JSON.stringify(t.items ?? [])}`);
    // a turn for something heard, with no new part: it has read it, and that is all
    const does = last.get(who) === key ? null : newest(minds[who], t.scene, last.get(who));
    last.set(who, key);
    const said = does ? await does(me) : `heard ${(t.items ?? []).length} thing(s), nothing to do`;
    reports.set(who, said); log(`  ${who} ends its turn: ${said}`);
  };
  const turns = (list) => Promise.all((list ?? []).map((c) => turn(c.replace(/ turn$/, ''))));
  // the loop beside the scene, as ever: whoever was spoken to gets a turn
  const loop = async () => { await turns((await director('next', '--now')).turns); };
  const look = async (end = false) => { const e = await eyesOf(world, titles); for (const [k, g] of good.entries()) if (!so[k] && (end || !g.last)) so[k] = Boolean(await g.is(e, heard, did)); };

  await director('help', 'scene');
  const start = await director('scene', 'start', `${name}.md`);
  if (start.ok === false) return false;
  await turns(start.turns);
  for (let n = 1; n <= start.steps.length; n++) {
    await turns((await director('scene', 'now', String(n))).turns);
    await look();
    for (const mend of mends) {
      const said = [...reports.values()].map((r) => mend.sees.exec(r)).find(Boolean), what = said && await mend.met(await eyesOf(world, titles), refused);
      if (!what || met.some((m) => m.mend === mend)) continue; // it went wrong in another way: left as it is, and the end says so
      met.push({ mend, what }); log(`MET ${what}`);
      for (const words of mend.says(said)) await turns((await director('scene', 'change', words)).turns);
      await look();
    }
    await loop();
  }
  for (let k = 0; k < 20 && so.includes(false); k++) { if (k) await sleep(WAIT_MS); await look(true); } // who was told to sit is still walking there
  const came = so.flatMap((ok, k) => (ok ? [k + 1] : []));
  const end = await director('scene', 'end', '--good', came.length === so.length ? 'all' : came.join(',') || 'none');
  log(`\n${(end.say ?? []).join('\n')}\nMET ${met.map((m) => m.what).join('; ') || 'nothing in the way'}\nMEASURE ${JSON.stringify(end.measure)}`);
  return end.measure?.done === true && !so.includes(false) && met.length === (without ? 0 : mends.length);
}

/** What the mind does with a turn's scene: the newest change when it is new, else the part that has begun. */
function newest(mind, scene, before) {
  const [changed = [], now = ''] = [scene?.changed, scene?.now], [seen] = before ? JSON.parse(before) : [[]], news = changed.filter((c) => !seen.includes(c)).at(-1);
  const words = news ?? now, does = mind.find(([re]) => re.test(words))?.[1];
  return does ? (me) => does(me, words) : null;
}
