import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FiX } from "react-icons/fi";
import type { DatabaseTarget } from "@/shared/messages";
import {
  devRelease,
  devRollback,
  type ReleaseInfo,
} from "@/devtools/services/databaseService";
import { databaseLabel } from "@/devtools/utils/databaseNames";
import { SeedTab } from "../SeedTab";
import { planRollback, validateVersion } from "./versions";

type Props = {
  target: DatabaseTarget;
  entries: ReleaseInfo[];
  current: ReleaseInfo;
  ready: boolean;
  onClose: () => void;
  onApplied: (message: string) => void;
  reload: () => void;
};

const tools = ["New version", "Seed preview", "Roll back"] as const;
type Tool = (typeof tools)[number];

export function DevelopmentTools({
  target,
  entries,
  current,
  ready,
  onClose,
  onApplied,
  reload,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tool, setTool] = useState<Tool>("New version");
  const [version, setVersion] = useState("");
  const [migration, setMigration] = useState("");
  const [seed, setSeed] = useState("");
  const [destination, setDestination] = useState("");
  const [reviewFrom, setReviewFrom] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  const { targets, removed } = planRollback(entries, destination);
  const validation = version
    ? validateVersion(version, current.version)
    : undefined;
  const canCreate = !!version && !validation && !!migration.trim();
  const creating = tool === "New version";
  const canApply = creating
    ? canCreate
    : tool === "Roll back" && removed.length > 0;
  const reviewing = reviewFrom === current.version && canApply;
  const label = databaseLabel(target);

  // The reviewed version is also checked by the library inside the connection mutex.
  useEffect(() => {
    setReviewFrom(undefined);
    setDestination("");
    if (current.mode !== "dev" && tool === "Roll back") {
      setTool("New version");
    }
  }, [current.version, current.mode, tool]);

  const confirm = async () => {
    if (!ready || busy || !reviewing) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = creating
        ? await devRelease(
            target,
            version,
            migration,
            seed.trim() ? seed : undefined,
            reviewFrom,
          )
        : await devRollback(target, destination, reviewFrom);
      if (response.stale) {
        return;
      }
      if (response.success) {
        onApplied(
          creating
            ? "Created development version " + version + "."
            : "Rolled back to " + destination + ".",
        );
      } else {
        setError(response.error || "Version change failed.");
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      // Even a failed file cleanup can follow a committed metadata change.
      reload();
      setReviewFrom(undefined);
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="migration-dialog"
      aria-label="Development tools"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onClose();
        }
      }}
    >
      <div className="release-tools">
        <div className="release-heading">
          <h2>Development tools</h2>
          <button
            type="button"
            aria-label="Close development tools"
            onClick={onClose}
            disabled={busy}
          >
            <FiX />
          </button>
        </div>
        <p>
          {label} · Active {current.version} · {current.mode}
        </p>
        <div
          className="release-actions"
          role="group"
          aria-label="Development actions"
        >
          {tools.map((item) =>
            item === "Roll back" && current.mode !== "dev" ? null : (
              <button
                type="button"
                key={item}
                aria-pressed={item === tool}
                disabled={busy}
                onClick={() => {
                  setTool(item);
                  setError("");
                  setReviewFrom(undefined);
                }}
              >
                {item}
              </button>
            ),
          )}
        </div>
        {tool === "Seed preview" ? (
          <SeedTab onBusyChange={setBusy} />
        ) : (
          <>
            {creating ? (
              <>
                <h3>New development version</h3>
                <p>
                  Apply SQL to a copy and switch the app to it. Roll back to the
                  latest release before shipping a new version.
                </p>
                <fieldset
                  disabled={busy || reviewing}
                  onChange={() => setError("")}
                >
                  <label>
                    Version
                    <input
                      value={version}
                      placeholder="x.y.z"
                      onChange={(event) => setVersion(event.target.value)}
                    />
                  </label>
                  {validation && <p role="alert">{validation}</p>}
                  <label>
                    Migration SQL
                    <textarea
                      spellCheck={false}
                      value={migration}
                      rows={5}
                      onChange={(event) => setMigration(event.target.value)}
                    />
                  </label>
                  <label>
                    Seed SQL (optional)
                    <textarea
                      spellCheck={false}
                      value={seed}
                      rows={3}
                      onChange={(event) => setSeed(event.target.value)}
                    />
                  </label>
                </fieldset>
              </>
            ) : (
              <label>
                Rollback target
                <select
                  value={removed.length ? destination : ""}
                  disabled={busy || reviewing}
                  onChange={(event) => {
                    setDestination(event.target.value);
                    setError("");
                  }}
                >
                  <option value="">Select a version…</option>
                  {targets.map((entry) => (
                    <option key={entry.version} value={entry.version}>
                      {entry.version} · {entry.mode}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {reviewing ? (
              <div className="release-confirm">
                <p>
                  {creating
                    ? "Create "
                      + version
                      + " from "
                      + reviewFrom
                      + "? The app will read and write the new copy of "
                      + label
                      + ", including after reopening."
                    : "Switch "
                      + label
                      + " to "
                      + destination
                      + "? This permanently deletes all data in "
                      + removed.join(", ")
                      + "."}
                </p>
                <div className="release-actions">
                  <button
                    type="button"
                    className={creating ? "release-primary" : "release-danger"}
                    disabled={!ready || busy}
                    onClick={confirm}
                  >
                    {creating
                      ? busy
                        ? "Creating…"
                        : "Create and switch"
                      : busy
                        ? "Rolling back…"
                        : "Confirm rollback"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setReviewFrom(undefined)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="release-actions">
                <button
                  type="button"
                  className="release-primary"
                  disabled={!ready || !canApply || busy}
                  onClick={() => {
                    setError("");
                    setReviewFrom(current.version);
                  }}
                >
                  {creating ? "Review changes" : "Review rollback"}
                </button>
              </div>
            )}
            {error && <p role="alert">{error}</p>}
          </>
        )}
      </div>
    </dialog>
  );
}
