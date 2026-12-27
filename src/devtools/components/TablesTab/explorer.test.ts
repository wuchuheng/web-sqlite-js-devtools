import { streamWindow } from "../../hooks/useGridWindow";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SchemaDDLView } from "./SchemaDDLView";
import {
  cellText,
  decodePreview,
  type ColumnFilter,
  objectPath,
  pageSummary,
  routeKey,
  rowQuery,
  rowText,
} from "./explorer";

test("DDL highlights SQLite types and constraints without changing the definition", () => {
  const ddl = `CREATE TABLE "日志" (
  id INTEGER PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('release', 'dev')),
  n REAL DEFAULT 1.5 -- <value>
)`;
  const html = renderToStaticMarkup(createElement(SchemaDDLView, { ddl }));
  const code = html.match(/<pre>([\s\S]+)<\/pre>/)?.[1];
  assert.ok(code);
  assert.match(code, /class="sql-keyword">CREATE</);
  assert.match(code, /class="sql-type">INTEGER</);
  assert.match(code, /class="sql-type">TEXT</);
  assert.match(code, /class="sql-string">&#x27;release&#x27;</);
  assert.match(code, /class="sql-number">1\.5</);
  assert.match(code, /class="sql-comment">-- &lt;value&gt;</);
  assert.equal(code.replace(/<\/?span[^>]*>/g, ""), renderToStaticMarkup(ddl));
});

test("Object routes keep literal percent-escapes, slash, Unicode and duplicate names", () => {
  for (const name of ["", "..", "%2F", "/", "表 #1 ?", "a%20b", "a b", "a:b"]) {
    for (const type of ["table", "trigger"]) {
      const key = type + ":" + name;
      assert.equal(routeKey(objectPath("doc:id", key)), key);
    }
  }
});

test("SQLite handles filters and sort before pagination, including quoted identifiers", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE "用户"" log"("n" INTEGER, "full ""name" TEXT);
      INSERT INTO "用户"" log" VALUES (1,'10%_Joe'), (2,'101 Joe'), (3,'10%_joe');`);
    const { sql, params } = rowQuery(
      '用户" log',
      ["n", 'full "name'],
      "%_JOE",
      { column: "n", direction: "desc" },
    );
    assert.equal(db.prepare(sql + " LIMIT 1 OFFSET 0").get(...params)?.n, 3);
    assert.equal(db.prepare(sql + " LIMIT 1 OFFSET 1").get(...params)?.n, 1);
    assert.equal(db.prepare(sql).all("' OR 1=1 --").length, 0);
  } finally {
    db.close();
  }
  assert.equal(pageSummary(0, 0, 50), "0 rows");
  assert.equal(pageSummary(53, 1, 50), "51–53 of 53");
});

test("Cell and JSON row copies distinguish null, empty text, exact integers and blobs", () => {
  const bytes = new Uint8Array([0, 255]);
  assert.equal(cellText(bytes.buffer), "X'00ff'");
  assert.equal(cellText(bytes, true), "BLOB · 2 B");
  assert.notEqual(cellText(null, true), cellText("", true));
  assert.deepEqual(
    JSON.parse(
      rowText({ id: 9007199254740993n, bytes, missing: null, blank: "" }),
    ),
    { id: "9007199254740993", bytes: "X'00ff'", missing: null, blank: "" },
  );
});

test("stream grids keep ten million rows within layout limits and reach each end", () => {
  const count = 10_000_000;
  const height = 28;
  const viewport = 533;
  const range = 16_000_000 - viewport;
  const first = streamWindow(count, height, 0, viewport);
  const middle = streamWindow(count, height, range / 2, viewport);
  const last = streamWindow(count, height, range, viewport);
  assert.equal(first.indices[0], 0);
  assert.equal(first.before, 0);
  assert.ok(middle.indices.includes(5_000_000));
  assert.equal(last.indices.at(-1), count - 1);
  assert.equal(last.after, 0);
  for (const window of [first, middle, last]) {
    assert.ok(window.indices.length <= Math.ceil(viewport / height) + 13);
    assert.equal(
      window.before + window.indices.length * height + window.after,
      16_000_000,
    );
  }
  assert.deepEqual(streamWindow(2, height, 300, viewport), {
    before: 0,
    after: 0,
    indices: [0, 1],
  });
  assert.deepEqual(streamWindow(0, height, 0, viewport).indices, []);
});

test("live table projection bounds dynamic BLOBs and keeps SQL sort, NULL and text semantics", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`CREATE TABLE "binary""数据"(id INTEGER PRIMARY KEY, "any""field", raw BLOB);
    INSERT INTO "binary""数据" VALUES (1, zeroblob(10485760), zeroblob(70000)),
      (2, x'ff', NULL), (3, 'B10485760', 'BLOB · 10485760 B'), (4, NULL, 'T');`);
  const columns = ["id", 'any"field', "raw"];
  function load(filter?: ColumnFilter, search = "") {
    const { sql, params } = rowQuery(
      'binary"数据',
      columns,
      search,
      { column: columns[1], direction: "desc" },
      filter,
      500,
    );
    const wire = db.prepare(sql).all(...params);
    assert.ok(JSON.stringify(wire).length < 512);
    return decodePreview(wire);
  }
  const { rows, omitted } = load();
  assert.deepEqual(
    rows.map((row) => row.id),
    [2, 1, 3, 4],
  );
  assert.deepEqual(rows[0][columns[1]], new Uint8Array([255]));
  assert.equal(omitted.get(1)?.get(columns[1]), 10485760);
  assert.equal(omitted.get(1)?.get("raw"), 70000);
  assert.equal(Object.hasOwn(rows[1], "raw"), false);
  assert.equal(rows[2][columns[1]], "B10485760");
  assert.equal(rows[2].raw, "BLOB · 10485760 B");
  assert.equal(rows[3].raw, "T");
  assert.deepEqual(
    load({ column: "raw", operator: "IS NULL" }).rows.map((r) => r.id),
    [2],
  );
  assert.deepEqual(
    load({ column: columns[1], operator: "=" }, "B10485760").rows.map(
      (r) => r.id,
    ),
    [3],
  );
});
