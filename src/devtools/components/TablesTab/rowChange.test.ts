import { strict as assert } from "node:assert";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test } from "node:test";
import type { TableSchema } from "../../services/databaseService";
import {
  currentSelection,
  selectTarget,
  receiveChange,
} from "../../services/inspectionSession";
import { applyTableChange, type Change } from "../../services/tableMutation";
import { rowQuery } from "./explorer";
import { editableRow, reviewChange, type Field, type Row } from "./rowChange";

const table = 't" 记录';
function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE "t"" 记录" (
    id INTEGER, bucket TEXT COLLATE NOCASE, payload BLOB, note TEXT UNIQUE ON CONFLICT REPLACE,
    n INTEGER DEFAULT 11, display TEXT AS (upper(note)), PRIMARY KEY(bucket,id)
  ) WITHOUT ROWID;
  INSERT INTO "t"" 记录" VALUES (9223372036854775807,'X',x'00ff','keep',7),(2,'Y',NULL,'safe',8);
  CREATE TEMP TABLE "t"" 记录"(id INTEGER);`);
  const schema = {
    columns: db
      .prepare("SELECT * FROM pragma_table_xinfo(?, 'main')")
      .all(table),
    ddl: db
      .prepare("SELECT sql FROM main.sqlite_schema WHERE type='table'")
      .get()!.sql,
    stamp: { kind: "table", file: "", schemaVersion: 1, canWrite: true },
  } as unknown as TableSchema;
  const read = db.prepare('SELECT * FROM main."t"" 记录" WHERE bucket=?');
  read.setReadBigInts(true);
  const row = (key: string) => read.get(key) as Row;
  return { db, schema, row };
}

test("a reviewed change targets main, protects ordered PK fields and aborts conflicting replacements", (t) => {
  const { db, schema, row } = fixture();
  t.after(() => db.close());
  const original = row("X");
  const update = (name: string, field: Field) =>
    reviewChange("Update", table, schema, original, new Map([[name, field]]))
      .change;
  const text = (text: string): Field => ({ kind: "Text", text });
  const run = ({ sql, params }: Change) =>
    db.prepare(sql).run(...(params as SQLInputValue[]));
  assert.equal(editableRow(schema.columns, { ...original, id: null }), false);
  assert.equal(
    editableRow(
      schema.columns.map((c) => ({ ...c, pk: 0 })),
      original,
    ),
    false,
  );
  assert.throws(() => update("bucket", text("bad")), /read only/);
  assert.throws(() => update("display", text("bad")), /read only/);
  assert.throws(
    () => update("payload", { kind: "Blob", text: "x1" }),
    /hexadecimal/,
  );
  assert.throws(
    () => update("n", { kind: "Integer", text: "9223372036854775808" }),
    /64-bit/,
  );
  assert.throws(() => update("note", text("keep")), /Change at least/);
  assert.throws(() => run(update("note", text("safe"))), /UNIQUE/);
  assert.equal(row("Y").note, "safe");
  const plan = update("note", text("雪' OR 1=1 --"));
  assert.deepEqual(plan.params.slice(1, 3), ["X", 9223372036854775807n]);
  assert.equal(plan.sql.includes("雪"), false);
  assert.equal(run(plan).changes, 1);
  assert.equal(row("X").note, plan.params[0]);
  assert.equal(run(plan).changes, 0);
  const fields = new Map<string, Field>([
    ["bucket", text("Z")],
    ["id", { kind: "Integer", text: "3" }],
    ["note", text("")],
    ["payload", { kind: "Blob", text: "00aB" }],
  ]);
  run(reviewChange("Insert", table, schema, undefined, fields).change);
  assert.equal(row("Z").note, "");
  assert.equal(row("Z").n, 11n);
  assert.deepEqual(row("Z").payload, new Uint8Array([0, 171]));
  assert.throws(
    () =>
      reviewChange(
        "Delete",
        table,
        { ...schema, stamp: { ...schema.stamp!, kind: "view" } },
        original,
        new Map(),
      ),
    /read only/,
  );
});

test("typed binding transport checks identity, schema and exactly one direct write before commit", async (t) => {
  const { db, schema, row } = fixture();
  const target = {
    tabId: 1,
    frameId: 0,
    documentId: "doc",
    instanceId: "test",
    name: "live",
  };
  const tx = {
    query: async (
      sql: string,
      params: SQLInputValue[] = [],
      options?: unknown,
    ) => {
      assert.deepEqual(options, { role: "devTool" });
      return db.prepare(sql).all(...params);
    },
    exec: async (sql: string, params: SQLInputValue[], options?: unknown) => {
      assert.equal(options, undefined);
      return db.prepare(sql).run(...params);
    },
  };
  const instance = {
    transaction: async (fn: (connection: typeof tx) => Promise<void>) => {
      db.exec("BEGIN");
      try {
        await fn(tx);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
  Object.assign(globalThis, {
    window: { [Symbol.for("web-sqlite-devtools.resolve")]: () => instance },
    chrome: {
      devtools: { inspectedWindow: { tabId: 1 } },
      scripting: {
        executeScript: async ({
          func,
          args,
        }: {
          func: (...args: unknown[]) => unknown;
          args: unknown[];
        }) => [
          {
            ...target,
            result: await func(...JSON.parse(JSON.stringify(args))),
          },
        ],
      },
    },
  });
  selectTarget(target);
  t.after(() => {
    db.close();
    selectTarget();
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "chrome");
  });
  const remove = reviewChange(
    "Delete",
    table,
    schema,
    row("X"),
    new Map(),
  ).change;
  const apply = (plan: Change) =>
    applyTableChange(currentSelection(target)!, 0, plan);
  await assert.rejects(apply({ ...remove, schemaVersion: 2 }), /changed/);
  await assert.rejects(apply({ ...remove, file: "different" }), /changed/);
  await assert.rejects(
    apply({ ...remove, sql: 'DELETE FROM main."t"" 记录"', params: [] }),
    /one matching/,
  );
  assert.equal(row("Y").note, "safe");
  await apply(remove);
  assert.equal(row("X"), undefined);
  await assert.rejects(apply(remove), /one matching/);
  receiveChange(target);
  await assert.rejects(apply(remove), /selection changed/);
});

test("column filters bind literal text and distinguish NULL from empty", (t) => {
  const { db } = fixture();
  t.after(() => db.close());
  const query = (
    operator: "=" | "IS NULL" | "contains",
    column: string,
    search: string,
  ) => {
    const { sql, params } = rowQuery(
      table,
      ["bucket", "note", "payload"],
      search,
      undefined,
      { operator, column },
    );
    return db.prepare(sql).all(...params).length;
  };
  assert.equal(query("IS NULL", "payload", "ignored"), 1);
  assert.equal(query("=", "note", ""), 0);
  assert.equal(query("contains", "note", "SAF"), 1);
  assert.equal(query("contains", "bucket", "SAF"), 0);
  assert.equal(query("=", "note", "' OR 1=1 --"), 0);
});
