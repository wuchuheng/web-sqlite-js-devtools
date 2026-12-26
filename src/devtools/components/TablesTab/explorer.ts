import type { SqlValue, SchemaObject } from "../../services/databaseService";
export type { SchemaObject };

export type Order = { column: string; direction: "asc" | "desc" };

export const objectKey = (item: SchemaObject) => item.type + ":" + item.name;
export const objectPath = (id: string, key = "") =>
  "/openedDB/" + id + "/tables" + (key ? "/" + encodeURIComponent(key) : "");

export function routeKey(path: string) {
  const segment = path.match(/^\/openedDB\/[^/]+\/tables\/([^/]+)$/)?.[1];
  if (!segment) {
    return "";
  }
  try {
    return decodeURIComponent(segment);
  } catch {
    return "";
  }
}

const identifier = (name: string) => '"' + name.replaceAll('"', '""') + '"';

export function rowQuery(
  name: string,
  columns: string[],
  search: string,
  order?: Order,
) {
  let sql = "SELECT * FROM " + identifier(name);
  const params: string[] = [];
  if (search && columns.length) {
    // Bind once so quotes, % and _ are literal search characters.
    sql +=
      " WHERE "
      + columns
        .map(
          (column) =>
            "instr(lower(CAST("
            + identifier(column)
            + " AS TEXT)), lower(?1)) > 0",
        )
        .join(" OR ");
    params.push(search);
  }
  if (order && columns.includes(order.column)) {
    sql +=
      " ORDER BY "
      + identifier(order.column)
      + (order.direction === "asc" ? " ASC" : " DESC");
  }
  return { sql, params };
}

export function cellText(value: SqlValue, preview = false) {
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
    if (preview) {
      return "BLOB · " + bytes.length + " B";
    }
    return (
      "X'"
      + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
      + "'"
    );
  }
  if (value === null) {
    return "NULL";
  }
  return value === "" && preview ? "''" : String(value);
}

export function rowText(row: Record<string, SqlValue>) {
  return JSON.stringify(row, (_key, value) =>
    typeof value === "bigint"
    || value instanceof Uint8Array
    || value instanceof ArrayBuffer
      ? cellText(value)
      : value,
  );
}

export function pageSummary(total: number, page: number, limit: number) {
  return total
    ? `${page * limit + 1}–${Math.min(total, (page + 1) * limit)} of ${total}`
    : "0 rows";
}
