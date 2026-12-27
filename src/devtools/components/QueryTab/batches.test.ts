import { deepEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { RowBatches } from "./batches";
import { delimitedResults, jsonResults } from "./values";

test("short batches preserve absolute indexes, positional values and exports after eviction", async () => {
  const result = {
    columns: ["same", "same", "=header"],
    rows: [
      [1, null, ""],
      [2, "多行\n文字", "=formula"],
      [3, new Uint8Array([0, 255]), 9223372036854775807n],
      [4, "A,B", '"'],
      [5, false, "0001"],
      [6, "last", new Uint8Array()],
    ],
  };
  const blocks = new RowBatches();
  blocks.append(result.rows.slice(0, 2));
  for (const row of result.rows.slice(2)) {
    blocks.append([row]);
  }
  blocks.append([]);
  equal(blocks.length, 6);
  deepEqual(await blocks.range(1, 5), result.rows.slice(1, 5));
  deepEqual(await blocks.range(4, 6), result.rows.slice(4));
  deepEqual(await blocks.range(0, 3), result.rows.slice(0, 3));
  const progress: number[] = [];
  const { signal } = new AbortController();
  const csv = await blocks.export(result.columns, "csv", signal, (n) =>
    progress.push(n),
  );
  equal(await csv.text(), delimitedResults(result, ","));
  deepEqual(progress, [2, 3, 4, 5, 6]);
  const json = await blocks.export(result.columns, "json", signal, () => {});
  deepEqual(JSON.parse(await json.text()), JSON.parse(jsonResults(result)));
});

test("empty snapshots keep column names and cancelled exports never return partial files", async () => {
  const rows = new RowBatches();
  const ctrl = new AbortController();
  const empty = await rows.export(["x"], "json", ctrl.signal, () => {});
  deepEqual(JSON.parse(await empty.text()), { columns: ["x"], rows: [] });
  rows.append([[1]]);
  rows.append([[2]]);
  await rejects(
    rows.export(["x"], "csv", ctrl.signal, () => ctrl.abort()),
    { name: "AbortError" },
  );
  deepEqual(await rows.range(0, 2), [[1], [2]]);
});
