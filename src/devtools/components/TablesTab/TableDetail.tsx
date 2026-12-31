import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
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
import { currentSelection } from "../../services/inspectionSession";
import { useRowEditor } from "./RowEditor";
import {
  cellText,
  decodePreview,
  rowText,
  rowQuery,
  operators,
  type ColumnFilter,
  type Order,
} from "./explorer";
import { SchemaDDLView } from "./SchemaDDLView";
import { SchemaDetails } from "./SchemaDetails";
import "./tables.css";

export const TableDetail = () => {
  const { selected, objects, open } = useExplorer();
  if (!selected) {
    return null;
  }
  if (selected.type === "trigger" || selected.type === "index") {
    const owner = objects.find(
      (o) =>
        (o.type === "table" || o.type === "view")
        && o.name === selected.tableName,
    );
    return (
      <div className="db-object-ddl">
        <h2>
          {selected.type === "index" ? "Index" : "Trigger"} on{" "}
          {owner ? (
            <button className="db-action" onClick={() => open(owner)}>
              {owner.name || '""'}
            </button>
          ) : (
            selected.tableName
          )}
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
  const {
    revision,
    rowRevision,
    refresh,
    refreshRows,
    setEditing,
    enabled,
    toggleAutoRefresh,
    dirty,
  } = useExplorer();
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(50);
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<ColumnFilter>();
  const [filter, setFilter] = useState<{ text: string; field?: ColumnFilter }>({
    text: "",
  });
  const [order, setOrder] = useState<Order>();
  const [panel, setPanel] = useState<"schema" | "ddl">();
  const location = useLocation();
  useLayoutEffect(() => {
    if (location.state?.showSchema) {
      setPanel("schema");
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location, navigate]);
  const [width, setWidth] = useState(338);
  const [notice, setNotice] = useState("");
  const key = JSON.stringify([
    target?.documentId,
    target?.instanceId,
    revision,
    name,
  ]);
  const schema = useInspectedWindowRequest(
    async () => {
      const response = await getTableSchema(target, name);
      return { ...response, data: response.data && { ...response.data, key } };
    },
    [key],
    null,
  );
  const cols = schema.data?.columns.filter((c) => c.hidden !== 1) ?? [];
  const columns = cols.map((c) => c.name);
  const { sql, params } = rowQuery(
    name,
    columns,
    filter.text,
    order,
    filter.field,
    limit,
  );
  const countKey = JSON.stringify([
    key,
    rowRevision,
    schema.data?.stamp?.file,
    filter,
  ]);
  const pageKey = JSON.stringify([countKey, order, limit, page]);
  const previous = useRef<{
    key: string;
    total: number;
    selection: ReturnType<typeof currentSelection>;
  }>();
  const { data, isLoading, error, reload } = useInspectedWindowRequest(
    async () => {
      if (!columns.length) {
        throw new Error("This object has no visible columns.");
      }
      const selection = currentSelection(target);
      const knownTotal =
        schema.data?.stamp?.kind === "table"
        && previous.current?.key === countKey
        && previous.current.selection === selection
          ? previous.current.total
          : undefined;
      const response = await queryTableData(
        target,
        sql,
        limit,
        page * limit,
        params,
        knownTotal,
      );
      if (response.success && response.data) {
        previous.current = {
          key: countKey,
          total: response.data.total,
          selection,
        };
      }
      return {
        ...response,
        data: response.data && {
          ...response.data,
          ...decodePreview(response.data.rows),
          pageKey,
        },
      };
    },
    [pageKey],
    null,
    { enabled: schema.data?.key === key },
  );
  const busy =
    isLoading
    || schema.isLoading
    || (!error && !schema.error && data?.pageKey !== pageKey);
  const fields = columns.length ? columns : (data?.columns ?? []);
  const rows = data?.rows ?? [];
  const grid = useGridWindow(
    rows,
    fields,
    28,
    cols.map((c) => c.type),
    true,
    JSON.stringify([filter, order, limit, page]),
  );
  const columnProps = (index: number) => ({
    ...grid.column(index),
    className: index === grid.columnIndices[0] ? "db-row-leading" : undefined,
  });
  const editor = useRowEditor(
    target,
    name,
    schema.data,
    revision,
    busy || dirty || !!error || !!schema.error,
    (operation) => {
      setNotice(operation + " succeeded");
      previous.current = undefined;
      refresh();
    },
  );
  useLayoutEffect(() => {
    if (!editor.locked) {
      return undefined;
    }
    setNotice("");
    setEditing(true);
    return () => setEditing(false);
  }, [editor.locked, setEditing]);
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
  // A new page, filter or sort reads live rows, so discard a paused total too.
  const changePage = (next: number) => {
    if (dirty) {
      refresh();
    }
    setPage(next);
  };
  const apply = (value: string) => {
    changePage(0);
    setFilter({ text: value, field: scope });
  };
  const sort = (column: string) => {
    changePage(0);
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
        <select
          aria-label="Filter column"
          disabled={editor.locked}
          value={scope ? columns.indexOf(scope.column) : ""}
          onChange={(e) => {
            const value = e.target.value;
            const next =
              value === ""
                ? undefined
                : {
                    column: columns[Number(value)],
                    operator: "contains" as const,
                  };
            setScope(next);
            setFilter({ text: search, field: next });
            changePage(0);
          }}
        >
          <option value="">All columns</option>
          {columns.map((name, i) => (
            <option key={name} value={i}>
              {name || '""'}
            </option>
          ))}
        </select>
        {scope && (
          <select
            aria-label="Filter operator"
            disabled={editor.locked}
            value={scope.operator}
            onChange={(e) => {
              const next = {
                ...scope,
                operator: e.target.value as ColumnFilter["operator"],
              };
              setScope(next);
              setFilter({ text: search, field: next });
              changePage(0);
            }}
          >
            {operators.map((operator) => (
              <option key={operator}>{operator}</option>
            ))}
          </select>
        )}
        {!scope?.operator.startsWith("IS ") && (
          <form
            className="db-search"
            onSubmit={(e) => {
              e.preventDefault();
              apply(search);
            }}
          >
            <FiSearch />
            <input
              disabled={editor.locked}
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
              disabled={editor.locked}
              type="submit"
              className="db-icon"
              aria-label="Apply filter"
              title="Apply filter (Enter)"
            >
              <FiFilter />
            </button>
          </form>
        )}
        {scope && (
          <button
            className="db-icon"
            aria-label="Clear column filter"
            disabled={editor.locked}
            onClick={() => {
              setScope(undefined);
              setSearch("");
              setFilter({ text: "" });
              changePage(0);
            }}
          >
            <FiX />
          </button>
        )}
        {editor.add}
        <button
          className="db-action"
          disabled={editor.locked}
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
      {editor.controls}
      {!!data?.omitted.size && (
        <small className="db-edit-hint">
          Large BLOBs show their byte length. These rows are read only and
          cannot be copied in full.
        </small>
      )}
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
                  data-row-edit={editor.canEdit || undefined}
                  {...grid.table}
                >
                  <thead>
                    <tr>
                      {grid.headerBefore}
                      {grid.columnIndices.map((i) => {
                        const column = fields[i];
                        const direction =
                          order?.column === column ? order.direction : null;
                        return (
                          <th
                            key={column}
                            {...columnProps(i)}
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
                              disabled={editor.locked}
                              title={"Sort by " + column}
                              onClick={() => sort(column)}
                            >
                              {column || '""'} <small>{cols[i]?.type}</small>
                              {direction === "asc" ? (
                                <FiArrowUp />
                              ) : direction === "desc" ? (
                                <FiArrowDown />
                              ) : null}
                            </button>
                          </th>
                        );
                      })}
                      {grid.headerAfter}
                    </tr>
                  </thead>
                  <tbody>
                    {editor.inserting && (
                      <tr className="db-new-row">
                        {grid.cellBefore}
                        {grid.columnIndices.map((j) => (
                          <td key={j} {...columnProps(j)}>
                            {editor.cell(cols[j])}
                          </td>
                        ))}
                        {grid.cellAfter}
                      </tr>
                    )}
                    {grid.before}
                    {grid.indices.map((i) => (
                      <tr key={i} {...grid.row(i)}>
                        {grid.cellBefore}
                        {grid.columnIndices.map((j) => {
                          const column = fields[j];
                          const row = rows[i];
                          if (editor.editing(row)) {
                            return (
                              <td key={column} {...columnProps(j)}>
                                {editor.cell(cols[j])}
                              </td>
                            );
                          }
                          const value = row[column];
                          const omitted = data?.omitted.get(i);
                          const bytes = omitted?.get(column);
                          const text = bytes
                            ? "BLOB · " + bytes + " B"
                            : cellText(value, true);
                          return (
                            <td key={column} {...columnProps(j)}>
                              {j === grid.columnIndices[0] && (
                                <button
                                  type="button"
                                  className="db-copy-row"
                                  disabled={!!omitted}
                                  aria-label={
                                    "Copy row " + (page * limit + i + 1)
                                  }
                                  title={
                                    omitted
                                      ? "This row contains a large BLOB."
                                      : "Copy row as JSON"
                                  }
                                  onClick={() => copy(rowText(row), "Row")}
                                >
                                  <FiCopy />
                                </button>
                              )}
                              {j === grid.columnIndices[0]
                                && editor.edit(row, page * limit + i + 1)}
                              <button
                                type="button"
                                className="db-cell"
                                disabled={!!bytes}
                                aria-label={
                                  (bytes ? "Read-only " : "Copy ")
                                  + column
                                  + " cell, row "
                                  + (page * limit + i + 1)
                                }
                                data-kind={
                                  bytes
                                    ? "blob"
                                    : value === null
                                      ? "null"
                                      : value === ""
                                        ? "empty"
                                        : typeof value === "object"
                                          ? "blob"
                                          : typeof value
                                }
                                title={
                                  text
                                  + (bytes
                                    ? " · Read only"
                                    : " · Click to copy")
                                }
                                onClick={() => copy(cellText(value), "Cell")}
                              >
                                {text}
                              </button>
                            </td>
                          );
                        })}
                        {grid.cellAfter}
                      </tr>
                    ))}
                    {grid.after}
                  </tbody>
                </table>
                {!editor.inserting && !data?.rows.length && (
                  <p className="db-empty-grid">
                    {busy
                      ? "Loading rows…"
                      : filter.text || filter.field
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
            loading={busy || editor.locked}
            onPageChange={changePage}
            onLimitChange={(n) => {
              changePage(0);
              setLimit(n);
            }}
            onRefresh={refreshRows}
            autoRefresh={{
              enabled,
              toggle: toggleAutoRefresh,
              dirty,
              editing: editor.locked,
            }}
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
                <SchemaDetails
                  name={name}
                  columns={schema.data?.columns ?? []}
                  onDDL={() => setPanel("ddl")}
                />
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
