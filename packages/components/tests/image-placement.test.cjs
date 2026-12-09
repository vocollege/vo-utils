const assert = require("node:assert/strict");
const { test } = require("node:test");
const { parse, print } = require("graphql");
const { imagePlacementInput, imagePlacementOperation } = require("../dist/Form/imagePlacement");

test("saving another field preserves the current association focus", () => {
  const file = { id: "image", focal_point: { x: 0.6, y: 0.7 }, placement_focal_point: { x: 0, y: 1 } };
  assert.deepEqual(imagePlacementInput(file), { id: "image" });
  assert.deepEqual(imagePlacementInput({ ...file, placementFocusEdited: true }), { id: "image", placement_focal_point: { x: 0, y: 1 } });
  assert.deepEqual(imagePlacementInput({ ...file, placement_focal_point: null, placementFocusEdited: true }), { id: "image", placement_focal_point: null });
});

test("opted-in queries fetch both points only on the images relation", () => {
  const original = parse("{ page(id: 1) { images { id } attachments { id } } }");
  const result = print(imagePlacementOperation(original));
  assert.match(result, /images \{\s+id\s+focal_point \{\s+x\s+y\s+\}\s+placement_focal_point/);
  assert.match(result, /attachments \{\s+id\s+\}/);
  assert.doesNotMatch(print(original), /focal_point/);
});
