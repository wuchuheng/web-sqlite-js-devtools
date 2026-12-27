import { useState } from "react";
import { useDatabases } from "@/devtools/contexts/DatabaseRefreshContext";
import { useDatabaseRevision } from "@/devtools/hooks/useDatabaseRevision";
import { useInspectedWindowRequest } from "@/devtools/hooks/useInspectedWindowRequest";
import {
  devRelease,
  devRollback,
  getReleases,
  type ReleaseInfo,
} from "@/devtools/services/databaseService";
import { databaseLabel } from "@/devtools/utils/databaseNames";
import { UpgradeNotice } from "./UpgradeNotice";
import { planRollback, validateVersion } from "./versions";
import "./release-tools.css";

const History = ({ entries }: { entries: ReleaseInfo[] }) => (
  <section className="release-history">
    <h3>Version history</h3>
    {entries
      .slice()
      .reverse()
      .map((entry, index) => (
        <details key={entry.version}>
          <summary>
            {entry.version} · {entry.mode}{" "}
            {index === 0 && <strong>Active</strong>}
          </summary>
          {entry.migrationSQL ? (
            <>
              <h4>Migration SQL</h4>
              <pre>{entry.migrationSQL}</pre>
            </>
          ) : (
            <p>No migration SQL recorded.</p>
          )}
          {entry.seedSQL && (
            <>
              <h4>Seed SQL</h4>
              <pre>{entry.seedSQL}</pre>
            </>
          )}
        </details>
      ))}
  </section>
);

export const MigrationTab = () => {
  const { target } = useDatabases();
  const revision = useDatabaseRevision(target);
  const history = useInspectedWindowRequest(
    () => getReleases(target),
    [target?.instanceId, revision],
    [],
    { enabled: !!target },
  );
  const [version, setVersion] = useState("");
  const [migration, setMigration] = useState("");
  const [seed, setSeed] = useState("");
  const [destination, setDestination] = useState("");
  const [review, setReview] = useState<{
    action: "create" | "rollback";
    from: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    error: boolean;
    message: string;
  }>();

  if (!target) {
    return null;
  }
  if (history.unsupported) {
    return (
      <section className="release-tools">
        <UpgradeNotice feature="migration tools" />
      </section>
    );
  }
  const current = history.data.at(-1);
  const { targets, removed } = planRollback(history.data, destination);
  const validation =
    current && version ? validateVersion(version, current.version) : undefined;
  const canCreate = !!version && !validation && !!migration.trim();
  const canRollback = removed.length > 0;
  const pending =
    review?.from === current?.version ? review?.action : undefined;
  const ready = !busy && !history.error && !history.isLoading;
  const label = databaseLabel(target);

  const confirm = async () => {
    if (
      !current
      || !ready
      || !pending
      || !(pending === "create" ? canCreate : canRollback)
    ) {
      return;
    }
    setBusy(true);
    setFeedback(undefined);
    try {
      const response =
        pending === "create"
          ? await devRelease(
              target,
              version,
              migration,
              seed.trim() ? seed : undefined,
              current.version,
            )
          : await devRollback(target, destination, current.version);
      if (response.stale) {
        return;
      }
      if (!response.success) {
        setFeedback({
          error: true,
          message: response.error || "Version change failed.",
        });
        return;
      }
      setFeedback({
        error: false,
        message:
          pending === "create"
            ? "Created development version " + version + "."
            : "Rolled back to " + destination + ".",
      });
      setDestination("");
      if (pending === "create") {
        setVersion("");
        setMigration("");
        setSeed("");
      }
    } finally {
      setReview(undefined);
      await history.reload();
      setBusy(false);
    }
  };

  return (
    <section className="release-tools">
      <div className="release-heading">
        <h2>{label}</h2>
        {current && !history.error && (
          <span>
            Active · {current.version} · {current.mode}
          </span>
        )}
        <button
          disabled={busy || history.isLoading}
          onClick={() => {
            setReview(undefined);
            void history.reload();
          }}
        >
          Refresh
        </button>
      </div>
      {history.error ? (
        <p role="alert">{history.error}</p>
      ) : !current ? (
        <p role="status">
          {history.isLoading
            ? "Reading versions…"
            : "No release history available."}
        </p>
      ) : (
        <>
          {feedback && (
            <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>
          )}
          <div className="release-layout">
            <div className="release-editor">
              {current.mode === "dev" && (
                <section className="release-editor">
                  <h3>Roll back</h3>
                  <div className="release-actions">
                    <select
                      value={canRollback ? destination : ""}
                      aria-label="Rollback target"
                      disabled={busy || !!pending}
                      onChange={(event) => {
                        setDestination(event.target.value);
                        setFeedback(undefined);
                      }}
                    >
                      <option value="">Select a version…</option>
                      {targets.map((entry) => (
                        <option key={entry.version} value={entry.version}>
                          {entry.version} · {entry.mode}
                        </option>
                      ))}
                    </select>
                    <button
                      disabled={!canRollback || !ready || !!pending}
                      onClick={() => {
                        setFeedback(undefined);
                        setReview({
                          action: "rollback",
                          from: current.version,
                        });
                      }}
                    >
                      Review rollback
                    </button>
                  </div>
                  {pending === "rollback" && canRollback && (
                    <div className="release-confirm">
                      <p>
                        Switch {label} to {destination}? This permanently
                        deletes all data in {removed.join(", ")}.
                      </p>
                      <div className="release-actions">
                        <button
                          className="release-danger"
                          disabled={!ready}
                          onClick={confirm}
                        >
                          {busy ? "Rolling back…" : "Confirm rollback"}
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => setReview(undefined)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}
              <h3>New development version</h3>
              <p>
                Apply SQL to a copy and switch the app to it. Roll back to the
                last release before shipping a new version.
              </p>
              <fieldset
                disabled={busy || !!pending}
                onChange={() => setFeedback(undefined)}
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
              {pending === "create" ? (
                <div className="release-confirm">
                  <p>
                    Create {version} from {current.version}? The app will read
                    and write the new copy of {label}, including after
                    reopening.
                  </p>
                  <div className="release-actions">
                    <button
                      className="release-primary"
                      disabled={!ready}
                      onClick={confirm}
                    >
                      {busy ? "Creating…" : "Create and switch"}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => setReview(undefined)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="release-actions">
                  <button
                    className="release-primary"
                    disabled={!ready || !canCreate || !!pending}
                    onClick={() => {
                      setFeedback(undefined);
                      setReview({ action: "create", from: current.version });
                    }}
                  >
                    Review changes
                  </button>
                </div>
              )}
            </div>
            <History entries={history.data} />
          </div>
        </>
      )}
    </section>
  );
};
