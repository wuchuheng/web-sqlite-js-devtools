import { equal, match } from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { LogEntry } from "../../hooks/useLogStreaming";
import { SqlText } from "../../utils/sqlHighlighter";
import { activity, matches, type Filters } from "./activity";
import { exportLogs } from "./exportLogs";
import { LogList } from "./LogList";

const base: LogEntry = {
  type: "log-entry",
  tabId: 1,
  frameId: 0,
  documentId: "main",
  name: "demo",
  instanceId: "one",
  database: "demo",
  timestamp: 42,
  level: "debug",
  message: {
    sql: "SELECT ?",
    duration: 25,
    bind: ["Alice"],
    source: "devtools",
    transactionId: 0,
  },
};
const filters: Filters = {
  category: "Slow",
  source: "DevTools",
  threshold: 25,
  search: "alice",
  level: "debug",
};

test("roles label identical statements without filtering or changing the export", async () => {
  const all: Filters = {
    ...filters,
    category: "All",
    source: "",
    search: "",
    level: "",
  };
  const rows = [" devTool ", "", "  ", undefined, 42]
    .map((role) =>
      activity({
        ...base,
        migration: "1.0.0",
        message: { sql: "SELECT 1", source: "devtools", role },
      }),
    )
    .filter((row) => matches(row, all));
  const html = renderToStaticMarkup(
    createElement(LogList, { rows, threshold: 100, send: () => {} }),
  );
  equal(html.match(/class="monitor-summary"/g)?.length, 5);
  equal(html.includes("1.0.0"), false);
  equal(html.match(/class="monitor-role"/g)?.length, 1);
  match(html, /class="monitor-role" title="devTool">devTool<\/span>/);
  const events = JSON.parse(
    await exportLogs(rows.map((row) => row.entry)).text(),
  );
  equal(events[0].message.role, " devTool ");
  equal(events[0].migration, "1.0.0");
});

test("source, timing, bound parameters and transaction filters compose", () => {
  const row = activity(base);
  equal(row.sql, "SELECT ?");
  equal(row.transaction, "#0");
  equal(matches(row, filters), true);
  equal(matches(row, { ...filters, threshold: 26 }), false);
  equal(matches(row, { ...filters, source: "App" }), false);
  equal(matches(row, { ...filters, category: "Transactions" }), true);
  equal(matches(row, { ...filters, category: "Errors" }), false);
});

test("legacy and unstructured events stay inspectable without made-up SQL", () => {
  const legacy = activity({
    ...base,
    message: { action: "commit", sql: "COMMIT" },
  });
  equal(legacy.transaction, "Txn");
  equal(legacy.source, "Unknown");
  equal(
    activity({ ...base, message: { source: "internal" } }).source,
    "Internal",
  );
  const failure = activity({
    ...base,
    level: "error",
    message: { message: "Timed out" },
  });
  equal(failure.sql, "");
  equal(failure.details, "Timed out");
  equal(
    matches(failure, {
      ...filters,
      category: "Errors",
      source: "",
      search: "timed",
      level: "",
    }),
    true,
  );
});

test("only structured SQL receives syntax colors in the log summary", () => {
  const html = renderToStaticMarkup(
    createElement(LogList, {
      rows: [activity(base), activity({ ...base, message: "SELECT failed" })],
      threshold: 100,
      send: () => {},
    }),
  );
  match(html, /<code><span class="sql-keyword">SELECT<\/span> \?<\/code>/);
  match(html, /<code>SELECT failed<\/code>/);
  equal(html.includes("<pre>"), false);
});

test("SQLite highlights preserve whitespace and escape untrusted text", () => {
  const sql = "  sElEcT 0x42, 'FROM <script>中文' -- DELETE\n FROM t;\n";
  const html = renderToStaticMarkup(createElement(SqlText, { sql }));
  match(html, /class="sql-keyword">sElEcT</);
  match(html, /class="sql-number">0x42</);
  match(html, /class="sql-string">&#x27;FROM &lt;script&gt;中文&#x27;</);
  match(html, /class="sql-comment">-- DELETE</);
  equal(html.replace(/<\/?span[^>]*>/g, ""), renderToStaticMarkup(sql));
});

test("long statements keep their full text while bounding highlighted tokens", () => {
  const sql = "SELECT " + "1, ".repeat(5000) + "99;";
  for (const inline of [true, false]) {
    const html = renderToStaticMarkup(createElement(SqlText, { sql, inline }));
    equal(html.replace(/<\/?span[^>]*>/g, ""), sql);
    equal(html.endsWith("1, 99;"), true);
  }
  const emoji = "SELECT '" + "a".repeat(503) + "😀'";
  match(
    renderToStaticMarkup(createElement(SqlText, { sql: emoji, inline: true })),
    /😀/,
  );
});
