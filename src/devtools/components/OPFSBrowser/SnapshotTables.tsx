import { useEffect, useState, type ReactNode } from "react";
import { useGridWindow } from "../../hooks/useGridWindow";
import {
  FiChevronLeft,
  FiChevronRight,
  FiGrid,
  FiSearch,
  FiTerminal,
} from "react-icons/fi";
import type { FileSnapshot } from "../../services/fileSnapshot";
import { SqlText } from "../../utils/sqlHighlighter";
import { cellText, pageSummary } from "../TablesTab/explorer";
import { filterQuery, pageSize, schemaQuery } from "./previewSql";

type Result = Awaited<ReturnType<FileSnapshot["query"]>>;

export function SnapshotGrid({
  result,
  types,
  offset = 0,
}: {
  result: Result;
  types?: string[];
  offset?: number;
}) {
  const grid = useGridWindow(result.rows, result.columns, 38, types, true);
  return (
    <div className="snapshot-scroll" ref={grid.scroll}>
      <table className="snapshot-grid" {...grid.table}>
        <thead>
          <tr>
            <th aria-hidden="true">#</th>
            {grid.headerBefore}
            {grid.columnIndices.map((i) => (
              <th
                key={i}
                {...grid.column(i)}
                title={result.columns[i]}
                style={{ width: grid.widths[i] }}
              >
                {result.columns[i]}
                {types?.[i] && <small>{types[i].toLowerCase()}</small>}
              </th>
            ))}
            {grid.headerAfter}
          </tr>
        </thead>
        <tbody>
          {grid.before}
          {grid.indices.map((i) => (
            <tr key={i} {...grid.row(i)}>
              <td aria-hidden="true">{offset + i + 1}</td>
              {grid.cellBefore}
              {grid.columnIndices.map((j) => {
                const value = result.rows[i][j];
                const text = cellText(value, true);
                return (
                  <td
                    title={text}
                    key={j}
                    {...grid.column(j)}
                    data-kind={value === null ? "null" : typeof value}
                  >
                    {text}
                  </td>
                );
              })}
              {grid.cellAfter}
            </tr>
          ))}
          {grid.after}
        </tbody>
      </table>
      {result.truncated && (
        <p className="snapshot-status" role="status">
          Result truncated. Select fewer columns or rows to see more data.
        </p>
      )}
      {!result.rows.length && !result.truncated && (
        <p className="snapshot-status">No matching rows.</p>
      )}
    </div>
  );
}

function useRows(database: FileSnapshot, sql: string, delay = 0) {
  const [state, setState] = useState<{
    sql: string;
    data?: Result;
    error?: string;
  }>();
  useEffect(() => {
    if (!sql) {
      return undefined;
    }
    let disposed = false;
    const timer = setTimeout(async () => {
      try {
        const data = await database.query(sql);
        if (!disposed) {
          setState({ sql, data });
        }
      } catch (failure) {
        if (!disposed) {
          setState({ sql, error: String(failure) });
        }
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      disposed = true;
    };
  }, [database, sql, delay]);
  return state?.sql === sql ? state : undefined;
}

type TableProps = {
  picker: ReactNode;
  table: FileSnapshot["tables"][number];
  database: FileSnapshot;
  onQuery: () => void;
  busy: boolean;
};

const views = ["Data", "Schema", "DDL"] as const;

export function SnapshotTables({
  picker,
  table,
  database,
  onQuery,
  busy,
}: TableProps) {
  const [view, setView] = useState<(typeof views)[number]>("Data");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const schema = useRows(database, schemaQuery(table.name));
  const columns = schema?.data?.rows.map((row) => String(row[0])) ?? [];
  const types = schema?.data?.rows.map((row) => String(row[1] ?? "")) ?? [];
  const sql = filterQuery(table.name, columns, filter);
  const searching = view === "Data" && !!filter;
  const total = useRows(
    database,
    searching && columns.length ? "SELECT count(*) FROM (" + sql + ")" : "",
    150,
  );
  const count = filter ? Number(total?.data?.rows[0]?.[0] ?? 0) : table.count;
  const offset = page * pageSize;
  const rows = useRows(
    database,
    view === "Data" && columns.length
      ? sql + " LIMIT " + pageSize + " OFFSET " + offset
      : "",
    searching ? 150 : 0,
  );
  const data = view === "Schema" ? schema : rows;
  const error = data?.error || total?.error || schema?.error;

  return (
    <div className="snapshot-pane">
      <div className="snapshot-bar">
        {picker}
        <strong className="snapshot-table-name" title={table.name}>
          <FiGrid />
          {table.name || '""'}
        </strong>
        {view === "Data" && (
          <label className="snapshot-search">
            <FiSearch />
            <input
              type="search"
              value={filter}
              placeholder="Filter"
              aria-label="Filter rows"
              onChange={(event) => {
                setFilter(event.target.value);
                setPage(0);
              }}
            />
          </label>
        )}
        <div className="snapshot-switch">
          {views.map((name) => (
            <button
              key={name}
              aria-current={name === view}
              onClick={() => setView(name)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      {view === "DDL" ? (
        <pre className="snapshot-scroll snapshot-ddl">
          {table.sql ? (
            <SqlText sql={table.sql} />
          ) : (
            "No table definition available."
          )}
        </pre>
      ) : error ? (
        <p role="alert" className="snapshot-status">
          {error}
        </p>
      ) : data?.data ? (
        <SnapshotGrid
          result={data.data}
          types={view === "Data" ? types : []}
          offset={view === "Data" ? offset : 0}
        />
      ) : (
        <p className="snapshot-status" role="status">
          Loading…
        </p>
      )}
      <footer className="snapshot-bar">
        {view === "Data" ? (
          <>
            <small>
              {data?.data
                && (!filter || total?.data)
                && (count > pageSize
                  ? pageSummary(count, page, pageSize) + " rows"
                  : data.data.rows.length + " of " + count + " rows")}
            </small>
            {count > pageSize && (
              <>
                <button
                  title="Previous page"
                  aria-label="Previous page"
                  disabled={!page}
                  onClick={() => setPage(page - 1)}
                >
                  <FiChevronLeft />
                </button>
                <button
                  title="Next page"
                  aria-label="Next page"
                  disabled={offset + pageSize >= count}
                  onClick={() => setPage(page + 1)}
                >
                  <FiChevronRight />
                </button>
              </>
            )}
          </>
        ) : (
          <small>{columns.length} columns</small>
        )}
        <button disabled={busy} onClick={onQuery}>
          <FiTerminal />
          Query table
        </button>
      </footer>
    </div>
  );
}
