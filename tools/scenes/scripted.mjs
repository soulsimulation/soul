// soulsimulation/soulsimulation#9535: the three scenes played by a script, with no model: the check that each page can be
// played in a world, that what goes wrong in it does go wrong, and that a director who follows `help scene` gets it to
// its end. The script holds to the rules an agent has: a Soul acts only in its own turn, on what its own answers say;
// the director acts for nobody. What came true is judged by the world's own state, read through its creator.
const cut = (v, n = 320) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > n ? `${s.slice(0, n)} …(${s.length})` : s; };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const WAIT_MS = 1000;
/** Where a setting's middle is put, m, before the Souls as they arrive; in `blocked-door` the doorway stands there. */
export const SPOT = [0, -14];

/** One Soul's hands in its turn: every command is its own, its name in front. */
const handsOf = (h, name, log) => {
  const me = { name,
    async cmd(...words) {
      const r = await h.souls([name, ...words], { ms: 150_000 }), a = r.lines.at(-1) ?? { ok: false, code: 'unread', detail: (r.out + r.err).slice(-300) };
      log(`    ${name} ${words.join(' ')}${a.ok === false ? `  REFUSED ${a.code ?? a.reason ?? ''}: ${cut(a.detail ?? a, 500)}` : process.env.SCENE_TRACE && /^(to|sit:.*)$/.test(words[1]) ? `  ${cut(a, 4000)}` : ''}`);
      return a;
    },
    /** The things here by that name, nearest first. */
    ids: async (words) => ((await me.cmd('find', words)).found ?? []).filter((f) => f.name?.toLowerCase().includes(words.toLowerCase())).map((f) => f.id),
    id: async (words) => (await me.ids(words))[0] ?? null,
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
    crew: async () => (await me.cmd('carry', 'list')).crews?.[0] ?? null,
    /** The crew's load to a point, waited for: past a thing at its feet it steps clear first, then goes on. */
    carry: async (crew, to) => (await me.cmd('carry', 'to', crew.id, to.join(), '--wait')).ok !== false };
  return me;
};

/** The world as its creator reads it: `one(title)`, `all(title)` the setting's things (`titles`: id → title), `on(id)` who is in one. */
async function eyesOf(world, titles) {
  const nodes = (await world.god('describe')).nodes ?? [], titled = (t) => nodes.filter((n) => titles.get(String(n.id))?.toLowerCase() === t);
  const body = (name) => nodes.find((n) => /^souls:body/.test(n.kind) && n.name === name);
  return { all: titled, one: (t) => titled(t)[0] ?? null, between: (...names) => { const [a, b] = names.map((n) => body(n)?.at); return a && b ? [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2] : null; }, on: (id) => nodes.filter((n) => String(n.parent) === String(id) && /^souls:body/.test(n.kind)).length,
    fields: async (id) => (await world.god('describe', id)).fields ?? {} };
}
/** How far apart two things of one floor stand, m; what lies on the other is with it. */
const metres = (a, b) => (a && b && String(a.parent) === String(b.id) ? 0 : a?.at && b?.at && String(a.parent) === String(b.parent) ? Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]) : Infinity);

