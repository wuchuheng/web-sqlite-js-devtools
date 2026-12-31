import { useState, useImperativeHandle, useRef, useLayoutEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  FiAlignLeft,
  FiClock,
  FiSquare,
  FiList,
  FiGitBranch,
  FiCopy,
  FiPlay,
  FiTrash2,
  FiTerminal,
} from "react-icons/fi";
import { databaseFilename, draftKey } from "../../utils/databaseNames";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useQueryRun } from "./useQueryRun";
import { useDatabaseRevision } from "../../hooks/useDatabaseRevision";
import { useQueryHistory } from "../../hooks/useQueryHistory";
import { HistorySidebar } from "./HistorySidebar";
import { SqlEditor } from "./SqlEditor";
import { RunFile } from "./RunFile";
import { QueryResults } from "./QueryResults";
import "./query.css";

type CommandRef = React.MutableRefObject<(() => void) | null>;
interface QueryTabProps {
  onExecuteRef: CommandRef;
  onClearRef: CommandRef;
  onToggleHistoryRef: CommandRef;
}

const example =
  "SELECT name, type\nFROM sqlite_schema\nWHERE name NOT GLOB 'sqlite_*'\nORDER BY name;";

export const QueryTab = ({
  onExecuteRef,
  onClearRef,
  onToggleHistoryRef,
}: QueryTabProps) => {
  const { target, drafts } = useDatabases();
  const location = useLocation();
  const navigate = useNavigate();
  const dbname = target ? databaseFilename(target) : "";
  const key = target ? draftKey(target) : undefined;
  const draft = useRef(key);
  const [sql, setSql] = useState(() =>
    key ? (drafts.get(key) ?? example) : "",
  );
  const [selected, setSelected] = useState("");
  const [selection, setSelection] = useState<{ from: number; to: number }>();
  const [showHistory, setShowHistory] = useState(false);
  const revision = useDatabaseRevision(target);
  const history = useQueryHistory(dbname);
  const {
    result,
    running,
    stopping,
    available,
    error,
    notice,
    setNotice,
    run,
    stop,
  } = useQueryRun(target, (query) => void history.addQuery(query, dbname));
  const formatRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    if (key && !draft.current) {
      draft.current = key;
      setSql(drafts.get(key) ?? example);
    }
  }, [key, drafts]);

  useLayoutEffect(() => {
    const text = location.state?.sql;
    if (key && typeof text === "string" && text.trim()) {
      const incoming = text.replace(/\r\n?/g, "\n");
      const saved = drafts.get(key);
      const prefix = saved && saved !== incoming ? saved + "\n\n" : "";
      setSql(prefix + incoming);
      setSelection({
        from: prefix.length,
        to: prefix.length + incoming.length,
      });
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [key, drafts, location, navigate]);

  function edit(value: string, range: string) {
    if (draft.current) {
      drafts.set(draft.current, value);
    }
    setSql(value);
    setSelected(range);
    setSelection(undefined);
    setNotice("");
  }

  const statement = (selected || sql).trim();
  const upgrade =
    "Stream rows, Explain and Stop require cursor support in the inspected app.";
  function format() {
    try {
      formatRef.current?.();
    } catch {
      setNotice("Could not format SQL. Check the statement or selection.");
    }
  }

  async function copy(text: string, notice = "Copied") {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(notice);
    } catch {
      setNotice("Clipboard unavailable");
    }
  }

  function load(text: string) {
    const value = text.replace(/\r\n?/g, "\n");
    setSql(value);
    setSelection({ from: value.length, to: value.length });
    setShowHistory(false);
  }
  const toggle = () => setShowHistory((visible) => !visible);
  useImperativeHandle(onExecuteRef, () => () => void run(statement));
  useImperativeHandle(onClearRef, () => () => load(""));
  useImperativeHandle(onToggleHistoryRef, () => toggle);

  return (
    <div className="sql-console">
      <div className="sql-tools">
        <button
          type="button"
          className="sql-btn sql-run"
          disabled={!target || running || !statement}
          onClick={() => run(statement)}
          title="Run SQL (Ctrl or ⌘ + Enter)"
        >
          <FiPlay />
          {running ? "Running…" : selected ? "Run selection" : "Run SQL"}
        </button>
        <RunFile disabled={running || !available} />
        {running && (result?.canStop ?? available) && (
          <button
            type="button"
            className="sql-btn sql-stop"
            disabled={stopping}
            onClick={stop}
          >
            <FiSquare />
            {stopping ? "Stopping…" : "Stop"}
          </button>
        )}
        <button
          type="button"
          className="sql-btn"
          disabled={!available || running || !statement}
          onClick={() => run(statement, "cursor")}
          title={
            available
              ? "Stream all rows from one read-only query on a snapshot"
              : upgrade
          }
        >
          <FiList /> Stream rows
        </button>
        <button
          type="button"
          className="sql-btn"
          disabled={!available || running || !statement}
          onClick={() => run(statement, "explain")}
          title={
            available
              ? "Show the query plan for one read-only statement"
              : upgrade
          }
        >
          <FiGitBranch /> Explain
        </button>
        <span role="status">{notice}</span>
        <div className="sql-actions">
          <button
            type="button"
            className="sql-btn sql-format"
            onClick={format}
            disabled={running || !statement}
            title={selected ? "Format selection" : "Format SQL"}
            aria-label={selected ? "Format selection" : "Format SQL"}
          >
            <FiAlignLeft />
            <span>Format</span>
          </button>
          <button
            type="button"
            className="sql-btn"
            onClick={() => copy(selected || sql)}
            disabled={!sql}
            title="Copy SQL"
            aria-label="Copy SQL"
          >
            <FiCopy />
          </button>
          <button
            type="button"
            className="sql-btn"
            onClick={() => load("")}
            disabled={!sql}
            title="Clear editor"
            aria-label="Clear editor"
          >
            <FiTrash2 />
          </button>
          <button
            type="button"
            className="sql-btn"
            onClick={toggle}
            aria-expanded={showHistory}
          >
            <FiClock />
            History
          </button>
        </div>
      </div>
      <div className="sql-workspace">
        <div className="sql-main">
          <SqlEditor
            formatRef={formatRef}
            target={target}
            revision={revision}
            running={running}
            value={sql}
            selection={selection}
            onEdit={edit}
            onExecute={run}
          />
          {error ? (
            <div role="alert" className="sql-failure">
              <strong>SQL error</strong>
              <pre>{error}</pre>
            </div>
          ) : result ? (
            <QueryResults
              key={result.runId}
              result={result}
              copy={copy}
              canStream={available}
            />
          ) : (
            <div className="sql-placeholder" role="status">
              <FiTerminal size={20} />
              {running
                ? "Executing SQL…"
                : "Run a statement to see its results."}
              {!running && !!target && !available && <small>{upgrade}</small>}
            </div>
          )}
        </div>
        {showHistory && (
          <HistorySidebar
            history={history.history}
            isLoading={history.isLoading}
            error={history.error}
            currentSql={sql}
            onLoadQuery={load}
            onDeleteQuery={history.removeQuery}
            onClearHistory={history.clearHistory}
          />
        )}
      </div>
    </div>
  );
};
