import assert from "node:assert/strict";
import test from "node:test";
import { chunkArray, fetchAllPaginated } from "./supabasePagination";

test("fetchAllPaginated retrieves all rows even when server enforces a 150-row cap", async () => {
  const dataset = Array.from({ length: 425 }, (_, i) => ({ id: i + 1 }));
  const SERVER_CAP = 150;

  const calls: Array<{ from: number; to: number }> = [];
  const rows = await fetchAllPaginated(async (from, to) => {
    calls.push({ from, to });
    const slice = dataset.slice(from, Math.min(to + 1, from + SERVER_CAP));
    return {
      data: slice,
      error: null,
      count: dataset.length,
    };
  });

  assert.equal(rows.length, 425);
  assert.equal(rows[0].id, 1);
  assert.equal(rows[424].id, 425);
  assert.deepEqual(calls, [
    { from: 0, to: 999 },
    { from: 150, to: 1149 },
    { from: 300, to: 1299 },
  ]);
});

test("fetchAllPaginated handles 1000-row PostgREST cap cleanly", async () => {
  const dataset = Array.from({ length: 2350 }, (_, i) => ({ id: i + 1 }));

  const rows = await fetchAllPaginated(async (from, to) => {
    const slice = dataset.slice(from, Math.min(to + 1, from + 1000));
    return {
      data: slice,
      error: null,
      count: dataset.length,
    };
  });

  assert.equal(rows.length, 2350);
  assert.equal(rows[2349].id, 2350);
});

test("fetchAllPaginated handles missing count header when server caps at 150 rows", async () => {
  const dataset = Array.from({ length: 310 }, (_, i) => ({ id: i + 1 }));
  const SERVER_CAP = 150;

  const rows = await fetchAllPaginated(async (from, to) => {
    const slice = dataset.slice(from, Math.min(to + 1, from + SERVER_CAP));
    return {
      data: slice,
      error: null,
      count: null,
    };
  });

  assert.equal(rows.length, 310);
});

test("fetchAllPaginated handles empty dataset and propagates errors", async () => {
  const empty = await fetchAllPaginated(async () => ({ data: [], error: null, count: 0 }));
  assert.deepEqual(empty, []);

  await assert.rejects(
    () => fetchAllPaginated(async () => ({ data: null, error: new Error("permission denied"), count: null })),
    /permission denied/,
  );
});

test("fetchAllPaginated terminates cleanly with unique rows when misconfigured server ignores offsets and omits count", async () => {
  const sameRows = Array.from({ length: 60 }, (_, i) => ({ id: `row-${i + 1}` }));
  let callCount = 0;

  const rows = await fetchAllPaginated(async () => {
    callCount += 1;
    return {
      data: sameRows,
      error: null,
      count: null,
    };
  });

  assert.equal(callCount, 2);
  assert.equal(rows.length, 60);
  assert.equal(rows[0].id, "row-1");
  assert.equal(rows[59].id, "row-60");
});

test("chunkArray splits large contact lists cleanly without losing items", () => {
  const contacts = Array.from({ length: 625 }, (_, i) => i);
  const chunks = chunkArray(contacts, 250);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 250);
  assert.equal(chunks[1].length, 250);
  assert.equal(chunks[2].length, 125);
  assert.deepEqual(chunks.flat(), contacts);
  assert.deepEqual(chunkArray([], 250), []);
});
