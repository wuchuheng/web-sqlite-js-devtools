import type { FileSnapshot } from "../../services/fileSnapshot";
import type { SchemaObject } from "../../services/databaseService";

type Catalog = Map<string, SchemaObject>;

export async function readCatalog(snapshot: Pick<FileSnapshot, "query">) {
  const objects: Catalog = new Map();
  let offset = 0;
  while (true) {
    const page = await snapshot.query(
      "SELECT type,name,tbl_name,sql FROM main.sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY type,name LIMIT -1 OFFSET "
        + offset,
    );
    for (const [type, name, tableName, sql] of page.rows) {
      if (
        (type !== "view"
          && type !== "table"
          && type !== "index"
          && type !== "trigger")
        || typeof name !== "string"
        || typeof tableName !== "string"
        || typeof sql !== "string"
      ) {
        throw new Error("Invalid schema entry.");
      }
      objects.set(type + ":" + name, { type, name, tableName, sql });
    }
    if (!page.truncated) {
      return objects;
    }
    if (!page.rows.length) {
      throw new Error("A schema entry exceeds the preview limit.");
    }
    offset += page.rows.length;
  }
}

export function compareSchema(from: Catalog, to: Catalog) {
  const changes = [];
  for (const key of new Set([...from.keys(), ...to.keys()])) {
    const before = from.get(key);
    const after = to.get(key);
    if (before?.sql === after?.sql) {
      continue;
    }
    const status = !before ? "Added" : !after ? "Removed" : "Changed";
    changes.push({
      key,
      status,
      object: (after ?? before)!,
      before: before?.sql,
      after: after?.sql,
    });
  }
  return changes;
}
