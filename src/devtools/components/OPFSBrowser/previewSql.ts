import { identifier, rowQuery } from "../TablesTab/explorer";

const literal = (value: string) => "'" + value.replaceAll("'", "''") + "'";

export const pageSize = 100;

export function schemaQuery(table: string) {
  return (
    'SELECT name AS "Column", type AS "Type", '
    + "CASE WHEN pk THEN 'Primary' ELSE '—' END AS \"Key\", "
    + "CASE WHEN \"notnull\" OR pk THEN 'Yes' ELSE 'No' END AS \"Required\", "
    + 'dflt_value AS "Default" FROM pragma_table_xinfo('
    + literal(table)
    + ") WHERE hidden<>1 ORDER BY cid"
  );
}

export function tableQuery(table: string) {
  return rowQuery(table, [], "").sql;
}

export function filterQuery(table: string, columns: string[], filter: string) {
  const projection = columns.map((name) => {
    const col = identifier(name);
    return `CASE WHEN typeof(${col})='blob' THEN 'BLOB · ' || length(${col}) || ' B' ELSE ${col} END AS ${col}`;
  });
  let sql = `SELECT ${projection.join(", ")} FROM main.${identifier(table)}`;
  if (filter && columns.length) {
    // Snapshot queries accept one statement without parameters. Quote both kinds of input.
    const term = literal(filter);
    sql +=
      " WHERE "
      + columns
        .map(
          (name) =>
            "CASE WHEN typeof("
            + identifier(name)
            + ")<>'blob' THEN instr(lower(CAST("
            + identifier(name)
            + " AS TEXT)), lower("
            + term
            + ")) > 0 END",
        )
        .join(" OR ");
  }
  return sql;
}
