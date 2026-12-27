import { useEffect, useState } from "react";
import {
  FiActivity,
  FiArrowUpRight,
  FiGrid,
  FiLock,
  FiPlay,
  FiTerminal,
} from "react-icons/fi";
import { useVirtualLog } from "../../hooks/useVirtualLog";
import { openSnapshot, type FileSnapshot } from "../../services/fileSnapshot";
import { SqlText } from "../../utils/sqlHighlighter";
import { PreviewDialog, type PreviewProps } from "./PreviewDialog";
import { SnapshotTables, SnapshotGrid } from "./SnapshotTables";
import { tableQuery } from "./previewSql";

type Run = {
  sql: string;
  error?: string;
  time: string;
  duration: string;
};
type QueryResult = Awaited<ReturnType<FileSnapshot["query"]>>;

function SnapshotLog({
  logs,
  busy,
  edit,
}: {
  logs: Run[];
  busy: boolean;
  edit: (sql: string) => void;
}) {
  const { scroll, items, measure } = useVirtualLog<HTMLDivElement>(logs);
  return (
    <div className="snapshot-scroll virtual-log" {...scroll}>
      {!logs.length && (
        <p className="snapshot-status">
          Run SQL in the preview to see it here. SQLite files do not contain an
          activity log.
        </p>
      )}
      {items.map(({ key, index }) => {
        const item = logs[index];
        return (
          <div
            className="snapshot-event"
            key={key}
            ref={measure}
            data-index={index}
          >
            <time>{item.time}</time>
            <pre>
              <SqlText sql={item.sql} />
              {item.error && <span role="alert">{item.error}</span>}
            </pre>
            <small>{item.duration}</small>
            <button
              disabled={busy}
              title="Open in editor"
              aria-label="Open in editor"
              onClick={() => edit(item.sql)}
            >
              <FiArrowUpRight />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function DatabasePreview(props: PreviewProps) {
  const { target } = props.scope;
  const key = JSON.stringify([
    target.documentId,
    target.instanceId,
    props.path,
  ]);
  return (
    <PreviewDialog {...props} sqlite key={key}>
      <SnapshotLoader {...props} />
    </PreviewDialog>
  );
}

function SnapshotLoader({ scope, path }: PreviewProps) {
  // The parent remounts this session on a document, instance or file change.
  // A live connection update alone must never replace the snapshot being read.
  const [source] = useState(scope);
  const [session, setSession] = useState<{
    database: FileSnapshot;
    at: string;
  }>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    let opened: FileSnapshot | undefined;
    async function start() {
      try {
        // React's development effect replay can unmount before the read starts.
        await Promise.resolve();
        if (disposed) {
          return;
        }
        opened = await openSnapshot(source, path, {
          signal: controller.signal,
          onProgress: setProgress,
        });
        if (disposed) {
          opened.close();
        } else {
          setSession({ database: opened, at: new Date().toLocaleTimeString() });
        }
      } catch (failure) {
        if (!disposed) {
          setError(
            failure instanceof Error ? failure.message : String(failure),
          );
        }
      }
    }
    void start();
    return () => {
      disposed = true;
      controller.abort();
      opened?.close();
    };
  }, [attempt, source, path]);
  if (error) {
    return (
      <div className="snapshot-status" role="alert">
        <strong>Could not open this SQLite file.</strong>
        <p>{error}</p>
        <button
          onClick={() => {
            setError("");
            setProgress(0);
            retry((n) => n + 1);
          }}
        >
          Retry
        </button>
      </div>
    );
  }
  return session ? (
    <SnapshotWorkspace {...session} path={path} />
  ) : (
    <p className="snapshot-status" role="status">
      Opening a read-only snapshot…{" "}
      {progress > 0 && (
        <progress aria-label="Snapshot copied" value={progress} max={100} />
      )}
    </p>
  );
}

const tabs = [
  ["Tables", FiGrid],
  ["Query", FiTerminal],
  ["Log", FiActivity],
] as const;
type Tab = (typeof tabs)[number][0];

function SnapshotWorkspace({
  database,
  at,
  path,
}: {
  database: FileSnapshot;
  at: string;
  path: string;
}) {
  const [tab, setTab] = useState<Tab>("Tables");
  const [selected, setSelected] = useState(0);
  const table = database.tables[selected];
  const [draft, setDraft] = useState(() =>
    table ? tableQuery(table.name) + " LIMIT 50;" : "SELECT 1;",
  );
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<QueryResult>();
  const [logs, setLogs] = useState<Run[]>([]);
  const latest = logs[0];
  const file = path.split("/").at(-1);
  function edit(sql: string) {
    setDraft(sql);
    setResults(undefined);
    setTab("Query");
  }
  async function run() {
    const sql = draft.trim();
    if (!sql || busy) {
      return;
    }
    setBusy(true);
    setResults(undefined);
    const start = performance.now();
    const entry: Run = {
      sql,
      time: new Date().toLocaleTimeString(),
      duration: "",
    };
    try {
      setResults(await database.query(sql));
    } catch (error) {
      const message = String(error);
      entry.error = /SQLITE_AUTH|SQLITE_READONLY|not authorized/i.test(message)
        ? "This snapshot is read only. Run a SELECT statement to inspect it."
        : message;
    } finally {
      entry.duration = (performance.now() - start).toFixed(2) + " ms";
      setLogs((items) => [entry, ...items.slice(0, 499)]);
      setBusy(false);
    }
  }
  function pick(index: number) {
    setSelected(index);
    setTab("Tables");
  }
  const picker = database.tables.length > 0 && (
    <select
      aria-label="Snapshot table"
      className="snapshot-picker"
      value={selected}
      onChange={(event) => pick(Number(event.target.value))}
    >
      {database.tables.map((item, i) => (
        <option key={item.name} value={i}>
          {item.name || '""'}
        </option>
      ))}
    </select>
  );
  return (
    <>
      <nav className="snapshot-tabs" aria-label="Preview tools">
        {tabs.map(([name, Icon]) => (
          <button
            key={name}
            aria-current={tab === name}
            onClick={() => setTab(name)}
          >
            <Icon />
            {name}
          </button>
        ))}
        <small>Snapshot · {at}</small>
      </nav>
      {tab === "Log" ? (
        <>
          <div className="snapshot-bar">
            <strong>Preview queries</strong>
            <small>This preview only</small>
          </div>
          <SnapshotLog logs={logs} busy={busy} edit={edit} />
        </>
      ) : (
        <div className="snapshot-content">
          <aside className="snapshot-tree">
            <h3>
              Tables <span>{database.tables.length}</span>
            </h3>
            {database.tables.map((item, i) => (
              <button
                key={item.name}
                title={item.name}
                aria-current={i === selected}
                onClick={() => pick(i)}
              >
                <FiGrid />
                <span>{item.name || '""'}</span>
                <small>{item.count}</small>
              </button>
            ))}
            <p>
              Previewing <code>{file}</code>
            </p>
          </aside>
          {tab === "Tables" ? (
            table ? (
              <SnapshotTables
                key={table.name}
                table={table}
                database={database}
                picker={picker}
                onQuery={() => edit(tableQuery(table.name) + " LIMIT 50;")}
                busy={busy}
              />
            ) : (
              <p className="snapshot-status">
                This file contains no user tables. Open Query to inspect its
                schema.
              </p>
            )
          ) : (
            <div className="snapshot-pane">
              <div className="snapshot-bar">
                {picker}
                <button
                  className="snapshot-run"
                  disabled={busy || !draft.trim()}
                  onClick={run}
                >
                  <FiPlay />
                  {busy ? "Running…" : "Run SQL"}
                </button>
                <small>Ctrl + Enter</small>
                <span className="snapshot-lock">
                  <FiLock />
                  Read only
                </span>
              </div>
              <textarea
                aria-label="Snapshot SQL editor"
                spellCheck={false}
                className="snapshot-editor"
                value={draft}
                readOnly={busy}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void run();
                  }
                }}
              />
              <div className="snapshot-bar">
                <strong>Results</strong>
                {results && (
                  <small>
                    {results.truncated ? "First " : ""}
                    {results.rows.length}{" "}
                    {results.rows.length === 1 ? "row" : "rows"} ·{" "}
                    {latest?.duration}
                  </small>
                )}
              </div>
              {results ? (
                <SnapshotGrid result={results} />
              ) : busy ? (
                <p className="snapshot-status" role="status">
                  Reading snapshot…
                </p>
              ) : latest?.error && latest.sql === draft.trim() ? (
                <p className="snapshot-status" role="alert">
                  {latest.error}
                </p>
              ) : (
                <p className="snapshot-status">
                  Run a query to inspect the results.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
