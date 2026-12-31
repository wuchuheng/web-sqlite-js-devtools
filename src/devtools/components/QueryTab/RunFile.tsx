import { useState, useRef, useEffect } from "react";
import { FiFileText } from "react-icons/fi";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useDatabaseRevision } from "../../hooks/useDatabaseRevision";
import { runFile, stopQuery } from "../../services/querySession";
import { currentSelection } from "../../services/inspectionSession";
import { databaseName, databaseTooltip } from "../../utils/databaseNames";
import { useExplorer } from "../TablesTab/ExplorerContext";

const maxBytes = 1024 * 1024;
export function RunFile({
  disabled,
  onClose,
}: {
  disabled: boolean;
  onClose?: () => void;
}) {
  const { target } = useDatabases();
  const { info } = useExplorer();
  const picker = useRef<HTMLInputElement>(null);
  const selection = currentSelection(target);
  const version = info.data?.version,
    mode = info.data?.mode;
  const start = useRef<{
    selection: typeof selection;
    version?: string;
    mode?: string;
  }>();
  const [script, setScript] = useState<{ file: File; sql: string }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"test" | "live" | "stop">();
  const [finished, setFinished] = useState(false);
  const revision = useDatabaseRevision(target);
  const [tested, setTested] = useState<number>();
  const pending = useRef<string>();
  const [elapsed, setElapsed] = useState(0);
  const changed =
    !selection
    || !version
    || !mode
    || info.error
    || start.current?.selection !== selection
    || start.current.version !== version
    || start.current.mode !== mode;
  useEffect(() => {
    if (script && changed && !busy) {
      setFinished(true);
    }
  }, [script, changed, busy]);
  useEffect(() => {
    if (!busy) {
      return undefined;
    }
    const timer = setInterval(() => setElapsed((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);
  useEffect(
    () => () => {
      if (pending.current && selection) {
        void stopQuery(selection, pending.current);
      }
      pending.current = undefined;
    },
    [selection],
  );
  async function read(file: File) {
    setMessage("");
    setFinished(false);
    setTested(undefined);
    try {
      if (!file.name.toLowerCase().endsWith(".sql") || file.size > maxBytes) {
        throw Error("Choose one .sql file up to 1 MiB.");
      }
      const sql = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      if (!sql.trim() || sql.includes("\0")) {
        throw Error("Choose non-empty UTF-8 SQL.");
      }
      setScript({ file, sql });
    } catch (e) {
      setMessage("Cannot read SQL file. " + String(e));
    }
  }
  async function execute(test: boolean) {
    if (
      !script
      || changed
      || !selection
      || !version
      || !mode
      || busy
      || finished
      || pending.current
    ) {
      return;
    }
    const id = crypto.randomUUID();
    pending.current = id;
    setBusy(test ? "test" : "live");
    setElapsed(0);
    setMessage("");
    setTested(undefined);
    const reply = await runFile(selection, id, script.sql, {
      version,
      mode,
      test,
    });
    if (pending.current !== id) {
      return;
    }
    pending.current = undefined;
    setBusy(undefined);
    if (test) {
      setTested(revision);
    } else {
      setFinished(true);
    }
    if (!reply.success || !reply.data) {
      if (
        test
        && !reply.unsupported
        && !/SQLITE_AUTH|unavailable/i.test(reply.error ?? "")
      ) {
        setFinished(true);
      }
      setMessage(
        (test
          ? "Copy test failed. Live data unchanged. "
          : "Check the database before retrying. Earlier changes may have committed. ")
          + (reply.error || "Connection changed."),
      );
      return;
    }
    setMessage(
      test
        ? "Test passed on a copy. Live data unchanged."
        : "Execution complete · "
            + reply.data.duration.toFixed(2)
            + " ms · "
            + reply.data.changes
            + " changes reported",
    );
  }
  const close = () => {
    onClose?.();
    setScript(undefined);
    setMessage("");
  };
  return (
    <>
      <button
        className="sql-btn"
        disabled={
          disabled || !selection || !version || !!info.error || info.isLoading
        }
        title="Run one UTF-8 SQL file (up to 1 MiB)"
        onClick={() => {
          start.current = { selection, version, mode };
          picker.current?.click();
        }}
      >
        {!onClose && <FiFileText />}
        Run SQL File…
      </button>
      <input
        hidden
        type="file"
        accept=".sql"
        ref={picker}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) {
            void read(file);
          }
        }}
      />
      {!script && message && <span role="alert">{message}</span>}
      {script && (
        <dialog
          ref={(node) => {
            if (node && !node.open) {
              node.showModal();
            }
          }}
          className="db-prompt file-dialog"
          aria-label="Run SQL file"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
            }
          }}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) {
              close();
            }
          }}
        >
          <strong>
            {script.file.name} · {script.file.size} bytes · UTF-8
          </strong>
          <p>
            Target · {selection && databaseTooltip(selection)} · {version}{" "}
            {mode}
          </p>
          <pre tabIndex={0}>{script.sql}</pre>
          <p>
            Only run trusted scripts. Committed changes survive errors. SQL may
            appear in Log, outside Query History.
          </p>
          <p role="status">
            {busy
              ? busy === "test"
                ? "Testing a temporary copy… " + elapsed + " s"
                : busy === "stop"
                  ? "Stopping…"
                  : "Running… " + elapsed + " s"
              : message}
          </p>
          {changed && (
            <p role="alert">Database changed. Choose the file again.</p>
          )}
          {tested !== undefined && tested !== revision && (
            <p>Data changed. The test may be outdated.</p>
          )}
          <footer>
            {!busy && (
              <button onClick={close}>{finished ? "Close" : "Cancel"}</button>
            )}
            {!changed && !finished && !busy && selection && (
              <>
                <button onClick={() => execute(true)}>Test on copy</button>
                <button
                  className="sql-btn sql-run"
                  onClick={() => execute(false)}
                >
                  Run on {databaseName(selection)}
                </button>
              </>
            )}
            {busy === "live" && selection && (
              <button
                onClick={() => {
                  setBusy("stop");
                  void stopQuery(selection, pending.current!);
                }}
              >
                Stop
              </button>
            )}
          </footer>
        </dialog>
      )}
    </>
  );
}
