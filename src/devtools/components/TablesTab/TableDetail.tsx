import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  FiArrowDown,
  FiArrowUp,
  FiCheck,
  FiCopy,
  FiFilter,
  FiSearch,
  FiTerminal,
  FiX,
} from "react-icons/fi";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useGridWindow } from "../../hooks/useGridWindow";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import { getTableSchema, queryTableData } from "../../services/databaseService";
import { databaseId } from "../../utils/databaseNames";
import { PaginationBar } from "../TableTab/PaginationBar";
import { ResizeHandle } from "../Shared";
import { useExplorer } from "./ExplorerContext";
import { cellText, rowText, rowQuery, type Order } from "./explorer";
import { SchemaDDLView } from "./SchemaDDLView";
import { SchemaTableView } from "./SchemaTableView";

export const TableDetail = () => {
  const { selected } = useExplorer();
  if (!selected) {
    return null;
  }
  if (selected.type === "trigger" || selected.type === "index") {
    return (
      <div className="db-object-ddl">
        <h2>
          {selected.type === "index" ? "Index" : "Trigger"} on{" "}
          {selected.tableName}
        </h2>
        {selected.sql ? (
          <SchemaDDLView ddl={selected.sql} />
        ) : (
          <p>SQLite maintains this index automatically.</p>
        )}
      </div>
    );
  }
  return <DataGrid name={selected.name} ddl={selected.sql} />;
};

