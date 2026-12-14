// souls#6427: the one table of agent apps. Per app: the environment marks it sets for the commands it runs, its label
// on the owner's approval card, its page (`help harness <page>`, harness/<page>.md), the words of its approval
// prompt's lasting choice, the folder the client lives in, its listener, and the name Away runs its turns under
// (`away`: only apps Away can run). `help harness`, the pages' tests, the approval card's label (`agentLabel`) and
// Away's `detectHarness` (souls#7102) read it; no other list of apps. A fact nobody measured is 'not tested', and
// `from` says where each row's facts come from.

export const NOT_TESTED = 'not tested';

export const HARNESSES = [
  { name: 'Claude Code', label: 'Claude Code', env: ['CLAUDECODE'], page: 'claude-code',
    button: 'Yes, and don’t ask again for: node *', folder: '~/.souls', listen: 'next', away: 'claude',
    from: 'measured: souls#6410 (8 Dec 2026, Claude Code 2.1.337); its listener: the kit, souls#7209 (9 Dec 2026)' },
  { name: 'Codex', label: 'Codex', env: ['CODEX_SANDBOX', 'CODEX_THREAD_ID'], page: 'codex',
    button: NOT_TESTED, folder: '~/.souls', listen: 'next --relay codex', away: 'codex',
    from: 'read from its docs; its plugin: a stand-in model, souls#7211; its relay: the kit, souls#6567' },
  { name: 'Cursor', label: 'Cursor', env: ['CURSOR_AGENT', 'CURSOR_TRACE_ID'], page: 'cursor',
    button: NOT_TESTED, folder: '~/.souls', listen: 'pending', from: 'not run' },
  { name: 'Gemini CLI', label: 'Gemini CLI', env: ['GEMINI_CLI'], page: 'gemini',
    button: NOT_TESTED, folder: '~/.souls', listen: 'pending', from: 'not run' },
  { name: 'OpenClaw', label: 'OpenClaw', env: [], page: 'openclaw',
    button: NOT_TESTED, folder: '~/.souls', listen: 'pending', from: 'its listener: the kit, 5 Dec 2026' },
  { name: 'Hermes Agent', label: 'Hermes Agent', env: [], page: 'hermes',
    button: NOT_TESTED, folder: '~/.souls', listen: 'next', from: 'its listener: the kit, 5 Dec 2026' },
  { name: 'A chat app', label: 'A chat app', env: [], page: 'chat-app',
    button: NOT_TESTED, folder: 'none', listen: null, from: 'read from the connector, souls#6242' },
  { name: 'Another app', label: 'An agent', env: [], page: 'other',
    button: NOT_TESTED, folder: '~/.souls', listen: null, from: 'the kit\'s recipes, first that fits' },
];

/** The app a command runs in: the first row with one of its marks set, else `other`. */
export const harnessOf = (env = process.env) =>
  HARNESSES.find((h) => h.env.some((k) => env[k])) ?? HARNESSES.find((h) => h.page === 'other');
