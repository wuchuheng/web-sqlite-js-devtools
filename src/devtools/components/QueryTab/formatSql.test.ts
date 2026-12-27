import { deepEqual, equal, match, ok, throws } from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { history, undo } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { formatSql } from "./formatSql";

test("formatting a multi-statement SQLite script is one undoable edit", () => {
  const doc =
    "SELECT name, type FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY name; SELECT 2;";
  const original = EditorState.create({ doc, extensions: [history()] });
  const change = formatSql(original);
  ok(change);
  const state = original.update(change).state;
  match(
    state.doc.toString(),
    /SELECT\n {2}name,\n {2}type\nFROM\n {2}sqlite_schema\nWHERE\n {2}name NOT GLOB 'sqlite_\*'\nORDER BY\n {2}name;\n\nSELECT\n {2}2;/,
  );
  equal(formatSql(state), undefined);
  let restored = "";
  ok(
    undo({
      state,
      dispatch: (tr) => {
        restored = tr.state.doc.toString();
      },
    }),
  );
  equal(restored, doc);
});

test("formatting a selection leaves identical text elsewhere and boundary spaces alone", () => {
  const before = "SELECT a,b FROM t; SELECT";
  const selected = " a,b ";
  const after = "FROM u;";
  const state = EditorState.create({
    doc: before + selected + after,
    selection: { anchor: before.length, head: before.length + selected.length },
  });
  const spec = formatSql(state);
  ok(spec);
  const next = state.update(spec).state;
  const range = next.selection.main;
  const formatted = next.sliceDoc(range.from, range.to);
  equal(next.doc.toString(), before + formatted + after);
  match(formatted, /^ a,\s+b $/);
});

test("SQLite bindings, quotes, comments and values survive formatting", () => {
  const doc = `-- SELECT 1;
WITH sample(v) AS (VALUES ('a ''quote'';  two  spaces')) SELECT v, x'00FF' AS bytes, :id AS "user name", $n + 2 AS n FROM sample WHERE v NOT GLOB 'a_';`;
  const state = EditorState.create({ doc });
  const change = formatSql(state);
  ok(change);
  const formatted = state.update(change).newDoc.toString();
  match(formatted, /-- SELECT 1;/);
  const db = new DatabaseSync(":memory:");
  try {
    const read = (sql: string) => db.prepare(sql).all({ id: 7, n: 9 });
    deepEqual(read(formatted), read(doc));
  } finally {
    db.close();
  }
});

test("empty or unparseable input does not produce an editor change", () => {
  equal(formatSql(EditorState.create({ doc: "  \n " })), undefined);
  const broken = EditorState.create({ doc: "SELECT 'unfinished" });
  throws(() => formatSql(broken));
  equal(broken.doc.toString(), "SELECT 'unfinished");
});
