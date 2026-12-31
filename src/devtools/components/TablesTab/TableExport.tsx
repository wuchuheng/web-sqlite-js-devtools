import { useState, useRef, useLayoutEffect } from "react";
import type { DatabaseTarget } from "@/shared/messages";
import { downloadBlob } from "../../services/download";
import { currentSelection } from "../../services/inspectionSession";
import { startQuery, readQuery, stopQuery } from "../../services/querySession";
import { databaseTooltip } from "../../utils/databaseNames";
import { checkSheetSize, workbook } from "./workbook";
import { RowBatches } from "../QueryTab/batches";
import { identifier, rowQuery, type SchemaObject } from "./explorer";

export function TableExport({
  table,
  target,
  stale,
  close,
}: {
  table: SchemaObject;
  target: DatabaseTarget;
  stale: boolean;
  close: () => void;
}) {
  const operation = useRef<AbortController>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => {
      operation.current?.abort();
      node.close();
    };
  }, []);
  function cancel() {
    operation.current?.abort();
    close();
  }
  async function save(format: "xlsx" | "json" | "sql") {
    if (
      operation.current
      || stale
      || !table.sql
      || currentSelection(target) !== target
    ) {
      return;
    }
    const id = crypto.randomUUID();
    const controller = (operation.current = new AbortController());
    const { signal } = controller;
    const batches = new RowBatches();
    const script: BlobPart[] = ["BEGIN;\n", table.sql, ";\n"];
    const insert = "INSERT INTO main." + identifier(table.name) + " VALUES (";
    let count = 0;
    setBusy(true);
    setStatus("Opening snapshot…");
    let done = false;
    const stop = () => {
      if (!done) {
        void stopQuery(target, id);
      }
    };
    signal.addEventListener("abort", stop, { once: true });
    try {
      let reply = await startQuery(
        target,
        id,
        rowQuery(table.name, [], "").sql,
        "cursor",
        500,
        { name: table.name, sql: table.sql, script: format === "sql" },
      );
      for (;;) {
        signal.throwIfAborted();
        const batch = reply.data;
        if (
          !reply.success
          || !batch
          || !batch.streaming
          || batch.truncated
          || (!batch.done && !batch.rows.length)
        ) {
          throw new Error(reply.error || "Incomplete snapshot.");
        }
        if (format === "sql") {
          script.push(
            new Blob(batch.rows.map((row) => insert + row.join(", ") + ");\n")),
          );
        } else {
          if (format === "xlsx") {
            checkSheetSize(batch.columns.length, count + batch.rows.length);
          }
          batches.append(batch.rows);
        }
        count += batch.rows.length;
        setStatus("Read " + count + " rows…");
        if (batch.done) {
          done = true;
          const progress = (n: number) => setStatus("Encoding " + n + " rows…");
          const file =
            format === "sql"
              ? new Blob([...script, "COMMIT;\n"], {
                  type: "application/sql;charset=utf-8",
                })
              : format === "xlsx"
                ? await workbook(batch.columns, batches, signal, progress)
                : await batches.export(batch.columns, format, signal, progress);
          signal.throwIfAborted();
          if (currentSelection(target) !== target) {
            throw new Error("Database changed.");
          }
          downloadBlob(
            file,
            (table.name.replace(/[^\p{L}\p{N}._-]/gu, "_").slice(0, 100)
              || "table")
              + "."
              + format,
          );
          close();
          return;
        }
        reply = await readQuery(target, id, 1000);
      }
    } catch (error) {
      if (!signal.aborted) {
        stop();
        setStatus(String(error));
        setBusy(false);
      }
    } finally {
      signal.removeEventListener("abort", stop);
      operation.current = undefined;
    }
  }
  return (
    <dialog
      className="db-prompt file-dialog"
      ref={dialog}
      aria-label="Export all rows"
      onCancel={cancel}
    >
      <strong>Export all rows · {table.name || '""'}</strong>
      <p>{databaseTooltip(target)}</p>
      <p>Includes every row at snapshot time, regardless of filter or page.</p>
      <p>
        SQL creates the table and inserts its rows. XLSX opens in Excel. JSON
        preserves SQLite values.
      </p>
      <p role="status">
        {!busy && stale
          ? "Table changed. Refresh and select it again."
          : status}
      </p>
      <footer>
        <button onClick={cancel}>{busy ? "Cancel export" : "Cancel"}</button>
        {!busy && !stale && (
          <>
            <button onClick={() => save("xlsx")}>XLSX</button>
            <button onClick={() => save("sql")}>SQL</button>
            <button onClick={() => save("json")}>JSON</button>
          </>
        )}
      </footer>
    </dialog>
  );
}
