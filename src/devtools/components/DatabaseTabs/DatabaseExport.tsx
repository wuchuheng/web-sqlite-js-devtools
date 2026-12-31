import { useLayoutEffect, useRef, useState } from "react";
import type { DatabaseTarget } from "@/shared/messages";
import {
  exportCurrent,
  exportFilename,
  getStorage,
} from "../../services/databaseService";
import { databaseSql } from "../../services/fileSnapshot";
import { currentSelection } from "../../services/inspectionSession";
import { downloadBlob } from "../../services/download";
import { useExplorer } from "../TablesTab/ExplorerContext";
import { databaseTooltip } from "../../utils/databaseNames";

export function DatabaseExport({
  target,
  close,
}: {
  target: DatabaseTarget;
  close: () => void;
}) {
  const { info } = useExplorer();
  const dialog = useRef<HTMLDialogElement>(null);
  const operation = useRef<AbortController>();
  const [busy, setBusy] = useState<"sql" | "sqlite3">();
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => {
      operation.current?.abort();
      node.close();
    };
  }, []);
  async function save(format: "sql" | "sqlite3") {
    const selection = currentSelection(target);
    if (!selection || operation.current) {
      return;
    }
    const { signal } = (operation.current = new AbortController());
    setBusy(format);
    setError("");
    try {
      if (format === "sqlite3") {
        const result = await exportCurrent(selection);
        if (!result.success) {
          throw new Error(result.error || "Export failed.");
        }
      } else {
        const storage = await getStorage(selection);
        signal.throwIfAborted();
        if (!storage.data) {
          throw new Error(
            storage.error || "Could not identify the active file.",
          );
        }
        const filename = exportFilename(selection, storage.data.activeFile);
        const blob = await databaseSql(
          { ...storage.data, target: selection },
          filename,
          signal,
        );
        signal.throwIfAborted();
        if (currentSelection(target) !== selection) {
          throw new Error("The database changed.");
        }
        downloadBlob(blob, filename.replace(/\.sqlite3$/, ".sql"));
      }
      close();
    } catch (e) {
      if (!signal.aborted) {
        setError(String(e));
        setBusy(undefined);
      }
    } finally {
      operation.current = undefined;
    }
  }
  return (
    <dialog
      ref={dialog}
      className="db-prompt file-dialog database-export"
      aria-label="Export database"
      onCancel={(e) => {
        e.preventDefault();
        if (busy !== "sqlite3") {
          close();
        }
      }}
    >
      <strong>Export database · {databaseTooltip(target)}</strong>
      <p>
        Active migration{" "}
        {info.data && (
          <strong>
            {info.data.version} · {info.data.mode}
          </strong>
        )}
        . Older versions and migration history are excluded.
      </p>
      <p>
        SQLite3 saves the database file. SQL recreates tables, rows, indexes,
        views and triggers in an empty database.
      </p>
      {busy && (
        <p role="status">
          {busy === "sql" ? "Converting snapshot to SQL…" : "Saving database…"}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button disabled={busy === "sqlite3"} onClick={close}>
          Cancel
        </button>
        {!busy && (
          <>
            <button onClick={() => save("sqlite3")}>SQLite3</button>
            <button onClick={() => save("sql")}>SQL</button>
          </>
        )}
      </footer>
    </dialog>
  );
}
