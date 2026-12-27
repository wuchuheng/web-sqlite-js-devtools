import { match, doesNotMatch, equal } from "node:assert/strict";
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

function renderTree(id: string, search = "", catalog = objects, selected = 0) {
  const tree = createElement(ObjectTree, {
    id,
    search,
    objects: catalog,
    loading: false,
    counts: { "staging/2025": 0, "orders summary": 2 },
    selected: id === "main:1" ? catalog[selected] : undefined,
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

const catalog: SchemaObject[] = Array.from({ length: 1000 }, (_, i) => {
  const name = "item_" + String(i).padStart(3, "0");
  return { name, type: "table", tableName: name, sql: null };
});

test("large categories mount only the first 100 rows and keep exact counts", () => {
  const tree = renderTree("frame:2", "", [...catalog, objects[2]]);
  match(tree, /Tables <span>1000<\/span>/);
  match(tree, /Views <span>1<\/span>/);
  match(tree, /1–100/);
  match(tree, /aria-label="Previous Tables page" disabled/);
  match(tree, /aria-label="Next Tables page"/);
  doesNotMatch(tree, /Next Views page|item_100/);
  equal(tree.match(/class="db-object"/g)?.length, 101);
});

test("search covers the full catalog and hides controls for exactly 100 matches", () => {
  const tree = renderTree("frame:2", "ITEM_9", catalog);
  match(tree, /Tables <span>100<\/span>/);
  match(tree, /title="item_999"/);
  doesNotMatch(tree, /db-catalog-page|item_899/);
});

test("a selected object on a partial last page stays reachable", () => {
  const tree = renderTree("main:1", "", catalog.slice(0, 908), 907);
  match(tree, /901–908/);
  match(tree, /aria-label="Next Tables page" disabled/);
  match(tree, /title="item_907" aria-current="page"/);
  equal(tree.match(/class="db-object"/g)?.length, 8);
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
