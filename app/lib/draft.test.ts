import assert from "node:assert/strict";
import { test } from "node:test";

import {
  closeTimeOf,
  type Draft,
  draftProblems,
  textExcess,
  textLimit,
} from "./draft.ts";

const NOW = Date.UTC(2027, 0, 1) / 1000;
const good: Draft = {
  question: "Will it rain?",
  outcomes: ["Yes", "No"],
  category: "Science",
  date: "2027-01-02",
  time: "16:00",
  rules: "Yes if it rains.",
  source: "The weather service",
};
const fields = (edit: Partial<Draft>) =>
  Object.keys(draftProblems({ ...good, ...edit }, NOW));

test("accepts a complete draft and reads its time as UTC", () => {
  assert.deepEqual(fields({}), []);
  assert.equal(closeTimeOf(good), NOW + 40 * 3_600);
});

test("names each field that needs work", () => {
  assert.deepEqual(fields({ question: "  " }), ["question"]);
  assert.deepEqual(fields({ question: "x".repeat(121) }), ["question"]);
  assert.deepEqual(fields({ outcomes: ["A", ""] }), ["outcomes"]);
  assert.deepEqual(fields({ outcomes: ["A", "a "] }), ["outcomes"]);
  assert.deepEqual(fields({ date: "" }), ["close"]);
  assert.deepEqual(fields({ date: "2027-01-01", time: "00:04" }), ["close"]);
  assert.deepEqual(fields({ date: "2028-01-02" }), ["close"]);
  assert.deepEqual(fields({ rules: "" }), ["rules"]);
  assert.deepEqual(fields({ source: "" }), ["source"]);
});

test("counts bytes, not characters, against the transaction limit", () => {
  const room = -textExcess({ ...good, rules: "" });
  assert.deepEqual(fields({ rules: "x".repeat(room) }), []);
  assert.deepEqual(fields({ rules: "x".repeat(room + 1) }), ["rules"]);
  assert.deepEqual(fields({ rules: "€".repeat(room / 2) }), ["rules"]);
  assert.equal(textLimit(2) - textLimit(8), 6 * 33);
});
