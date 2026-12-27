import { useEffect, useMemo, useState, useLayoutEffect } from "react";
import { useGridWindow } from "../../hooks/useGridWindow";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import type { SqlValue } from "../../../types/DB";
import type { Result } from "./useQueryRun";
import type { RowBatches } from "./batches";
import { ResultActions } from "./ResultActions";
import { displayValue } from "./values";

function useStreamRows(
  batches: RowBatches | undefined,
  start: number,
  end: number,
) {
  const [window, setWindow] = useState<{ start: number; rows: SqlValue[][] }>({
    start: 0,
    rows: [],
  });
  const [error, setError] = useState("");
  useEffect(() => {
    if (!batches || start === end) {
      return undefined;
    }
    const controller = new AbortController();
    const { signal } = controller;
    void batches.range(start, end, signal).then(
      (rows) => {
        if (!signal.aborted) {
          setWindow({ start, rows });
          setError("");
        }
      },
      (failure) => {
        if (!signal.aborted) {
          setError(String(failure));
        }
      },
    );
    return () => controller.abort();
  }, [batches, start, end]);
  return { ...window, error };
}

const pageSize = 100;
type ResultProps = {
  result: Result;
  copy: (text: string, notice?: string) => void;
  canStream: boolean;
};
export function QueryResults({ result, copy, canStream }: ResultProps) {
  const [page, setPage] = useState(0);
  const {
    columns,
    rows,
    duration,
    changes,
    lastInsertRowid,
    truncated,
    batches,
    done,
    mode,
  } = result;
  const count = batches?.length ?? rows.length;
  const start = page * pageSize;
  const end = Math.min(start + pageSize, rows.length);
  const pageRows = useMemo(() => rows.slice(start, end), [rows, start, end]);
  const grid = useGridWindow(
    batches ? count : pageRows,
    columns,
    28,
    undefined,
    true,
  );
  useLayoutEffect(() => {
    if (grid.scroll.current && !batches) {
      grid.scroll.current.scrollLeft = 0;
    }
  }, [grid.scroll, batches, page]);
  const window = useStreamRows(
    batches,
    grid.indices[0] ?? 0,
    (grid.indices.at(-1) ?? -1) + 1,
  );
  return (
    <section
      className="sql-results"
      aria-label="Query results"
      aria-busy={!done}
      data-mode={mode}
    >
      <div className="sql-tools">
        <strong>
          {mode === "explain" ? "Query plan" : batches ? "Snapshot" : "Results"}
        </strong>
        <span role="status">
          {columns.length || count
            ? count + (count === 1 ? " row" : " rows")
            : "Completed"}
          {!done && " · Streaming…"}
          {truncated && " · Truncated"}
          {" · "}
          {duration.toFixed(2)} ms
          {changes !== undefined && " · " + String(changes) + " changed"}
          {lastInsertRowid !== undefined
            && " · Last row ID " + String(lastInsertRowid)}
        </span>
        {columns.length > 0 && (
          <ResultActions copy={copy} scroll={grid.scroll} result={result} />
        )}
      </div>
      {window.error && (
        <p className="sql-note" role="alert">
          {window.error}
        </p>
      )}
      {truncated && (
        <p className="sql-note">
          Only the returned rows are shown and exported.{" "}
          {canStream
            ? "For the full result of a read-only query, choose Stream rows to start a new snapshot."
            : "Narrow the query or upgrade the inspected app for streaming."}
        </p>
      )}
      {columns.length ? (
        <div
          className="sql-grid"
          data-stream={!!batches}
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
                {grid.headerBefore}
                {grid.columnIndices.map((i) => (
                  <th
                    scope="col"
                    key={i}
                    title={columns[i]}
                    {...grid.column(i)}
                    style={{ width: grid.widths[i] }}
                  >
                    {columns[i]}
                  </th>
                ))}
                {grid.headerAfter}
              </tr>
            </thead>
            <tbody>
              {grid.before}
              {grid.indices.map((i) => {
                const row = batches
                  ? window.rows[i - window.start]
                  : pageRows[i];
                return (
                  <tr key={i} {...grid.row(i)}>
                    <th scope="row">{start + i + 1}</th>
                    {grid.cellBefore}
                    {grid.columnIndices.map((j) => {
                      const value = row?.[j];
                      const text =
                        value === undefined ? "" : displayValue(value);
                      return (
                        <td
                          key={j}
                          {...grid.column(j)}
                          data-kind={value === null ? "null" : typeof value}
                          title={text}
                        >
                          {text}
                        </td>
                      );
                    })}
                    {grid.cellAfter}
                  </tr>
                );
              })}
              {grid.after}
            </tbody>
          </table>
          {!count && done && <p className="sql-note">No matching rows.</p>}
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
