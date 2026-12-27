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

export const identifier = (name: string) =>
  '"' + name.replaceAll('"', '""') + '"';

export const operators = [
  "contains",
  "=",
  "!=",
  ">",
  ">=",
  "<",
  "<=",
  "IS NULL",
  "IS NOT NULL",
] as const;
export type ColumnFilter = {
  column: string;
  operator: (typeof operators)[number];
};

// A separate tag on every text result keeps real strings unambiguous without
// spending an extra output column (a SQLite table can already be at its limit).
function previewFields(columns: string[], pageSize: number) {
  const max = Math.min(
    65536,
    Math.floor((4 * 1024 * 1024) / (pageSize * columns.length)),
  );
  return columns
    .map((name) => {
      const col = "src." + identifier(name);
      return `CASE typeof(${col}) WHEN 'blob' THEN CASE WHEN length(${col}) > ${max} THEN 'B' || length(${col}) ELSE ${col} END WHEN 'text' THEN 'T' || ${col} ELSE ${col} END AS ${identifier(name)}`;
    })
    .join(", ");
}

export function decodePreview(rows: Record<string, SqlValue>[]) {
  const omitted = new Map<number, Map<string, number>>();
  const decoded = rows.map((source, index) => {
    const row: Record<string, SqlValue> = Object.create(null);
    for (const [name, value] of Object.entries(source)) {
      if (typeof value !== "string") {
        row[name] = value;
      } else if (value.startsWith("T")) {
        row[name] = value.slice(1);
      } else if (/^B\d+$/.test(value)) {
        if (!omitted.has(index)) {
          omitted.set(index, new Map());
        }
        omitted.get(index)!.set(name, Number(value.slice(1)));
      } else {
        throw new Error("Unexpected table preview value. Refresh the table.");
      }
    }
    return row;
  });
  return { rows: decoded, omitted };
}

export function rowQuery(
  name: string,
  columns: string[],
  search: string,
  order?: Order,
  filter?: ColumnFilter,
  previewSize?: number,
) {
  const projection =
    previewSize && columns.length ? previewFields(columns, previewSize) : "*";
  let sql =
    "SELECT "
    + projection
    + " FROM main."
    + identifier(name)
    + (previewSize ? " AS src" : "");
  const source = (column: string) =>
    (previewSize ? "src." : "") + identifier(column);
  const params: string[] = [];
  if (
    filter
    && columns.includes(filter.column)
    && operators.includes(filter.operator)
    && filter.operator !== "contains"
  ) {
    const unary = filter.operator.startsWith("IS ");
    sql +=
      " WHERE "
      + source(filter.column)
      + " "
      + filter.operator
      + (unary ? "" : " ?1");
    if (!unary) {
      params.push(search);
    }
  } else if (search && columns.length) {
    // Bind once so quotes, % and _ are literal search characters.
    sql +=
      " WHERE "
      + (filter && columns.includes(filter.column) ? [filter.column] : columns)
        .map(
          (column) =>
            "instr(lower(CAST(" + source(column) + " AS TEXT)), lower(?1)) > 0",
        )
        .join(" OR ");
    params.push(search);
  }
  if (order && columns.includes(order.column)) {
    sql +=
      " ORDER BY "
      + source(order.column)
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
