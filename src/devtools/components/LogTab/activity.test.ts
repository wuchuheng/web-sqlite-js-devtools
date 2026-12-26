import { equal } from "node:assert/strict";
import { test } from "node:test";
import type { LogEntry } from "../../hooks/useLogStreaming";
import { activity, matches, type Filters } from "./activity";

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
