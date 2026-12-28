/**
 * Prints an answer whole before a command ends. `process.exit` drops what a pipe has not taken yet, and a pipe takes no more than 64 KB
 * at once (8 KB for one who has many open): a long answer reached the agent that asked cut off in the middle of its JSON.
 */
import { writeSync } from 'node:fs';

const pause = new Int32Array(new SharedArrayBuffer(4)), heard = new WeakSet(), left = new WeakSet();
/** Nobody reads any more: Windows says EOF too. */
const gone = (e) => e.code === 'EPIPE' || e.code === 'EOF';
/** From now on `stream` says nothing of a reader that has gone; it is kept here, for standard output counts as open again after it. */
const quiet = (stream) => {
  if (heard.has(stream)) return;
  heard.add(stream);
  stream.on?.('error', (e) => { if (!gone(e)) throw e; left.add(stream); });
};

/**
 * Writes `text` to `stream` and comes back once all of it is taken: true, or false when its reader has gone (`| head`). That is no fault:
 * the command goes on and ends with its own code; only one that would print for ever ends on it.
 */
export function printWhole(text, stream = process.stdout, { write = writeSync, wait = () => Atomics.wait(pause, 0, 0, 2), windows = process.platform === 'win32' } = {}) {
  // Windows takes all of it in this one call. And what still waits its turn goes first.
  if (windows || stream.writableLength || typeof stream.fd !== 'number') {
    quiet(stream);
    stream.write(text);
    return !stream.destroyed && !left.has(stream);
  }
  const bytes = Buffer.from(text);
  for (let at = 0; at < bytes.length;) {
    try {
      at += write(stream.fd, bytes, at);
    } catch (e) {
      if (gone(e)) return false;
      if (e.code !== 'EAGAIN') throw e;
      wait(); // it is full: its reader takes some first
    }
  }
  return true;
}

/**
 * `then()`, once what was printed is out and only if its reader took it. `read`: what `printWhole` said of it. An owner's words that
 * nobody read are never told as shown: they are handed out again. On Windows a reader that has gone shows only here.
 */
export async function ifRead(read, then, stream = process.stdout) {
  quiet(stream);
  if (read && await new Promise((ok) => stream.write('', (e) => ok(!e && !stream.destroyed)))) await then();
}
