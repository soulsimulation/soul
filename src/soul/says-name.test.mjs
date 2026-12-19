// soulsimulation/soulsimulation#8730: one rule says whether a line names a Soul, for the wake and for its memory.

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { saysName } from "./says-name.mjs";
import { INVITING, addressed } from "./people.mjs";
import { saysName as wakes } from "../wake/wake.mjs";

test("a name is said whole: its first word alone is not it, in the wake and in the memory alike", () => {
  const cases = [
    ["Come to the pier, the tide is low.", "The Weaver", false], ["The Weaver, come to the pier.", "The Weaver", true],
    ["You may come to the pier.", "May Lund", false], ["may  lund, come to the pier", "May Lund", true], ["May, come to the pier.", "May Lund", false],
    ["Goodwill to all who come.", "Will", false], ["Will, come here.", "Will", true], ["Wrens come to the pier.", "Wren", false], ["Come see Wren's net.", "Wren", true],
    // one name typed two ways: curly or straight, composed or decomposed
    ["O\u2019Brien, come.", "O'Brien", true], ["O'Brien, come.", "O\u2019Brien", true],
    ["Zoe\u0301, come.", "Zo\u00e9", true], ["Zo\u00e9, come.", "Zoe\u0301", true], ["Zoe\u0301, come.", "Zoe", false],
    ["\u2764\uFE0FWren, come.", "Wren", true], ["\u{1D400}Wren", "Wren", false], ["anything", "", false], ["anything", "  ", false], [null, "Wren", false], ["Wren", null, false],
    // what the rule cannot tell, as its comment says: a name that is an everyday word, and writing without spaces
    ["We will come at noon.", "Will", true], ["\u5c0f\u660e\uff0c\u8fc7\u6765", "\u5c0f\u660e", true], ["\u5c0f\u660e\u8fc7\u6765", "\u5c0f\u660e", false],
  ];
  for (const [words, name, said] of cases) for (const rule of [saysName, wakes, addressed]) assert.equal(rule(words, name), said, `${name}: ${words}`);
  assert.ok(INVITING.test("Come to the pier, the tide is low."), "an ordinary line with an inviting word");
});
