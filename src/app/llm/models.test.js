import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MODELS, isOldDefault, cleanModel, validateModels, hasErrors, moveItem, parseModelsJson, serializeModels } from "./models.js";

test("the default list is valid and its Instruct/Thinking models point at each other", () => {
  assert.equal(DEFAULT_MODELS.length, 5);
  assert.equal(hasErrors(DEFAULT_MODELS), false);
  const byId = Object.fromEntries(DEFAULT_MODELS.map(m => [m.id, m]));
  for (const m of DEFAULT_MODELS.filter(m => m.pair)) assert.equal(byId[m.pair].pair, m.id);
});

test("cleanModel trims, coerces and drops an empty pair", () => {
  assert.deepEqual(cleanModel({ label: " A ", id: " o/r ", thinking: 1, pair: "  " }), { label: "A", id: "o/r", thinking: true });
  assert.equal(cleanModel({ label: "A", id: "o/r", pair: "o/p" }).pair, "o/p");
});

test("validateModels reports one list of problems per model", () => {
  const errs = validateModels([
    { label: "", id: "ok/model" },
    { label: "B", id: "" },
    { label: "C", id: "no-slash" },
    { label: "D", id: "dup/id" }, { label: "E", id: "dup/id" },
    { label: "F", id: "p/self", pair: "p/self" },
    { label: "G", id: "p/lonely", pair: "p/missing" },
  ]);
  assert.deepEqual(errs[0], ["Enter a name."]);
  assert.deepEqual(errs[1], ["Enter a model ID."]);
  assert.deepEqual(errs[2], ["Use the form owner/repository."]);
  assert.deepEqual(errs[3], ["This ID is used more than once."]);
  assert.deepEqual(errs[4], ["This ID is used more than once."]);
  assert.deepEqual(errs[5], ["A model can't pair with itself."]);
  assert.deepEqual(errs[6], ["The paired model isn't in the list."]);
});

test("an empty list counts as an error", () => assert.equal(hasErrors([]), true));

test("moveItem swaps neighbours and ignores moves off either end", () => {
  assert.deepEqual(moveItem([1, 2, 3], 0, 1), [2, 1, 3]);
  assert.deepEqual(moveItem([1, 2, 3], 0, -1), [1, 2, 3]);
  assert.deepEqual(moveItem([1, 2, 3], 2, 1), [1, 2, 3]);
});

test("parseModelsJson accepts an array or { models } and drops entries that are not objects", () => {
  assert.deepEqual(parseModelsJson('[{"label":"A","id":"o/a"}, 5, null, []]'), { list: [{ label: "A", id: "o/a", thinking: false }], dropped: 3 });
  assert.equal(parseModelsJson('{"models":[{"label":"A","id":"o/a"}]}').list.length, 1);
  assert.throws(() => parseModelsJson("{"), /not valid JSON/);
  assert.throws(() => parseModelsJson('{"x":1}'), /Expected a list/);
  assert.throws(() => parseModelsJson("[1,2]"), /no models/);
});

test("serializeModels output parses back to the same list", () => {
  assert.deepEqual(parseModelsJson(serializeModels(DEFAULT_MODELS)).list, DEFAULT_MODELS.map(cleanModel));
});

test("isOldDefault recognises only the previous built-in list", () => {
  const old = ["onnx-community/LFM2.5-230M-ONNX", "onnx-community/LFM2.5-350M-ONNX", "LiquidAI/LFM2.5-1.2B-Instruct-ONNX", "LiquidAI/LFM2.5-1.2B-Thinking-ONNX"].map(id => ({ id }));
  assert.equal(isOldDefault(old), true);
  assert.equal(isOldDefault(DEFAULT_MODELS), false);
  assert.equal(isOldDefault("x"), false);
});
