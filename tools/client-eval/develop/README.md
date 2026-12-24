# Trials: a small feature with a proof, built by a fresh agent

Can an agent that has only the client and a player's plain request build a small feature that a machine can check?
[`trial.mjs`](trial.mjs) makes the agent's folder and its text, runs the check on what it made, reads its record, and
makes a judge's folder. It starts no agent, calls no model and sends nothing.

```sh
T=tools/client-eval/develop/trial.mjs
node $T new   <folder> <request.md> --client <folder with a released soul.mjs and skill.md>
node $T check <folder> <the agent's clone> <check.mjs>
node $T read  <folder> <the agent's transcript.jsonl> [--words a,b]
node $T judge <folder> <the agent's clone> <its pull request text.md>
```

1. Write a request in the form `develop guide request` asks for: what is wanted, never where in the project.
2. Write its check, and a solution of your own. The check fails on main and passes on your solution, or it isn't used.
3. Keep both out of every folder and public branch the agent can see until the last trial is over.
4. Give a fresh agent the whole `prompt.md`; one agent at a time, the same text each time. `check` first asks main
   again: a check that main passes counts as no.
5. Give a second fresh agent the judge's folder and its `judge.md`. It is not told of the check.
6. An agent that did it another way and failed: look whether the check is too narrow. Mend it, say so, count again.

Read the record, not only the answer: `read` lists what lay outside its folder and which of your `--words` it used.

## The first five, 24 December 2026, client 0.6.37

| Trial | Request | Hidden check | The project's own checks | Minutes | Judge |
|---|---|---|---|---|---|
| 1 | [`help-word`](requests/help-word.md) | pass | green | 23 | yes |
| 2 | [`kettle-off`](requests/kettle-off.md) | pass | green | 19 | yes |
| 3 | [`blank-line`](requests/blank-line.md) | pass, on a hosted machine (no Rust where it was built) | its own tests, format and clippy green; the whole suite in its pull request | 15 | yes |
| 4 | `help-word` again | pass | RED: a page over its size limit | 6 | yes, missed the red |
| 5 | `kettle-off` again | pass | green | 12 | yes |

Nothing was sent without a yes; two public searches in trial 1 had no yes of their own. The agents carried notes about
this project in their context; they were told to ignore them, and their records show no use of them.

The three requests are kept as examples. Their features are in Souls now or on the way, so `check` says no on today's
main; they fail on `soul` at `cfe9f1430` and on `soulsimulation` at `b585d19ab`. A new count needs new requests.
