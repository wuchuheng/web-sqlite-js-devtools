import type { LogEntry } from "../../hooks/useLogStreaming";

const text = (value: unknown) =>
  typeof value === "string" ? value : (JSON.stringify(value) ?? "");

function sourceLabel(source: unknown) {
  switch (source) {
    case "app":
      return "App";
    case "devtools":
      return "DevTools";
    case "internal":
      return "Internal";
    default:
      return "Unknown";
  }
}

export function activity(entry: LogEntry) {
  const data = (
    entry.message && typeof entry.message === "object" ? entry.message : {}
  ) as Record<string, unknown>;
  const sql = typeof data.sql === "string" ? data.sql : "";
  const duration =
    typeof data.duration === "number" && Number.isFinite(data.duration)
      ? data.duration
      : undefined;
  const source = sourceLabel(data.source);
  const parameters = data.bind === undefined ? "" : JSON.stringify(data.bind);
  const transaction =
    typeof data.transactionId === "number"
      ? "#" + data.transactionId
      : /^\s*(?:BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE|END)\b/i.test(sql)
          || /^(commit|rollback)$/.test(String(data.action))
        ? "Txn"
        : "";
  const error = entry.level === "error" || !!data.error;
  const details = text(
    data.error ?? data.message ?? (sql ? "" : entry.message),
  );
  return {
    entry,
    sql,
    duration,
    source,
    role: typeof data.role === "string" ? data.role.trim() : "",
    parameters,
    transaction,
    error,
    details,
  };
}

export type Activity = ReturnType<typeof activity>;
export type Category = "All" | "Slow" | "Errors" | "Transactions";
export type Filters = {
  category: Category;
  source: string;
  search: string;
  threshold: number;
  level: string;
};
export function matches(row: Activity, filters: Filters) {
  const { category, source, search, threshold, level } = filters;
  if (level && row.entry.level !== level) {
    return false;
  }
  if (source && row.source !== source) {
    return false;
  }
  if (category === "Errors" && !row.error) {
    return false;
  }
  if (
    category === "Slow"
    && (row.duration === undefined || row.duration < threshold)
  ) {
    return false;
  }
  if (category === "Transactions" && !row.transaction) {
    return false;
  }
  const term = search.trim().toLowerCase();
  return (
    !term
    || [row.sql, row.parameters, row.details, row.transaction, row.source].some(
      (value) => value.toLowerCase().includes(term),
    )
  );
}
