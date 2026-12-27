import { deepEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import init from "@sqlite.org/sqlite-wasm";
import { createReader } from "./snapshotReader";
import { readCreationTimes } from "./fileSnapshot";

test("creation times come from each version even across a snapshot page boundary", async () => {
  const sqlite = await init();
  const db = new sqlite.oo1.DB(":memory:", "c");
  db.exec(`CREATE TABLE release(id INTEGER PRIMARY KEY, version TEXT, createdAt TEXT);
    INSERT INTO release VALUES(1, '0.0.0', '2026-03-04T01:02:03.012Z');
    WITH RECURSIVE versions(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM versions WHERE n < 1000)
    INSERT INTO release SELECT n, '1.0.'||n, 'invalid' FROM versions;
    INSERT INTO release VALUES(1001, '2.0.0', '2026-04-05T05:06:07.456Z');`);
  const bytes = sqlite.capi.sqlite3_js_db_export(db.pointer!);
  db.close();
  const reader = await createReader(bytes);
  try {
    const times = await readCreationTimes({
      ...reader,
      query: async (sql) => reader.query(sql),
    });
    deepEqual(
      [...times],
      [
        ["0.0.0", "2026-03-04T01:02:03.012Z"],
        ["2.0.0", "2026-04-05T05:06:07.456Z"],
      ],
    );
  } finally {
    reader.close();
  }
});

test("a real SQLite snapshot supports inspection but cannot run changes or attach files", async () => {
  const sqlite = await init();
  const db = new sqlite.oo1.DB(":memory:", "c");
  db.exec(
    `CREATE TABLE "a""b"(n INTEGER); INSERT INTO "a""b" VALUES(9223372036854775807);`,
  );
  const bytes = sqlite.capi.sqlite3_js_db_export(db.pointer!);
  db.close();
  const reader = await createReader(bytes);
  try {
    deepEqual(
      reader.tables.map((t) => [t.name, t.count]),
      [['a"b', 1]],
    );
    deepEqual(reader.query('SELECT n, n FROM "a""b"').rows, [
      [9223372036854775807n, 9223372036854775807n],
    ]);
    deepEqual(reader.query("SELECT 1 AS a, 2 AS a WHERE 0").columns, [
      "a",
      "a",
    ]);
    deepEqual(reader.query(`SELECT name FROM pragma_table_info('a"b')`).rows, [
      ["n"],
    ]);
    for (const sql of [
      'SELECT 1; DELETE FROM "a""b"',
      'WITH t AS (SELECT 1) UPDATE "a""b" SET n=1',
      "PRAGMA query_only=OFF",
      "ATTACH ':memory:' AS other",
      "CREATE TEMP TABLE temp1(n)",
      "VACUUM INTO 'copy'",
    ]) {
      throws(() => reader.query(sql));
    }
    equal(
      reader.query('SELECT n FROM "a""b"').rows[0][0],
      9223372036854775807n,
    );
    equal(
      reader.query(
        "WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM t WHERE n<1500) SELECT n FROM t",
      ).truncated,
      true,
    );
  } finally {
    reader.close();
  }
});

test("a zero-byte initial version opens as an empty read-only database", async () => {
  const reader = await createReader(new Uint8Array());
  try {
    deepEqual(reader.tables, []);
    deepEqual(reader.query("SELECT 1").rows, [[1]]);
    throws(() => reader.query("CREATE TABLE forbidden(id)"));
  } finally {
    reader.close();
  }
});
