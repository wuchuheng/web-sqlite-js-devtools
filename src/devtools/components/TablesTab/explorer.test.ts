import { strict as assert } from "node:assert";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SchemaDDLView } from "./SchemaDDLView";
import {
  cellText,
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
