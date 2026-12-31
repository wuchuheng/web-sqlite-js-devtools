import type { Database } from "@sqlite.org/sqlite-wasm";
import { identifier } from "../components/TablesTab/explorer";

// Called only on a private read-only snapshot. Create triggers after loading data.
export function dumpSql(db: Database) {
  db.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
  const catalog =
    db.selectObjects(`SELECT type, name, sql FROM main.sqlite_schema
    WHERE sql IS NOT NULL AND (name NOT GLOB 'sqlite_*' OR name='sqlite_sequence')
    ORDER BY rowid`);
  const tables = new Map(
    db.selectObjects("PRAGMA main.table_list").map((t) => [String(t.name), t]),
  );
  const definitions = catalog.filter(
    (t) =>
      t.type === "table"
      && t.name !== "sqlite_sequence"
      && tables.get(String(t.name))?.type !== "shadow",
  );
  for (const item of definitions) {
    if (tables.get(String(item.name))?.type === "virtual") {
      const sql = String(item.sql);
      if (
        !/\bUSING\s+(fts[345]|rtree(_i32)?)\s*\(/i.test(sql)
        || /\bcontent\s*=/i.test(sql)
      ) {
        throw new Error(
          "This virtual table needs a physical backup. Choose SQLite3 to preserve "
            + item.name
            + ".",
        );
      }
    }
  }
  const parts: BlobPart[] = ["BEGIN;\nPRAGMA defer_foreign_keys=ON;\n"];
  for (const pragma of ["user_version", "application_id"]) {
    parts.push(
      "PRAGMA "
        + pragma
        + "="
        + db.selectValue("PRAGMA main." + pragma)
        + ";\n",
    );
  }
  for (const table of definitions) {
    parts.push(String(table.sql) + ";\n");
  }
  for (const index of catalog.filter((t) => t.type === "index")) {
    parts.push(String(index.sql) + ";\n");
  }
  function rows(name: string, ddl = "") {
    const table = identifier(name);
    const columns = db.selectObjects("PRAGMA main.table_xinfo(" + table + ")");
    const fields = columns
      .filter((c) => c.hidden === 0)
      .map((c) => String(c.name));
    if (
      !tables.get(name)?.wr
      && !(
        tables.get(name)?.type === "virtual"
        && /\bUSING\s+rtree(_i32)?\s*\(/i.test(ddl)
      )
      && name !== "sqlite_sequence"
    ) {
      const alias = ["rowid", "_rowid_", "oid"].find(
        (a) => !columns.some((c) => String(c.name).toLowerCase() === a),
      );
      if (alias) {
        fields.unshift(alias);
      }
    }
    const names = fields.map(identifier);
    const insert =
      "INSERT INTO main." + table + " (" + names.join(",") + ") VALUES (";
    const values = names.map(
      (column) =>
        `CASE WHEN typeof(${column})='text' AND instr(${column},char(0))>0 THEN 'CAST(X''' || hex(${column}) || ''' AS TEXT)' ELSE quote(${column}) END`,
    );
    let chunk = "";
    db.exec({
      sql: "SELECT " + values.join(",") + " FROM main." + table,
      rowMode: "array",
      callback(row) {
        chunk += insert + row.join(",") + ");\n";
        if (chunk.length >= 256 * 1024) {
          parts.push(new Blob([chunk]));
          chunk = "";
        }
      },
    });
    if (chunk) {
      parts.push(new Blob([chunk]));
    }
  }
  for (const table of definitions) {
    rows(String(table.name), String(table.sql));
  }
  if (
    catalog.some((t) => t.name === "sqlite_sequence")
    && definitions.some((t) => /\bAUTOINCREMENT\b/i.test(String(t.sql)))
  ) {
    const names = definitions.map(
      (t) => "'" + String(t.name).replaceAll("'", "''") + "'",
    );
    parts.push(
      "DELETE FROM main.sqlite_sequence WHERE name IN ("
        + names.join(",")
        + ");\n",
    );
    rows("sqlite_sequence");
  }
  for (const object of catalog) {
    if (object.type === "trigger" || object.type === "view") {
      parts.push(String(object.sql) + ";\n");
    }
  }
  parts.push("COMMIT;\n");
  return new Blob(parts, { type: "application/sql;charset=utf-8" });
}
