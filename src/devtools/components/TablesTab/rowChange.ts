import type {
  ColumnInfo,
  SqlValue,
  TableSchema,
} from "../../services/databaseService";
import type { Change } from "../../services/tableMutation";
import { cellText, identifier } from "./explorer";

export const kinds = [
  "Default",
  "NULL",
  "Text",
  "Integer",
  "Real",
  "Blob",
] as const;
export type Field = { kind: (typeof kinds)[number]; text: string };
export type Row = Record<string, SqlValue>;
export type Operation = "Insert" | "Update" | "Delete";
export type Review = {
  operation: Operation;
  change: Change;
  bindings: { column: string; original: boolean }[];
};

export function fieldOf(value?: SqlValue): Field {
  if (value === undefined) {
    return { kind: "Default", text: "" };
  }
  if (value === null) {
    return { kind: "NULL", text: "" };
  }
  if (typeof value === "object") {
    return { kind: "Blob", text: cellText(value).slice(2, -1) };
  }
  const kind =
    typeof value === "string"
      ? "Text"
      : typeof value === "number" && !Number.isInteger(value)
        ? "Real"
        : "Integer";
  return { kind, text: String(value) };
}

function parse({ kind, text }: Field): SqlValue {
  switch (kind) {
    case "NULL":
      return null;
    case "Text":
      return text;
    case "Integer": {
      if (/^[+-]?\d+$/.test(text)) {
        const n = BigInt(text);
        if (BigInt.asIntN(64, n) === n) {
          return n;
        }
      }
      throw new Error("Enter a signed 64-bit integer.");
    }
    case "Real":
      if (
        !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)
        || !Number.isFinite(Number(text))
      ) {
        throw new Error("Enter a finite number.");
      }
      return Number(text);
    case "Blob":
      if (!/^(?:[a-f\d]{2})*$/i.test(text)) {
        throw new Error("Enter pairs of hexadecimal digits.");
      }
      return Uint8Array.from(text.match(/../g) ?? [], (pair) =>
        parseInt(pair, 16),
      );
    default:
      throw new Error("Default is only available for new rows.");
  }
}

export function editableRow(columns: ColumnInfo[], row: Row) {
  return (
    columns.some((c) => c.pk > 0)
    && columns.every((c) => {
      const value = row[c.name];
      return (
        c.hidden === 1
        || (Object.hasOwn(row, c.name)
          && value !== undefined
          && (!c.pk || value !== null)
          && (typeof value !== "number"
            || (Number.isFinite(value)
              && (!Number.isInteger(value) || Number.isSafeInteger(value)))))
      );
    })
  );
}

export function reviewChange(
  operation: Operation,
  table: string,
  schema: TableSchema,
  original: Row | undefined,
  fields: Map<string, Field>,
): Review {
  const { stamp, ddl, columns } = schema;
  if (!stamp?.canWrite || stamp.kind !== "table" || !ddl) {
    throw new Error("This object is read only.");
  }
  const params: SqlValue[] = [];
  const bindings: Review["bindings"] = [];
  const bind = (column: string, value: SqlValue, original: boolean) => {
    params.push(value);
    bindings.push({ column, original });
    const placeholder = "?" + params.length;
    return typeof value === "bigint"
      ? "CAST(" + placeholder + " AS INTEGER)"
      : placeholder;
  };
  const source = "main." + identifier(table);
  const insert = operation === "Insert";
  const names: string[] = [];
  const values: string[] = [];
  if (operation !== "Delete") {
    for (const col of columns) {
      const field = fields.get(col.name);
      if (!field || (insert && field.kind === "Default")) {
        continue;
      }
      if (col.hidden || (!insert && col.pk)) {
        throw new Error("This column is read only.");
      }
      if (!insert && original) {
        const before = fieldOf(original[col.name]);
        if (field.kind === before.kind && field.text === before.text) {
          continue;
        }
      }
      names.push(identifier(col.name));
      const placeholder = bind(col.name, parse(field), false);
      values.push(
        field.kind === "Real"
          ? "CAST(" + placeholder + " AS REAL)"
          : placeholder,
      );
    }
  }
  let sql: string;
  if (insert) {
    sql =
      "INSERT OR ABORT INTO "
      + source
      + (names.length
        ? " (" + names.join(", ") + ")\nVALUES (" + values.join(", ") + ")"
        : " DEFAULT VALUES");
  } else {
    if (!original || !editableRow(columns, original)) {
      throw new Error("A complete primary key and original row are required.");
    }
    if (operation === "Update" && !names.length) {
      throw new Error("Change at least one value before reviewing.");
    }
    sql =
      operation === "Delete"
        ? "DELETE FROM " + source
        : "UPDATE OR ABORT "
          + source
          + "\nSET "
          + names.map((name, i) => name + " = " + values[i]).join(", ");
    const keys = columns.filter((c) => c.pk).sort((a, b) => a.pk - b.pk);
    const rest = columns.filter((c) => !c.pk && c.hidden !== 1);
    sql +=
      "\nWHERE "
      + [...keys, ...rest]
        .map(
          ({ name }) =>
            identifier(name)
            + " COLLATE BINARY IS "
            + bind(name, original[name], true),
        )
        .join("\n  AND ");
  }
  return {
    operation,
    bindings,
    change: {
      table,
      ddl,
      file: stamp.file,
      schemaVersion: stamp.schemaVersion,
      sql,
      params,
    },
  };
}
