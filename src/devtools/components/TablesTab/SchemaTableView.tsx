import type { ColumnInfo } from "../../services/databaseService";

export const SchemaTableView = ({ columns }: { columns: ColumnInfo[] }) => (
  <table className="db-grid db-columns">
    <thead>
      <tr>
        <th>Column</th>
        <th>Type</th>
        <th>Constraints</th>
      </tr>
    </thead>
    <tbody>
      {columns.map((col) => (
        <tr key={col.cid}>
          <td>{col.name || '""'}</td>
          <td>{col.type || "—"}</td>
          <td>
            {[
              col.pk ? "PK #" + col.pk : null,
              col.hidden === 2
                ? "VIRTUAL"
                : col.hidden === 3
                  ? "STORED"
                  : col.hidden === 1
                    ? "HIDDEN"
                    : null,
              col.notnull ? "NOT NULL" : null,
              col.dflt_value != null
                ? "DEFAULT " + String(col.dflt_value)
                : null,
            ]
              .filter(Boolean)
              .join(" · ") || "—"}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);