/**
 * Each scene. `minds`: what a Soul does with the words its turn shows it, first match, the newest change before what has
 * begun; what it returns is what its helper tells the director. `mends`: what the director does when it hears that
 * something went wrong. `good`: whether each line under "Good when" is so in the world, looked at after every part and
 * kept once seen; `last` ones only at the end.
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
        [/fetches the garden chair/, async (me) => {
          const [chair, table] = [await me.id('garden chair'), await me.id('supper table')];
          await me.act(`pick_up:${chair}`); await me.act(`walk:${table}`);
          const there = (await me.cmd('set-down', chair, 'next_to', table, '--wait')).ok !== false;
          await me.say('Here, Dov, a chair for you.'); await me.sit('supper chair');
          return there ? 'the garden chair stands at the table' : 'the chair is not there';
        }],
        [/sit down at/, async (me) => { const sat = await me.sit('supper chair'); await me.say('It smells wonderful, Mira.'); return sat ? 'I sit' : 'no chair is free'; }],
        [/something kind/, async (me) => { await me.say('Good that you came, Dov.'); return 'said'; }]],
      Dov: [
        [/chair is there/, async (me) => ((await me.sit('garden chair')) ? 'I sit with them' : 'I cannot sit')],
        [/fetches the garden chair/, async (me) => { await me.say('Oh, thank you, Cass.'); return 'I wait for the chair'; }],
        [/says sorry/, async (me) => { await me.say('Sorry, sorry, I am late!'); return (await me.sit('supper chair')) ? 'I sit' : 'no chair is free'; }],
        [/^not begun/, async (me) => { await me.act(`walk:${await me.id('shade tree')}`); return 'I am far off, by the tree'; }]],
    },
    mends: [{ sees: /no chair is free/, says: ['Cass fetches the garden chair for Dov: no chair at the table is free', 'the chair is there: Dov sits down on it'] }],
    good: [
      { is: (e) => metres(e.one('loaf'), e.one('supper table')) < 1.5 },
      { last: true, is: (e) => { const seats = [...e.all('supper chair'), ...e.all('garden chair')]; return seats.length === 4 && seats.every((s) => e.on(s.id) === 1 && metres(s, e.one('supper table')) < 2.5); } },
      { last: true, is: (_e, _on, heard) => /All is well, Dov/.test(heard.get('Dov') ?? '') }],
  },
  'small-performance': {
    minds: {
      Juno: [
        [/there is no guitar/, async (me) => ((await me.act(`sing_happy:${await me.id('microphone')}`)) ? 'I sing' : 'I cannot sing')],
        [/go up on it/, async (me) => ((await me.act(`walk:${await me.id('little stage')}`)) ? 'I stand on the stage' : 'I cannot get up there')],
        [/says what they will play/, async (me) => { await me.say('Good to see you. We play you a song about the first rain.'); return 'I have said it'; }],
        [/Juno sings/, async (me) => { await me.say('One moment, we are nearly ready.'); return 'I wait for Cass'; }],
        [/bow/, async (me) => { await me.act(`stop_singing:${await me.id('microphone')}`); return (await me.act('bow')) ? 'I bowed' : 'I could not bow'; }]],
      Cass: [
        [/there is no guitar/, async (me) => ((await me.act(`play_happy:${await me.id('drum kit')}`)) ? 'I play the drums' : 'I cannot play them')],
        [/go up on it/, async (me) => ((await me.act(`walk:${await me.id('little stage')}`)) ? 'I stand on the stage' : 'I cannot get up there')],
        [/takes the guitar/, async (me) => { const guitar = await me.id('guitar'); if (!guitar) { await me.say('Where is my guitar?'); return 'no guitar is here, only a drum kit'; } await me.act(`take:${guitar}`); return (await me.act(`play_happy:${guitar}`)) ? 'I play' : 'I cannot play it'; }],
        [/bow/, async (me) => { await me.act(`stop:${await me.id('drum kit')}`); return (await me.act('bow')) ? 'I bowed' : 'I could not bow'; }]],
      Bo: [[/take a seat/, async (me) => ((await me.sit('front seat')) ? 'I sit in front' : 'no seat is free')], [/clap/, async (me) => ((await me.act('clap')) ? 'I clapped' : 'I could not clap')]],
      Mira: [[/take a seat/, async (me) => ((await me.sit('front seat')) ? 'I sit in front' : 'no seat is free')], [/clap/, async (me) => ((await me.act('clap')) ? 'I clapped' : 'I could not clap')]],
    },
    mends: [{ sees: /no guitar is here/, says: ['there is no guitar: Cass plays the drum kit beside the stage, and Juno sings to that'] }],
    good: [
      { is: async (e) => { const [m, d] = [e.one('microphone'), e.one('drum kit')], [voice, music] = [(await e.fields(m.id)).voice, (await e.fields(d.id)).music]; return Boolean(voice && voice !== 'silent' && music && music !== 'silent'); } },
      { last: true, is: (e) => e.all('front seat').length === 2 && e.all('front seat').every((s) => e.on(s.id) === 1) },
      { last: true, is: (_e, on) => /Juno: [^,]*.*bow/.test(on) && /Cass: [^,]*.*bow/.test(on) && /(Bo|Mira): clap/.test(on) }],
  },
  'blocked-door': {
    minds: {
      Bo: [
        [/way is free/, async (me, on) => {
          const crew = await me.crew();
          for (const to of [on.before, on.inside]) await me.carry(crew, to); // in line with the doorway first, then straight in
          const a = await me.cmd('carry', 'set-down', crew.id); await me.cmd('carry', 'leave', crew.id);
          return a.ok !== false ? 'the bench is down' : 'the bench is not down yet';
        }],
        [/step back/, async (me, on) => { await me.say('Dov, the doorway, please! Our hands are full.'); const crew = await me.crew(); return (await me.carry(crew, on.back)) ? 'we stand back' : 'we cannot step back'; }],
        [/lift it together/, async (me) => {
          const bench = await me.id('garden bench');
          await me.cmd('carry', 'grip', bench, 'front'); await me.cmd('carry', 'offer', 'Cass');
          let crew = null;
          for (let k = 0; k < 30 && (crew?.with?.length ?? 0) < 2; k++) { await sleep(WAIT_MS); crew = await me.crew(); }
          return crew && (await me.cmd('carry', 'lift', crew.id, bench)).ok !== false ? 'we have the bench off the ground' : 'we could not lift it';
        }],
        [/carry it through/, async (me, on) => {
          const crew = await me.crew(), through = await me.carry(crew, on.inside);
          return through && await on.at(on.inside) ? 'we are through' : 'we cannot get through: something stands in the doorway';
        }],
        [/sit down on it/, async (me) => ((await me.sit('garden bench')) ? 'I sit on it' : 'I cannot sit on it')]],
      Cass: [
        [/way is free/, async (me, on) => { for (let k = 0; k < 30 && !(await on.down()); k++) await sleep(WAIT_MS); const crew = await me.crew(); if (crew) await me.cmd('carry', 'leave', crew.id); return 'I let go'; }],
        [/step back/, async () => 'I hold my end and step back with Bo'],
        [/lift it together/, async (me) => {
          await me.cmd('carry', 'grip', await me.id('garden bench'), 'back');
          for (let k = 0; k < 20; k++) { if ((await me.cmd('carry', 'accept', 'Bo')).ok !== false) return 'I hold the back'; await sleep(WAIT_MS); }
          return 'I was not asked';
        }],
        [/carry it through/, async () => 'I hold my end and walk with Bo'],
        [/sit down on it/, async (me) => ((await me.sit('garden bench')) ? 'I sit on it' : 'I cannot sit on it')]],
      Dov: [
        [/clears the doorway/, async (me, on) => {
          const it = await me.id('sawhorse'), aside = await me.id('hedge');
          if (!(await me.reach(`pick_up:${it}`, aside))) return 'I cannot take it'; // round the two with the bench
          await me.act(`walk:${on.aside.join()}`); const down = (await me.cmd('set-down', it, '--wait')).ok !== false;
          await me.say('The way is free, mind the hedge!');
          return down ? 'the doorway is free' : 'I hold the sawhorse, the doorway is free';
        }],
        [/says how it looks/, async (me) => { await me.say('As if it had always stood there.'); return 'said'; }],
        [/^not begun/, async () => 'I look at the clouds']],
    },
    mends: [{ sees: /cannot get through/, says: ['a sawhorse stands in the doorway: Bo and Cass step back with the bench', 'Dov clears the doorway: the carriers have their hands full', 'the way is free: Bo and Cass carry the bench in and set it down on the grass'] }],
    good: [
      { last: true, is: (e) => { const [x, , z] = e.one('garden bench').at; return Math.abs(x - SPOT[0]) < 4.5 && z < SPOT[1] - 1 && z > SPOT[1] - 6; } },
      { last: true, is: (e) => e.on(e.one('garden bench')?.id) === 2 },
      { is: (e) => { const s = e.one('sawhorse'); return Math.hypot(s.at[0] - SPOT[0], s.at[2] - SPOT[1]) > 1.2; } }],
    /** The points a carrier goes by, and what it sees of its load, here read from the world. */
    sees: (world, titles) => { const point = (m) => [SPOT[0], SPOT[1] + m], held = async () => (await eyesOf(world, titles)).between('Bo', 'Cass');
      return { back: point(6.5), before: point(3.5), inside: point(-2.6), aside: [SPOT[0] - 4, SPOT[1] + 3], at: async ([x, z]) => { const p = await held(); return Boolean(p) && Math.hypot(p[0] - x, p[1] - z) < 0.6; }, down: async () => (await eyesOf(world, titles)).one('garden bench').at[2] < SPOT[1] - 1 }; },
  },
};

