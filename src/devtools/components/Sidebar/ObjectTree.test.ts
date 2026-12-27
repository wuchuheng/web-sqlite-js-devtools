import { match, doesNotMatch } from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server.js";
import type { SchemaObject } from "../TablesTab/explorer";
import { ObjectTree } from "./ObjectTree";

const objects: SchemaObject[] = [
  { name: "staging/2025", type: "table", tableName: "staging/2025", sql: null },
  { name: "orders", type: "table", tableName: "orders", sql: null },
  {
    name: "orders summary",
    type: "view",
    tableName: "orders summary",
    sql: null,
  },
  { name: "by_date", type: "index", tableName: "orders", sql: null },
  { name: "updated", type: "trigger", tableName: "orders", sql: null },
];

function renderTree(id: string, search = "") {
  const tree = createElement(ObjectTree, {
    id,
    search,
    objects,
    loading: false,
    counts: { "staging/2025": 0, "orders summary": 2 },
    selected: id === "main:1" ? objects[0] : undefined,
  });
  return renderToStaticMarkup(
    createElement(StaticRouter, { location: "/" }, tree),
  );
}

test("each branch opens its own instance and keeps table names in one URL segment", () => {
  const active = renderTree("main:1");
  const sibling = renderTree("frame:2");
  match(active, /aria-current="page"/);
  match(active, /href="\/openedDB\/main:1\/tables\/table%3Astaging%2F2025"/);
  match(sibling, /href="\/openedDB\/frame:2\/tables\/table%3Astaging%2F2025"/);
  doesNotMatch(sibling, /main:1|aria-current/);
});

test("object search includes non-table objects and only shows known row counts", () => {
  const all = renderTree("main:1");
  match(all, /<code>0<\/code>/);
  doesNotMatch(all, /<code>2<\/code>/);
  match(all, /index%3Aby_date/);
  match(all, /trigger%3Aupdated/);
  const filtered = renderTree("frame:2", "OrDeRs");
  match(filtered, /table%3Aorders/);
  match(filtered, /view%3Aorders%20summary/);
  doesNotMatch(filtered, /staging|<code>|by_date|updated/);
});
