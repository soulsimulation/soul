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
    // a name followed by the marks Arabic, Hebrew and Syriac write where a reader may need them, in either of the two
    ["\u064a\u0627 \u0645\u062d\u0645\u062f\u064f\u060c \u062a\u0639\u0627\u0644", "\u0645\u062d\u0645\u062f", true], ["\u0645\u062d\u0645\u062f\u060c \u062a\u0639\u0627\u0644", "\u0645\u064f\u062d\u064e\u0645\u0651\u064e\u062f", true],
    ["\u05d3\u05b8\u05bc\u05d5\u05b4\u05d3\u05b0, \u05d1\u05d5\u05d0", "\u05d3\u05d5\u05d3", true], ["\u0645\u062d\u0645\u062f\u064a", "\u0645\u062d\u0645\u062f", false], ["\u0623\u062d\u0645\u062f", "\u0627\u062d\u0645\u062f", false],
    ["Zo\u00eb, come.", "Zoe", false], ["Zoe\u0308, come.", "Zoe", false], ["Zoe\u030b, come.", "Zoe", false],
    // what the rule cannot tell, as its comment says: a name that is an everyday word, and writing without spaces
    ["We will come at noon.", "Will", true], ["\u5c0f\u660e\uff0c\u8fc7\u6765", "\u5c0f\u660e", true], ["\u5c0f\u660e\u8fc7\u6765", "\u5c0f\u660e", false],
  ];
  for (const [words, name, said] of cases) for (const rule of [saysName, wakes, addressed]) assert.equal(rule(words, name), said, `${name}: ${words}`);
  assert.ok(INVITING.test("Come to the pier, the tide is low."), "an ordinary line with an inviting word");
});
