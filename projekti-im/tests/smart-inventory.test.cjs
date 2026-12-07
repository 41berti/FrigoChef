const assert = require("node:assert/strict");
const { test } = require("node:test");
const load = require("./load.cjs");
const perberesit = load("src/data/perberesit.ts", {
  "./katalogu-perberesve.json": require("../src/data/katalogu-perberesve.json"),
});
const inventari = load("src/data/inventari.ts", { "@/data/perberesit": perberesit });
const settings = load("src/data/preferencat.ts");
const egg = { id: "egg", vendi: "refrigerator" };
const frozenEgg = { ...egg, vendi: "freezer" };

function storage(adapter) {
  return load("src/data/ruajtjaEInventarit.ts", {
    "@react-native-async-storage/async-storage": adapter,
    "@/data/inventari": inventari,
    "@/data/preferencat": settings,
  });
}

test("known aliases share an ID and custom labels retain their original display text", () => {
  assert.deepEqual(inventari.perberesNgaTeksti("  VEZË  "), { id: "egg" });
  assert.deepEqual(inventari.perberesNgaTeksti("  Tâhini  "), { id: "custom:tahini", emri: "Tâhini" });
  assert.equal(inventari.perberesNgaTeksti("ta\nhini"), undefined);
  assert.equal(inventari.perberesNgaTeksti(" ".repeat(8)), undefined);
  assert.equal(inventari.perberesNgaTeksti("a".repeat(41)), undefined);
});

test("duplicates are location-scoped and moves merge with an existing destination", () => {
  const saved = [egg];
  assert.equal(inventari.shtoNeInventar(saved, { ...egg }), saved);
  const duplicateLocations = inventari.shtoNeInventar(saved, frozenEgg);
  assert.deepEqual(duplicateLocations, [egg, frozenEgg]);
  assert.deepEqual(inventari.zhvendosNeInventar(duplicateLocations, egg, "freezer"), [frozenEgg]);
  assert.deepEqual(inventari.zhvendosNeInventar(saved, egg, "pantry"), [{ ...egg, vendi: "pantry" }]);
  assert.deepEqual(inventari.hiqNgaInventari(duplicateLocations, frozenEgg), saved);
  assert.equal(inventari.zhvendosNeInventar(saved, frozenEgg, "pantry"), saved);
});

test("recipe handoff deduplicates saved groceries and leaves inventory untouched", () => {
  const manual = { id: "custom:tahini", emri: "Tahini", vendi: "pantry" };
  const saved = [egg, frozenEgg, manual];
  const handoff = inventari.perberesitPerReceta(saved);
  assert.deepEqual(handoff, [{id: "egg", emri: undefined}, { id: "custom:tahini", emri: "Tahini" }]);
  handoff.pop();
  assert.deepEqual(saved, [egg, frozenEgg, manual]);
});

test("decoding retains valid rows alongside malformed entries and rejects unreadable snapshots", () => {
  assert.deepEqual(inventari.lexoInventarin(null), { rreshtat: [], rikuperuar: false });
  assert.throws(() => inventari.lexoInventarin("{"), SyntaxError);
  assert.throws(() => inventari.lexoInventarin('{"version":2,"entries":[]}'), /Unsupported/);
  const bad = { id: "custom:forged", emri: "Tahini", vendi: "pantry" };
  assert.deepEqual(inventari.lexoInventarin(JSON.stringify({
    version: 1, entries: [egg, null, egg, frozenEgg, bad, { ...egg, vendi: "dairy" }],
  })), { rreshtat: [egg, frozenEgg], rikuperuar: true });
  assert.throws(() => inventari.lexoInventarin(JSON.stringify({ version: 1, entries: [bad] })), /readable/);
});

test("queued writes survive restart, preserve the last durable value on failure, and retry", async () => {
  let disk = null;
  let fail = false;
  const adapter = {
    async getItem(key) { assert.equal(key, "frigochef.inventory.v1"); return disk; },
    async setItem(key, data) {
      assert.equal(key, "frigochef.inventory.v1");
      await new Promise((resolve) => setTimeout(resolve, 3));
      if (fail) throw new Error("offline storage");
      disk = data;
    },
  };
  const live = storage(adapter);
  const first = live.ruajInventarin([egg]);
  const second = live.ruajInventarin([egg, frozenEgg]);
  assert.deepEqual((await live.merrInventarin()).rreshtat, [egg, frozenEgg]);
  await Promise.all([first, second]);
  assert.deepEqual((await storage(adapter).merrInventarin()).rreshtat, [egg, frozenEgg]);
  fail = true;
  await assert.rejects(live.ruajInventarin([]), /offline storage/);
  assert.deepEqual((await live.merrInventarin()).rreshtat, [egg, frozenEgg]);
  fail = false;
  await live.ruajInventarin([]);
  assert.deepEqual((await storage(adapter).merrInventarin()).rreshtat, []);
  await assert.rejects(storage({ async getItem() { throw new Error("read error"); } }).merrInventarin(), /read error/);
});
