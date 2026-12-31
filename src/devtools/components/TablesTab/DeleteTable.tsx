import { useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { DatabaseTarget } from "@/shared/messages";
import { getTableSchema } from "../../services/databaseService";
import { applyTableChange } from "../../services/tableMutation";
import { useDatabaseRevision } from "../../hooks/useDatabaseRevision";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import { databaseId, databaseTooltip } from "../../utils/databaseNames";
import { useExplorer } from "./ExplorerContext";
import { objectPath, type SchemaObject } from "./explorer";

export function DeleteTable({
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
  const { info, selected, refresh, editing } = useExplorer();
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const revision = useDatabaseRevision(target, table.name);
  const initial = useRef(revision);
  const schema = useInspectedWindowRequest(
    () => getTableSchema(target, table.name),
    [target, table.name],
    null,
  );
  const stamp = schema.data?.stamp;
  const changed =
    stale
    || initial.current !== revision
    || (schema.data && schema.data.ddl !== table.sql);
  const ready =
    !busy
    && !failure
    && !changed
    && !editing
    && !!info.data
    && !info.isLoading
    && !info.error
    && stamp?.canWrite
    && stamp.kind === "table";
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  async function remove() {
    if (!ready || !stamp || !table.sql) {
      return;
    }
    setBusy(true);
    try {
      await applyTableChange(target, revision, {
        table: table.name,
        drop: true,
        file: stamp.file,
        schemaVersion: stamp.schemaVersion,
        ddl: table.sql,
      });
      if (selected === table) {
        navigate(objectPath(databaseId(target)), { replace: true });
      }
      refresh();
      close();
    } catch (error) {
      setFailure(String(error));
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="db-prompt file-dialog delete-confirm"
      aria-label="Delete table"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) {
          close();
        }
      }}
    >
      <strong>Delete table “{table.name || '""'}”?</strong>
      <p>
        {databaseTooltip(target)} · {info.data?.version} {info.data?.mode}
      </p>
      <p>
        This permanently removes all rows, indexes and triggers on this table.
        Views that use it may stop working. This cannot be undone.
      </p>
      {!busy && !ready && (
        <p role="alert">
          {failure
            || schema.error
            || (changed
              ? "The table or database changed. Refresh and select it again."
              : schema.isLoading
                ? "Checking table…"
                : "Unable to verify the current table.")}
        </p>
      )}
      <footer>
        <button disabled={busy} onClick={close}>
          Cancel
        </button>
        <button className="delete-table" disabled={!ready} onClick={remove}>
          {busy ? "Deleting…" : "Delete Table"}
        </button>
      </footer>
    </dialog>
  );
}
