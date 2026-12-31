import { useBlocker } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { FiEdit2, FiLock, FiPlus, FiTrash2 } from "react-icons/fi";
import type { DatabaseTarget } from "@/shared/messages";
import type { ColumnInfo, TableSchema } from "../../services/databaseService";
import {
  currentSelection,
  selectedRevision,
} from "../../services/inspectionSession";
import { applyTableChange } from "../../services/tableMutation";
import { SqlText } from "../../utils/sqlHighlighter";
import { cellText } from "./explorer";
import {
  editableRow,
  fieldOf,
  kinds,
  reviewChange,
  type Field,
  type Operation,
  type Review,
  type Row,
} from "./rowChange";

type Draft = {
  selection: DatabaseTarget;
  revision: number;
  generation: number;
  schema: TableSchema;
  original?: Row;
  fields: Map<string, Field>;
};

function CellEditor({
  column,
  draft,
  update,
}: {
  column: ColumnInfo;
  draft: Draft;
  update: (field: Field) => void;
}) {
  const { name, pk, hidden } = column;
  const value = draft.original?.[name];
  if (hidden || (pk && draft.original)) {
    return (
      <span className="db-readonly">
        {value === undefined ? "Generated" : cellText(value, true)}
      </span>
    );
  }
  const field = draft.fields.get(name) ?? fieldOf(value);
  return (
    <div className="db-field">
      <select
        aria-label={"Type of " + name}
        value={field.kind}
        onChange={(e) =>
          update({ ...field, kind: e.currentTarget.value as Field["kind"] })
        }
      >
        {kinds
          .filter((kind) => kind !== "Default" || !draft.original)
          .map((kind) => (
            <option key={kind}>{kind}</option>
          ))}
      </select>
      {field.kind !== "NULL" && field.kind !== "Default" && (
        <textarea
          rows={1}
          aria-label={"Value of " + name}
          value={field.text}
          placeholder={field.kind === "Blob" ? "Hex bytes" : field.kind}
          onChange={(e) => update({ ...field, text: e.currentTarget.value })}
        />
      )}
    </div>
  );
}

