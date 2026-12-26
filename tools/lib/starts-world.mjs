// Which test files start a world program (worldd, gatewayd, …), told from their text: the runner (tools/test.mjs) sets those
// aside where the kit has no programs.

/** A file that names one, or is a `*.world.test.mjs`. Wide on purpose: a file wrongly left in waits for a program that is not there. */
const NAMES = /\b(WORLDD|GATEWAYD|DIRECTORYD|TESTWORLD|ASSETS[-_]CHECK)\b|\bbin\(\s*['"`](worldd|gatewayd|directoryd|testworld|assets-check|register-world)|target\/(debug|release)|e2e\/faults\.mjs/;
/** What starts one: the ways these tests do. */
const STARTS = /\benv(?:\.|\[\s*['"`])(?:WORLDD|GATEWAYD|DIRECTORYD|TESTWORLD|ASSETS[-_]CHECK)\b|\b(?:spawn|exec|run)\w*\(\s*(?:WORLDD|GATEWAYD|DIRECTORYD|TESTWORLD)\b|\bbin\(\s*['"`]|target\/(?:debug|release)|e2e\/faults\.mjs/;
/** Files that name one and start none, each with why. One that starts one after all counts as starting it, on this list or not. */
export const NAMES_ONLY = {
  'tools/test-ends.test.mjs': 'takes the name out of the environment of the runner it tests',
};
/** Whether the test file `f` (from the repository's folder, with `/`) with this `text` starts a world program. */
export const startsWorldIn = (f, text) => /\.world\.test\.mjs$/.test(f) || (NAMES.test(text) && (!Object.hasOwn(NAMES_ONLY, f) || STARTS.test(text)));