function DataGrid({ name, ddl }: { name: string; ddl: string | null }) {
  const { target } = useDatabases();
  const { revision, refresh } = useExplorer();
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(50);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [order, setOrder] = useState<Order>();
  const [panel, setPanel] = useState<"schema" | "ddl">();
  const [width, setWidth] = useState(338);
  const [notice, setNotice] = useState("");
  const schema = useInspectedWindowRequest(
    () => getTableSchema(target, name),
    [revision, name],
    null,
  );
  const columns = schema.data?.columns.map((c) => c.name) ?? [];
  const { sql, params } = rowQuery(name, columns, filter, order);
  const { data, isLoading, error, reload } = useInspectedWindowRequest(
    () => queryTableData(target, sql, limit, page * limit, params),
    [sql, filter, page, limit, revision],
    null,
    { enabled: !!schema.data },
  );
  const busy = isLoading || schema.isLoading;
  const fields = data?.columns.length ? data.columns : columns;
  const rows = data?.rows ?? [];
  const grid = useGridWindow(rows, fields, 28);
  const total = data?.total ?? 0;
  useEffect(() => {
    if (!busy && data && page > 0 && page * limit >= data.total) {
      setPage(Math.max(0, Math.ceil(data.total / limit) - 1));
    }
  }, [busy, page, limit, data]);
  useEffect(() => {
    if (!notice) {
      return undefined;
    }
    const timer = setTimeout(() => setNotice(""), 2100);
    return () => clearTimeout(timer);
  }, [notice]);
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(what + " copied");
    } catch {
      setNotice("Copy failed. Check clipboard access.");
    }
  };
  const apply = (value: string) => {
    setPage(0);
    setFilter(value);
  };
  const sort = (column: string) => {
    setPage(0);
    setOrder(
      order?.column !== column
        ? { column, direction: "asc" }
        : order.direction === "asc"
          ? { column, direction: "desc" }
          : undefined,
    );
  };

  return (
    <div className="db-data">
      <div className="db-data-actions">
        <form
          className="db-search"
          onSubmit={(e) => {
            e.preventDefault();
            apply(search);
          }}
        >
          <FiSearch />
          <input
            type="search"
            aria-label="Filter rows"
            placeholder="Filter rows"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (!e.target.value) {
                apply("");
              }
            }}
          />
          <button
            type="submit"
            className="db-icon"
            aria-label="Apply filter"
            title="Apply filter (Enter)"
          >
            <FiFilter />
          </button>
        </form>
        <button
          className="db-action"
          title="Open SELECT in Query"
          aria-label="Open SELECT in Query"
          onClick={() =>
            target
            && navigate(`/openedDB/${databaseId(target)}/query`, {
              state: {
                sql: rowQuery(name, [], "").sql + " LIMIT " + limit + ";",
              },
            })
          }
        >
          <FiTerminal />
          <span>Query</span>
        </button>
        <div className="db-switch">
          <button
            aria-pressed={panel === "schema"}
            onClick={() => setPanel(panel === "schema" ? undefined : "schema")}
          >
            Schema
          </button>
          <button
            aria-pressed={panel === "ddl"}
            onClick={() => setPanel(panel === "ddl" ? undefined : "ddl")}
          >
            DDL
          </button>
        </div>
      </div>
      <div className="db-data-body">
        <div className="db-data-left">
          <div className="db-scroll" aria-busy={busy} ref={grid.scroll}>
            {schema.error || error ? (
              <div role="alert" className="db-alert">
                {schema.error || error}
                <button onClick={schema.error ? schema.reload : reload}>
                  Retry
                </button>
              </div>
            ) : (
              <>
                <table
                  aria-label={"Rows of " + name}
                  className="db-grid"
                  {...grid.table}
                >
                  <thead>
                    <tr>
                      {fields.map((column, i) => {
                        const direction =
                          order?.column === column ? order.direction : null;
                        return (
                          <th
                            key={column}
                            style={{ width: grid.widths[i] }}
                            scope="col"
                            aria-sort={
                              direction === "asc"
                                ? "ascending"
                                : direction === "desc"
                                  ? "descending"
                                  : "none"
                            }
                          >
                            <button
                              title={"Sort by " + column}
                              onClick={() => sort(column)}
                            >
                              {column || '""'}{" "}
                              <small>
                                {
                                  schema.data?.columns.find(
                                    (c) => c.name === column,
                                  )?.type
                                }
                              </small>
                              {direction === "asc" ? (
                                <FiArrowUp />
                              ) : direction === "desc" ? (
                                <FiArrowDown />
                              ) : null}
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {grid.before}
                    {grid.indices.map((i) => (
                      <tr key={i} {...grid.row(i)}>
                        {fields.map((column, j) => {
                          const row = rows[i];
                          const value = row[column];
                          const text = cellText(value, true);
                          return (
                            <td key={column}>
                              {!j && (
                                <button
                                  type="button"
                                  className="db-copy-row"
                                  aria-label={
                                    "Copy row " + (page * limit + i + 1)
                                  }
                                  title="Copy row as JSON"
                                  onClick={() => copy(rowText(row), "Row")}
                                >
                                  <FiCopy />
                                </button>
                              )}
                              <button
                                type="button"
                                className="db-cell"
                                aria-label={
                                  "Copy "
                                  + column
                                  + " cell, row "
                                  + (page * limit + i + 1)
                                }
                                data-kind={
                                  value === null
                                    ? "null"
                                    : value === ""
                                      ? "empty"
                                      : typeof value === "object"
                                        ? "blob"
                                        : typeof value
                                }
                                title={text + " · Click to copy"}
                                onClick={() => copy(cellText(value), "Cell")}
                              >
                                {text}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                    {grid.after}
                  </tbody>
                </table>
                {!data?.rows.length && (
                  <p className="db-empty-grid">
                    {busy
                      ? "Loading rows…"
                      : filter
                        ? "No matching rows"
                        : "No rows"}
                  </p>
                )}
              </>
            )}
          </div>
          <PaginationBar
            page={page}
            total={total}
            limit={limit}
            loading={busy}
            onPageChange={setPage}
            onLimitChange={(n) => {
              setPage(0);
              setLimit(n);
            }}
            onRefresh={refresh}
          />
        </div>
        {panel && (
          <section
            className="db-schema"
            aria-label="Object details"
            style={{ width }}
          >
            <ResizeHandle
              position="left"
              currentWidth={width}
              minWidth={245}
              maxWidth={645}
              onDrag={(dx) => setWidth((w) => w + dx)}
            />
            <header>
              <strong>{panel === "schema" ? "Columns" : "Definition"}</strong>
              <button
                className="db-icon"
                title="Close details"
                aria-label="Close details"
                onClick={() => setPanel(undefined)}
              >
                <FiX />
              </button>
            </header>
            <div className="db-scroll">
              {panel === "schema" ? (
                <SchemaTableView columns={schema.data?.columns ?? []} />
              ) : (
                <SchemaDDLView ddl={ddl ?? schema.data?.ddl ?? ""} />
              )}
            </div>
          </section>
        )}
        {notice && (
          <output className="db-notice" role="status">
            {notice.endsWith("copied") && <FiCheck />}
            {notice}
          </output>
        )}
      </div>
    </div>
  );
}