function ReviewDialog({
  name,
  review,
  busy,
  error,
  back,
  submit,
}: {
  name: string;
  review: Review;
  busy: boolean;
  error: string;
  back: () => void;
  submit: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const { change, operation, bindings } = review;
  return (
    <dialog
      ref={ref}
      className="db-change-review"
      aria-label="Review row change"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) {
          back();
        }
      }}
    >
      <h2>
        {operation} row · {name} / {change.table}
      </h2>
      <p>
        Confirm one change to the live database. Triggers and foreign keys may
        affect other rows.
      </p>
      <pre>
        <SqlText sql={change.sql} />
      </pre>
      {bindings.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Bind</th>
              <th>Column</th>
              <th>Source</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            {bindings.map(({ column, original }, i) => {
              const value = change.params[i];
              return (
                <tr key={i}>
                  <td>?{i + 1}</td>
                  <td>{column || '""'}</td>
                  <td>{original ? "Original" : "New"}</td>
                  <td>
                    {typeof value === "string"
                      ? JSON.stringify(value)
                      : cellText(value)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button className="db-action" disabled={busy} onClick={back}>
          Back
        </button>
        <button
          className="db-action"
          data-operation={operation}
          disabled={busy || !!error}
          onClick={submit}
        >
          {busy ? "Saving…" : operation + " row"}
        </button>
      </footer>
    </dialog>
  );
}

export function useRowEditor(
  target: DatabaseTarget | undefined,
  table: string,
  schema: TableSchema | null,
  generation: number,
  busy: boolean,
  saved: (operation: Operation) => void,
) {
  const [draft, setDraft] = useState<Draft>();
  const [review, setReview] = useState<Review>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const writable =
    schema?.stamp?.canWrite && schema.stamp.kind === "table" && !!schema.ddl;
  const stale =
    draft
    && (draft.generation !== generation
      || draft.revision !== selectedRevision(target, table)
      || draft.selection !== currentSelection(target));
  const problem =
    stale && !saving
      ? "Data changed. Copy your draft before cancelling."
      : error;
  const start = (original?: Row) => {
    const selection = currentSelection(target);
    if (!selection || !writable || busy || draft) {
      return;
    }
    setDraft({
      selection,
      revision: selectedRevision(selection, table),
      generation,
      schema,
      original,
      fields: new Map(),
    });
    setError("");
  };
  const prepare = (operation: Operation) => {
    if (!draft || stale) {
      return;
    }
    try {
      setError("");
      setReview(
        reviewChange(
          operation,
          table,
          draft.schema,
          draft.original,
          draft.fields,
        ),
      );
    } catch (failure) {
      setError(String(failure));
    }
  };
  const submit = async () => {
    if (!draft || !review || saving || stale) {
      return;
    }
    setSaving(true);
    try {
      await applyTableChange(draft.selection, draft.revision, review.change);
      setDraft(undefined);
      setReview(undefined);
      saved(review.operation);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setSaving(false);
    }
  };
  const changed =
    draft
    && Array.from(draft.fields).some(([name, field]) => {
      const initial = fieldOf(draft.original?.[name]);
      return (
        initial.kind !== field.kind
        || (field.kind !== "Default"
          && field.kind !== "NULL"
          && initial.text !== field.text)
      );
    });
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !!(saving || changed)
      && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (saving && blocker.state === "blocked") {
      blocker.reset();
    }
  }, [saving, blocker]);
  const locked = !!draft;
  const hasKey = schema?.columns.some((column) => column.pk);
  const canEdit = writable && hasKey;
  const hint = !writable
    ? "Read only. Row changes require an ordinary table and transaction support."
    : !hasKey
      ? "No primary key. Only inserts are available."
      : "";
  return {
    locked,
    canEdit,
    inserting: !!draft && !draft.original,
    editing: (row: Row) => draft?.original === row,
    edit: (row: Row, position: number) =>
      canEdit
      && (editableRow(schema.columns, row) ? (
        <button
          type="button"
          className="db-edit-row"
          title={"Edit row " + position}
          aria-label={"Edit row " + position}
          disabled={busy || locked}
          onClick={() => start(row)}
        >
          <FiEdit2 />
        </button>
      ) : (
        <span
          className="db-edit-row"
          role="img"
          aria-label="Read-only row"
          title="Cannot identify this row safely. Check for a NULL primary key or values that cannot be represented exactly."
        >
          <FiLock />
        </span>
      )),
    cell: (column: ColumnInfo) =>
      draft && (
        <CellEditor
          column={column}
          draft={draft}
          update={(field) => {
            setError("");
            setDraft({
              ...draft,
              fields: new Map(draft.fields).set(column.name, field),
            });
          }}
        />
      ),
    add: writable && (
      <button
        type="button"
        className="db-action"
        disabled={busy || locked}
        onClick={() => start()}
      >
        <FiPlus /> Add row
      </button>
    ),
    controls: draft ? (
      <div className="db-edit-bar">
        {!saving && blocker.state === "blocked" && (
          <dialog
            ref={(node) => {
              if (node && !node.open) {
                node.showModal();
              }
            }}
            className="db-prompt"
            aria-label="Discard changes?"
            onCancel={blocker.reset}
          >
            <strong>Discard changes to {table}?</strong>
            <p>Your unsaved row will be lost.</p>
            <button onClick={blocker.reset}>Stay</button>{" "}
            <button onClick={blocker.proceed}>Discard changes</button>
          </dialog>
        )}
        <strong>{draft.original ? "Edit row" : "New row"}</strong>
        {problem && <span role="alert">{problem}</span>}
        <button
          className="db-action"
          onClick={() => {
            setDraft(undefined);
            setError("");
          }}
        >
          Cancel
        </button>
        {draft.original && (
          <button
            className="db-action"
            disabled={stale}
            onClick={() => prepare("Delete")}
          >
            <FiTrash2 /> Delete row
          </button>
        )}
        <button
          className="db-action"
          disabled={stale}
          onClick={() => prepare(draft.original ? "Update" : "Insert")}
        >
          Review changes
        </button>
        {review && (
          <ReviewDialog
            name={draft.selection.name}
            review={review}
            busy={saving}
            error={problem}
            back={() => {
              setReview(undefined);
              setError("");
            }}
            submit={() => void submit()}
          />
        )}
      </div>
    ) : (
      schema && hint && <small className="db-edit-hint">{hint}</small>
    ),
  };
}
