import { useEffect, useRef, useState } from "react";
import { FiArrowRight, FiX } from "react-icons/fi";
import type { OpfsScope, ReleaseInfo } from "../../services/databaseService";
import { openSnapshot } from "../../services/fileSnapshot";
import { SqlText } from "../../utils/sqlHighlighter";
import { versionFile } from "./versions";
import { compareSchema, readCatalog } from "./schemaDiff";

export function CompareSchema({
  entries,
  selected,
  scope,
  close,
}: {
  entries: ReleaseInfo[];
  selected: ReleaseInfo;
  scope: OpfsScope;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const index = Math.max(1, entries.indexOf(selected));
  const [from, setFrom] = useState(index - 1);
  const [to, setTo] = useState(index);
  const [retry, setRetry] = useState(0);
  const [changes, setChanges] = useState<ReturnType<typeof compareSchema>>();
  const [error, setError] = useState("");
  const source = versionFile(entries[from], scope.metadataFile);
  const destination = versionFile(entries[to], scope.metadataFile);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    let cancelled = false;
    let active: Awaited<ReturnType<typeof openSnapshot>> | undefined;
    const read = async (file?: string) => {
      if (!file) {
        throw new Error("This version has no readable file.");
      }
      try {
        const snapshot = await openSnapshot(
          scope,
          scope.directory + "/" + file,
        );
        active = snapshot;
        if (cancelled) {
          return undefined;
        }
        return await readCatalog(snapshot);
      } catch (failure) {
        throw new Error(file + " — " + String(failure));
      } finally {
        active?.close();
        active = undefined;
      }
    };
    const run = async () => {
      setError("");
      setChanges(undefined);
      const a = await read(source);
      if (cancelled || !a) {
        return;
      }
      const b = await read(destination);
      if (!cancelled && b) {
        setChanges(compareSchema(a, b));
      }
    };
    void run().catch((err) => {
      if (!cancelled) {
        setError(String(err));
      }
    });
    return () => {
      cancelled = true;
      active?.close();
    };
  }, [scope, source, destination, retry]);
  const picker = (
    label: string,
    value: number,
    other: number,
    change: (next: number) => void,
  ) => (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => change(Number(e.target.value))}
    >
      {entries.map((item, i) => (
        <option key={item.version} disabled={i === other} value={i}>
          {item.version}
          {item.mode === "dev" ? " · Dev" : ""}
        </option>
      ))}
    </select>
  );
  return (
    <dialog
      ref={ref}
      className="schema-diff"
      aria-label="Compare schema"
      onCancel={close}
    >
      <header>
        <h2>Compare schema</h2>
        <button
          className="db-icon"
          aria-label="Close comparison"
          onClick={close}
        >
          <FiX />
        </button>
      </header>
      <div className="schema-pair">
        {picker("From version", from, to, setFrom)} <FiArrowRight />
        {picker("To version", to, from, setTo)}
        <button
          className="db-action"
          onClick={() => {
            setFrom(to);
            setTo(from);
          }}
        >
          Swap
        </button>
      </div>
      <p>
        Stored definitions only. Renames appear as a removal and an addition.
        Rows and the current version stay unchanged.
      </p>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button className="db-action" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </p>
      ) : !changes ? (
        <p role="status">Reading both schemas…</p>
      ) : !changes.length ? (
        <p role="status">No schema changes.</p>
      ) : (
        <>
          <p role="status">
            {["Added", "Removed", "Changed"]
              .map(
                (status) =>
                  status
                  + " "
                  + changes.filter((c) => c.status === status).length,
              )
              .join(" · ")}
          </p>
          <div className="schema-changes">
            {changes.map((item, i) => (
              <Definition
                key={item.key}
                change={item}
                initial={i === 0}
                from={entries[from].version}
                to={entries[to].version}
              />
            ))}
          </div>
        </>
      )}
    </dialog>
  );
}

function Definition({
  change,
  initial,
  from,
  to,
}: {
  change: ReturnType<typeof compareSchema>[number];
  initial: boolean;
  from: string;
  to: string;
}) {
  // Large histories can contain thousands of definitions. Only parse visible SQL.
  const [open, setOpen] = useState(initial);
  const { status, object, before, after } = change;
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <strong>{status}</strong> {object.type} · {object.name || '""'}
      </summary>
      {open && (
        <div className="schema-sides">
          {before && (
            <section>
              <small>Before · {from}</small>
              <pre>
                <SqlText sql={before} />
              </pre>
            </section>
          )}
          {after && (
            <section>
              <small>After · {to}</small>
              <pre>
                <SqlText sql={after} />
              </pre>
            </section>
          )}
        </div>
      )}
    </details>
  );
}