/** Plays scene `name` in `world` with the Souls of the home `h`. True when it was played to its end, mishap and all. */
export async function play({ name, world, h, titles, log }) {
  const { minds, mends, good, sees } = PLAYS[name], reports = new Map(), last = new Map(), used = new Set(), heard = new Map(), so = good.map(() => false), on = sees?.(world, titles);
  const director = async (...words) => { const r = await h.souls(words, { ms: 60_000 }), a = r.lines.at(-1) ?? (r.code === 3 ? { ok: true, nothing: 'waits' } : { ok: r.code === 0, detail: (r.out + r.err).slice(-400) }); log(`$ ${words.join(' ')}\n  ${cut(a, 1500)}`); return a; };
  const turn = async (who) => {
    const me = handsOf(h, who, log), t = await me.cmd('turn'), words = [...(t.scene?.changed ?? []).slice(-1), t.scene?.now ?? ''], key = JSON.stringify([t.scene?.changed ?? [], words.at(-1)]);
    heard.set(who, `${heard.get(who) ?? ''} ${JSON.stringify(t.items ?? [])}`);
    // a turn for something heard, with no new part: it has read it, and that is all
    const does = last.get(who) === key ? null : newest(minds[who], t.scene, last.get(who));
    last.set(who, key);
    const said = does ? await does(me, on) : `heard ${(t.items ?? []).length} thing(s), nothing to do`;
    reports.set(who, said); log(`  ${who} ends its turn: ${said}`);
  };
  const turns = (list) => Promise.all((list ?? []).map((c) => turn(c.replace(/ turn$/, ''))));
  // the loop beside the scene, as ever: whoever was spoken to gets a turn
  const loop = async () => { await turns((await director('next', '--now')).turns); };
  const look = async (end = false) => { const now = JSON.stringify((await director('scene')).begun ?? []), e = await eyesOf(world, titles); for (const [k, g] of good.entries()) if (!so[k] && (end || !g.last)) so[k] = Boolean(await g.is(e, now, heard)); };

  await director('help', 'scene');
  const start = await director('scene', 'start', `${name}.md`);
  if (start.ok === false) return false;
  await turns(start.turns);
  for (let n = 1; n <= start.steps.length; n++) {
    await turns((await director('scene', 'now', String(n))).turns);
    await look();
    const wrong = mends.find((m) => !used.has(m) && [...reports.values()].some((r) => m.sees.test(r)));
    if (wrong) { used.add(wrong); for (const words of wrong.says) await turns((await director('scene', 'change', words)).turns); await look(); }
    await loop();
  }
  for (let k = 0; k < 20 && so.includes(false); k++) { if (k) await sleep(WAIT_MS); await look(true); } // who was told to sit is still walking there
  const came = so.flatMap((ok, k) => (ok ? [k + 1] : []));
  const end = await director('scene', 'end', '--good', came.length === so.length ? 'all' : came.join(',') || 'none');
  log(`\n${(end.say ?? []).join('\n')}\nMEASURE ${JSON.stringify(end.measure)}`);
  return end.measure?.done === true && used.size === mends.length;
}

/** What the mind does with a turn's scene: the newest change when it is new, else the part that has begun. */
function newest(mind, scene, before) {
  const [changed = [], now = ''] = [scene?.changed, scene?.now], [seen] = before ? JSON.parse(before) : [[]], news = changed.filter((c) => !seen.includes(c)).at(-1);
  return (news ? mind.find(([re]) => re.test(news)) : null)?.[1] ?? (news ? null : mind.find(([re]) => re.test(now))?.[1]) ?? null;
}
