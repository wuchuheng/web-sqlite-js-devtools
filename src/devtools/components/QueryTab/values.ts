import type { SqlValue } from "../../../types/DB";

type Grid = { columns: string[]; rows: SqlValue[][] };

function hex(blob: ArrayBuffer | Uint8Array) {
  const bytes = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
  let text = "";
  for (const byte of bytes) {
    text += byte.toString(16).padStart(2, "0");
  }
  return text;
}

export function displayValue(value: SqlValue) {
  if (value === null) {
    return "NULL";
  }
  if (typeof value === "object") {
    return "X'" + hex(value) + "'";
  }
  return String(value);
}

// Keep the positional rows so identical column names cannot overwrite one another.
export function jsonResults({ columns, rows }: Grid) {
  return JSON.stringify(
    { columns, rows },
    (_, value) => {
      if (typeof value === "bigint") {
        return { $integer: String(value) };
      }
      if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
        return { $blob: hex(value) };
      }
      return value;
    },
    2,
  );
}

function field(value: SqlValue) {
  if (value === null) {
    return "";
  }
  let text = displayValue(value);
  // Formula evaluation also applies to pasted data and aliases supplied by the query.
  if (
    typeof value === "string"
    && /^(?:[\t\r\n]|\s*[=+@\-＝＋＠－])/u.test(text)
  ) {
    text = "'" + text;
  }
  if (text === "" || /[,;"\r\n\t]/.test(text)) {
    return '"' + text.replaceAll('"', '""') + '"';
  }
  return text;
}

export function delimitedResults(
  { columns, rows }: Grid,
  separator: "," | "\t",
) {
  return [columns, ...rows]
    .map((row) => row.map(field).join(separator))
    .join("\r\n");
}
