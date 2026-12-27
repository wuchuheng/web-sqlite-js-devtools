import { useMemo, useState } from "react";
import { useGridWindow } from "../../hooks/useGridWindow";
import {
  FiChevronLeft,
  FiChevronRight,
  FiCopy,
  FiDownload,
} from "react-icons/fi";
import type { ConsoleResult } from "../../services/databaseService";
import { delimitedResults, displayValue, jsonResults } from "./values";

function download(result: ConsoleResult, format: "csv" | "json") {
  const data =
    format === "csv" ? delimitedResults(result, ",") : jsonResults(result);
  const type = format === "csv" ? "text/csv;charset=utf-8" : "application/json";
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = "query-results." + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const pageSize = 100;
type ResultProps = { result: ConsoleResult; copy: (text: string) => void };
export function QueryResults({ result, copy }: ResultProps) {
  const [page, setPage] = useState(0);
  const { columns, rows, duration, changes, lastInsertRowid, truncated } =
    result;
  const start = page * pageSize;
  const end = Math.min(start + pageSize, rows.length);
  const pageRows = useMemo(() => rows.slice(start, end), [rows, start, end]);
  const grid = useGridWindow(pageRows, columns, 28);
  return (
    <section className="sql-results" aria-label="Query results">
      <div className="sql-tools">
        <strong>Results</strong>
        <span role="status">
          {columns.length || rows.length
            ? rows.length + (rows.length === 1 ? " row" : " rows")
            : "Completed"}
          {truncated && " · Truncated"}
          {" · "}
          {duration.toFixed(2)} ms
          {changes !== undefined && " · " + String(changes) + " changed"}
          {lastInsertRowid !== undefined
            && " · Last row ID " + String(lastInsertRowid)}
        </span>
        {columns.length > 0 && (
          <div className="sql-actions">
            <button
              className="sql-btn"
              type="button"
              title="Copy results as tab-separated text"
              onClick={() => copy(delimitedResults(result, "\t"))}
            >
              <FiCopy />
              Copy
            </button>
            <button
              className="sql-btn"
              type="button"
              title="Download results as CSV"
              onClick={() => download(result, "csv")}
            >
              <FiDownload />
              CSV
            </button>
            <button
              className="sql-btn"
              type="button"
              title="Download columns and rows as JSON"
              onClick={() => download(result, "json")}
            >
              <FiDownload />
              JSON
            </button>
          </div>
        )}
      </div>
      {truncated && (
        <p className="sql-note">
          Only the returned rows are shown and exported. Narrow your query for a
          complete result.
        </p>
      )}
      {columns.length ? (
        <div
          className="sql-grid"
          ref={grid.scroll}
          tabIndex={0}
          role="region"
          aria-label="Result rows"
        >
          <table {...grid.table}>
            <thead>
              <tr>
                <th
                  scope="col"
                  aria-label="Row number"
                  style={grid.widths.length ? { width: 68 } : undefined}
                >
                  #
                </th>
                {columns.map((col, i) => (
                  <th
                    scope="col"
                    key={i}
                    title={col}
                    style={{ width: grid.widths[i] }}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.before}
              {grid.indices.map((i) => (
                <tr key={i} {...grid.row(i)}>
                  <th scope="row">{start + i + 1}</th>
                  {pageRows[i].map((value, j) => {
                    const text = displayValue(value);
                    return (
                      <td
                        key={j}
                        data-kind={value === null ? "null" : typeof value}
                        title={text}
                      >
                        {text}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {grid.after}
            </tbody>
          </table>
          {!rows.length && <p className="sql-note">No matching rows.</p>}
        </div>
      ) : (
        <p className="sql-note">The statement returned no rows.</p>
      )}
      {rows.length > pageSize && (
        <div className="sql-pages">
          <button
            type="button"
            className="sql-btn"
            aria-label="Previous page"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <FiChevronLeft />
          </button>
          {start + 1}–{end} of {rows.length}
          <button
            type="button"
            className="sql-btn"
            aria-label="Next page"
            disabled={end === rows.length}
            onClick={() => setPage(page + 1)}
          >
            <FiChevronRight />
          </button>
        </div>
      )}
    </section>
  );
}
