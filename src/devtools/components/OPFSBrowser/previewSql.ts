import { rowQuery } from "../TablesTab/explorer";

const literal = (value: string) => "'" + value.replaceAll("'", "''") + "'";
const identifier = (value: string) => '"' + value.replaceAll('"', '""') + '"';

export const pageSize = 100;

export function schemaQuery(table: string) {
  return (
    'SELECT name AS "Column", type AS "Type", '
    + "CASE WHEN pk THEN 'Primary' ELSE '—' END AS \"Key\", "
    + "CASE WHEN \"notnull\" OR pk THEN 'Yes' ELSE 'No' END AS \"Required\", "
    + 'dflt_value AS "Default" FROM pragma_table_info('
    + literal(table)
    + ") ORDER BY cid"
  );
}

export function tableQuery(table: string) {
  return rowQuery(table, [], "").sql;
}

export function filterQuery(table: string, columns: string[], filter: string) {
  let sql = tableQuery(table);
  if (filter && columns.length) {
    // Snapshot queries accept one statement without parameters. Quote both kinds of input.
    const term = literal(filter);
    sql +=
      " WHERE "
      + columns
        .map(
          (name) =>
            "instr(lower(CAST("
            + identifier(name)
            + " AS TEXT)), lower("
            + term
            + ")) > 0",
        )
        .join(" OR ");
  }
  return sql;
}
