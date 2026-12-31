import type { DatabaseTarget } from "@/shared/messages";
import type { DBInterface, SqlValue } from "@/types/DB";
import { inspectedWindowBridge } from "../bridge/inspectedWindow";
import { currentSelection, selectedRevision } from "./inspectionSession";

export type Change = {
  table: string;
  file: string;
  ddl: string;
  schemaVersion: number;
  sql: string;
  params: SqlValue[];
};

type DropTable = Omit<Change, "params" | "sql"> & { drop: true };

function encode(value: SqlValue) {
  if (typeof value === "bigint") {
    // Earlier debug loggers cannot JSON-encode bigint. The reviewed SQL
    // converts this decimal binding to INTEGER inside SQLite.
    return String(value);
  }
  if (value instanceof ArrayBuffer) {
    value = new Uint8Array(value);
  }
  if (value instanceof Uint8Array) {
    return { bytes: Array.from(value) };
  }
  return value;
}

// This function runs in the inspected document. One failed guard throws inside
// the transaction, including a trigger that ignores the requested operation.
export async function mutate(
  target: DatabaseTarget,
  change:
    | DropTable
    | (Omit<Change, "params"> & { params: ReturnType<typeof encode>[] }),
) {
  const registry = window as unknown as Record<
    symbol,
    (name: string, id: string) => DBInterface | undefined
  >;
  const resolve = () =>
    registry[Symbol.for("web-sqlite-devtools.resolve")]?.(
      target.name,
      target.instanceId,
    );
  const db = resolve();
  const stale = "The database changed. Refresh and review the change again.";
  if (!db?.transaction) {
    return stale;
  }
  try {
    await db.transaction(async (tx) => {
      if (resolve() !== db) {
        throw new Error(stale);
      }
      const auto = { role: "devTool" };
      const [schema] = await tx.query<{ schema_version: number }>(
        "PRAGMA main.schema_version",
        undefined,
        auto,
      );
      const databases = await tx.query<{ name: string; file: string }>(
        "PRAGMA database_list",
        undefined,
        auto,
      );
      const [object] = await tx.query<{ sql: string; kind: string }>(
        "SELECT sql, p.type AS kind FROM main.sqlite_schema AS s JOIN pragma_table_list(?) AS p ON p.name = s.name AND p.schema='main' WHERE s.type='table' AND s.name=?",
        [change.table, change.table],
        auto,
      );
      if (
        resolve() !== db
        || databases.find((item) => item.name === "main")?.file !== change.file
        || schema?.schema_version !== change.schemaVersion
        || object?.kind !== "table"
        || object.sql !== change.ddl
      ) {
        throw new Error(stale);
      }
      if ("drop" in change) {
        // DROP TABLE may cascade into unrelated rows, even without a DELETE statement.
        const [child] = await tx.query<{ name: string }>(
          `SELECT s.name FROM main.sqlite_schema s, pragma_foreign_key_list(s.name,'main') f
            WHERE s.type='table' AND s.name<>? AND f."table"=? COLLATE NOCASE LIMIT 1`,
          [change.table, change.table],
          auto,
        );
        if (child) {
          throw new Error(
            "Cannot delete this table. It is referenced by " + child.name + ".",
          );
        }
        if (resolve() !== db) {
          throw new Error(stale);
        }
        await tx.exec(
          'DROP TABLE main."' + change.table.replaceAll('"', '""') + '"',
        );
        if (resolve() !== db) {
          throw new Error(stale);
        }
        return;
      }
      const params = change.params.map((value) =>
        value && typeof value === "object"
          ? Uint8Array.from(value.bytes)
          : value,
      );
      const result = await tx.exec(change.sql, params);
      const changed =
        result?.changes
        ?? (
          await tx.query<{ n: number }>(
            "SELECT changes() AS n",
            undefined,
            auto,
          )
        )[0]?.n;
      if (Number(changed) !== 1) {
        throw new Error(
          "Expected exactly one matching row. Refresh and review the original values.",
        );
      }
      if (resolve() !== db) {
        throw new Error(stale);
      }
    });
    return "";
  } catch (error) {
    return String(error);
  }
}

export async function applyTableChange(
  selection: DatabaseTarget,
  revision: number,
  change: Change | DropTable,
) {
  if (
    currentSelection(selection) !== selection
    || selectedRevision(selection, change.table) !== revision
  ) {
    throw new Error(
      "The selection changed. Refresh and review the change again.",
    );
  }
  let failure;
  try {
    failure = await inspectedWindowBridge.execute({
      options: { database: selection },
      func: mutate,
      args: [
        selection,
        "drop" in change
          ? change
          : { ...change, params: change.params.map(encode) },
      ],
    });
  } catch {
    throw new Error(
      "Could not verify the outcome. Refresh and check the data before making another change.",
    );
  }
  if (currentSelection(selection) !== selection) {
    throw new Error(
      "The selection changed. Check the original database before retrying.",
    );
  }
  if (failure) {
    throw new Error(failure);
  }
}
