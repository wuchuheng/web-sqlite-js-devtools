import { strict as assert } from "node:assert";
import { test } from "node:test";
import { compareSchema, readCatalog } from "./schemaDiff";

test("compare all pages by exact type and name, including a table and trigger that share a name", async () => {
  const table = ["table", "用户", "用户", "CREATE TABLE 用户 (id)"];
  const trigger = ["trigger", "用户", "用户", "CREATE TRIGGER 用户 ..."];
  const before = await readCatalog({
    query: async () => ({
      columns: [],
      rows: [table, trigger],
      truncated: false,
    }),
  });
  const after = await readCatalog({
    query: async (sql) => {
      const last = sql.endsWith("OFFSET 1");
      return {
        columns: [],
        rows: last
          ? [["index", "idx", "用户", "CREATE INDEX idx ..."]]
          : [[...table.slice(0, 3), "CREATE TABLE 用户(id,name)"]],
        truncated: !last,
      };
    },
  });
  assert.deepEqual(
    compareSchema(before, after).map((c) => [c.key, c.status]),
    [
      ["table:用户", "Changed"],
      ["trigger:用户", "Removed"],
      ["index:idx", "Added"],
    ],
  );
  assert.equal(
    compareSchema(after, before).find((c) => c.key === "index:idx")?.status,
    "Removed",
  );
  assert.deepEqual(compareSchema(before, before), []);
  await assert.rejects(
    readCatalog({
      query: async () => ({ columns: [], rows: [], truncated: true }),
    }),
    /limit/,
  );
});
