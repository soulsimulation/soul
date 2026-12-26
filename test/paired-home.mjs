// A home as the client's own pairing leaves it, for a test that reads one: the real `pair` (src/pair/pair.mjs) against a
// stand-in for the site's directory, which answers as soul.game does. Never write a home's world row by hand: every test
// of a picture once had a row with the world's `page`, which no program writes, while in real homes the pictures opened
// the site's front page (soulsimulation/soulsimulation#9588).
//
//   const { home, soul, site, world, page } = await pairedHome({ world: 'garden' });
//
// `page` is the world's own page on that site, for a test to compare with; the home does not hold it. The site is gone
// when this returns: nothing more is asked of it by accident.
import './guard.mjs';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pair } from '../src/pair/pair.mjs';

/** `creator`: paired as the world's creator, not as a Soul; `name`: the Soul's; `home`: the folder, else a new one. */
export async function pairedHome({ world = 'garden', creator = false, name, home = mkdtempSync(join(tmpdir(), 'paired-')) } = {}) {
  const grant = `${creator ? 'creator' : 'soul'}-${'ab'.repeat(16)}-0`;
  const answers = {
    '/v1/pair/request': { code: 'BCDF-GHJK', link: 'x', interval: 5 },
    '/v1/pair/poll': { token: `${grant}.${'cd'.repeat(32)}`, grant },
    [`/w/${world}/v1/bootstrap`]: { world, directory: '/', gateway: `/w/${world}/v2/ws`, history: '/s/w/abc/history' },
  };
  const server = createServer((req, res) => {
    req.resume().on('end', () => {
      const answer = answers[req.url.split('?')[0]];
      res.writeHead(answer ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(answer ?? { refused: 'not-found' }));
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const site = `http://127.0.0.1:${server.address().port}`;
  try {
    const { soul } = await pair({ home, directory: site, world, gateway: `${site.replace('http', 'ws')}/w/${world}/v2/ws`, device: 'test', label: 'test', ...(creator ? { creator: grant } : {}), ...(name ? { name } : {}), unit: 1, sleep: async () => {} });
    return { home, soul, site, world, page: `${site}/w/${world}/` };
  } finally { server.closeAllConnections?.(); server.close(); }
}

/** The world rows of a paired home's settings, for a home that a test fills by itself: `{garden: {…}}`. */
export const worldsOf = ({ home }) => JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds;
