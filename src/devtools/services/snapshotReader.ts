import init, { type SqlValue } from "@sqlite.org/sqlite-wasm";
import { openBlob } from "./blobVfs";

export async function createReader(bytes: Uint8Array | Blob) {
  const sqlite = await init();
  const { capi, oo1, wasm } = sqlite;
  const db =
    bytes instanceof Blob
      ? openBlob(sqlite, bytes)
      : new oo1.DB(":memory:", "c");
  let deadline = performance.now() + 5000;
  try {
    // An untouched SQLite file can be zero bytes until the first write.
    if (bytes instanceof Uint8Array && bytes.length) {
      db.checkRc(
        capi.sqlite3_deserialize(
          db,
          "main",
          wasm.allocFromTypedArray(bytes),
          bytes.length,
          bytes.length,
          capi.SQLITE_DESERIALIZE_FREEONCLOSE
            | capi.SQLITE_DESERIALIZE_READONLY,
        ),
      );
    }
    db.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
    const allowed = new Set<number>([
      capi.SQLITE_SELECT,
      capi.SQLITE_READ,
      capi.SQLITE_FUNCTION,
      capi.SQLITE_RECURSIVE,
    ]);
    // SQLite checks each statement, including CTEs and statements after the first.
    db.checkRc(
      capi.sqlite3_set_authorizer(
        db,
        (_, op, name) =>
          allowed.has(op)
          || (op === capi.SQLITE_PRAGMA
            && (name === "table_info" || name === "table_xinfo"))
            ? capi.SQLITE_OK
            : capi.SQLITE_DENY,
        0,
      ),
    );
    capi.sqlite3_progress_handler(
      db,
      5000,
      () => Number(performance.now() > deadline),
      0,
    );
    capi.sqlite3_limit(db, capi.SQLITE_LIMIT_LENGTH, 8 * 1024 * 1024);
    const tables = db
      .selectObjects(
        "SELECT name, sql FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' ORDER BY name COLLATE NOCASE",
      )
      .map((row) => {
        const name = String(row.name);
        const count = Number(
          db.selectValue(
            'SELECT count(*) FROM main."' + name.replaceAll('"', '""') + '"',
          ),
        );
        return { name, count, sql: String(row.sql ?? "") };
      });
    return {
      tables,
      close: () => db.close(),
      query(sql: string) {
        deadline = performance.now() + 3000;
        const columns: string[] = [];
        const rows: SqlValue[][] = [];
        let truncated = false;
        let size = 0;
        db.exec({
          sql,
          columnNames: columns,
          rowMode: "array",
          callback(row) {
            for (const cell of row) {
              size +=
                typeof cell === "string"
                  ? cell.length * 2
                  : cell instanceof Uint8Array
                    ? cell.length
                    : 8;
            }
            if (rows.length >= 1000 || size > 8 * 1024 * 1024) {
              truncated = true;
              return false;
            }
            rows.push(row);
            return undefined;
          },
        });
        return { columns, rows, truncated };
      },
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
