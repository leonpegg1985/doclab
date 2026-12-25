import { test } from "node:test";
import assert from "node:assert/strict";
import { splitReasoning } from "./reasoning.ts";

test("text without a think block is all answer", () => {
  assert.deepEqual(splitReasoning("plain"), { reasoning: "", answer: "plain", thinking: false });
  assert.deepEqual(splitReasoning(""), { reasoning: "", answer: "", thinking: false });
});

test("a finished think block is taken out of the answer", () => {
  assert.deepEqual(splitReasoning("a<think>x</think>b"), { reasoning: "x", answer: "ab", thinking: false });
  assert.deepEqual(splitReasoning("<think>x</think>"), { reasoning: "x", answer: "", thinking: false });
});

test("an open think block means the model is still thinking", () => {
  assert.deepEqual(splitReasoning("<think>so far"), { reasoning: "so far", answer: "", thinking: true });
  assert.deepEqual(splitReasoning("hi <think>"), { reasoning: "", answer: "hi ", thinking: true });
});

test("only the first think block is split off", () => {
  const r = splitReasoning("<think>one</think>mid<think>two</think>end");
  assert.equal(r.reasoning, "one");
  assert.equal(r.answer, "mid<think>two</think>end");
});
