import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import {
  queryTableData,
  type ColumnInfo,
  type SqlValue,
} from "../../services/databaseService";
import { useExplorer } from "./ExplorerContext";
import { SchemaTableView } from "./SchemaTableView";

const indexes = `SELECT i.name, i.origin, i."unique" AS isUnique, i.partial,
    c.name AS field, c.cid, c.desc AS reversed, c.coll
  FROM pragma_index_list(?, 'main') AS i
  JOIN pragma_index_xinfo(i.name, 'main') AS c ON c.key=1
  ORDER BY i.seq, c.seqno`;
const relations = `SELECT id,"table" AS parent,"from" AS child,"to" AS reference,on_update,on_delete
  FROM pragma_foreign_key_list(?, 'main') ORDER BY id,seq`;

type Item = Record<string, SqlValue>;

function group(items: Item[], key: string) {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const value = String(item[key]);
    if (!groups.has(value)) {
      groups.set(value, []);
    }
    groups.get(value)!.push(item);
  }
  return Array.from(groups);
}

export function SchemaDetails({
  name,
  columns,
  onDDL,
}: {
  name: string;
  columns: ColumnInfo[];
  onDDL: () => void;
}) {
  const { target } = useDatabases();
  const { objects, revision, open } = useExplorer();
  const request = useInspectedWindowRequest(
    async () => {
      const read = async (sql: string) => {
        const result: Item[] = [];
        while (true) {
          const page = await queryTableData(target, sql, 500, result.length, [
            name,
          ]);
          if (!page.data || !page.success) {
            throw new Error(page.error || "Metadata unavailable");
          }
          result.push(...page.data.rows);
          if (!page.data.rows.length || result.length >= page.data.total) {
            return result;
          }
        }
      };
      const [keys, links] = await Promise.all([read(indexes), read(relations)]);
      return {
        success: true,
        data: { keys: group(keys, "name"), links: group(links, "id") },
      };
    },
    [name, target?.instanceId, revision],
    null,
  );
  const triggers = objects.filter(
    (o) => o.type === "trigger" && o.tableName === name,
  );
  const link = (type: string, name: string) => {
    const object = objects.find((o) => o.type === type && o.name === name);
    return object ? (
      <button className="db-object-link" onClick={() => open(object)}>
        {name || '""'}
      </button>
    ) : (
      name
    );
  };
  return (
    <>
      <SchemaTableView columns={columns} />
      <div className="db-schema-info">
        <button className="db-action" onClick={onDDL}>
          View DDL and CHECK constraints
        </button>
        {request.error && <p role="alert">{request.error}</p>}
        {request.isLoading && <p role="status">Reading relationships…</p>}
        {request.data && (
          <>
            <h3>Indexes and unique constraints ({request.data.keys.length})</h3>
            {request.data.keys.map(([index, parts]) => {
              const first = parts[0];
              return (
                <section key={index}>
                  {link("index", index)} ·{" "}
                  {first.origin === "pk"
                    ? "Primary key"
                    : first.isUnique
                      ? "Unique"
                      : "Index"}
                  {first.partial ? " · Partial" : ""}
                  <code>
                    {parts
                      .map(
                        (c) =>
                          (c.cid === -2 ? "Expression" : String(c.field))
                          + (c.reversed ? " DESC" : " ASC")
                          + (c.coll ? " · " + c.coll : ""),
                      )
                      .join(", ")}
                  </code>
                </section>
              );
            })}
            <h3>Foreign keys ({request.data.links.length})</h3>
            {request.data.links.map(([id, parts]) => {
              const first = parts[0];
              return (
                <section key={id}>
                  {parts.map((c) => c.child).join(", ")} →{" "}
                  {link("table", String(first.parent))}
                  {" ("
                    + parts.map((c) => c.reference ?? "Primary key").join(", ")
                    + ")"}
                  <code>
                    ON UPDATE {String(first.on_update)} · ON DELETE{" "}
                    {String(first.on_delete)}
                  </code>
                </section>
              );
            })}
          </>
        )}
        <h3>Triggers ({triggers.length})</h3>
        {triggers.map((t) => (
          <section key={t.name}>{link("trigger", t.name)}</section>
        ))}
      </div>
    </>
  );
}
