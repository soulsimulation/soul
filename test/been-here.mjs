// A Soul that has been in the world before, as its own client keeps it (`daemon.json`, `arrived`): its client does not
// join by itself, nor ask for a name before an act. For a test whose world holds the Soul's body from the start, or
// whose join must be its own act. Written before the Soul's daemon is started.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { runtimeOf } from '../src/home/home.mjs';

export function beenHere(home, soul) {
  const { state } = runtimeOf(home, soul);
  mkdirSync(dirname(state), { recursive: true, mode: 0o700 });
  writeFileSync(state, JSON.stringify({ arrived: true }), { mode: 0o600 });
}
