import { useState } from "react";
import { useDatabases } from "@/devtools/contexts/DatabaseRefreshContext";
import { useDatabaseRevision } from "@/devtools/hooks/useDatabaseRevision";
import { useInspectedWindowRequest } from "@/devtools/hooks/useInspectedWindowRequest";
import {
  getDatabaseInfo,
  previewSeed,
} from "@/devtools/services/databaseService";
import { databaseLabel } from "@/devtools/utils/databaseNames";
import "../MigrationTab/release-tools.css";

export const SeedTab = () => {
  const { target } = useDatabases();
  const [sql, setSql] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ error?: string; revision: number }>();
  const revision = useDatabaseRevision(target);
  const info = useInspectedWindowRequest(
    () => getDatabaseInfo(target),
    [target?.instanceId, revision],
    null,
    { enabled: !!target },
  );

  if (!target) {
    return null;
  }
  const ready =
    !!info.data && !info.error && !info.isLoading && !busy && !!sql.trim();
  const run = async () => {
    if (!ready) {
      return;
    }
    setBusy(true);
    setResult(undefined);
    const response = await previewSeed(target, sql);
    setBusy(false);
    if (!response.stale) {
      setResult({
        revision,
        error: response.success
          ? undefined
          : response.error || "Seed preview failed.",
      });
    }
  };

  return (
    <section className="release-tools">
      <div className="release-heading">
        <h2>Preview seed data</h2>
        {info.data && !info.error && (
          <span>
            {databaseLabel(target)} · {info.data.version} · {info.data.mode}
          </span>
        )}
      </div>
      <p>
        Test SQL on a temporary in-memory copy of the active database. The copy
        is discarded after each run. The app keeps its data and active version.
      </p>
      {info.error && (
        <div className="release-actions">
          <p role="alert">{info.error}</p>
          <button onClick={info.reload}>Retry</button>
        </div>
      )}
      <label>
        Seed SQL
        <textarea
          spellCheck={false}
          placeholder="INSERT INTO notes (body) VALUES ('Example');"
          rows={9}
          disabled={busy}
          value={sql}
          onChange={(event) => {
            setSql(event.target.value);
            setResult(undefined);
          }}
        />
      </label>
      <p>
        External databases, VACUUM INTO and PRAGMA statements are blocked during
        preview.
      </p>
      <div className="release-actions">
        <button className="release-primary" disabled={!ready} onClick={run}>
          {busy ? "Running…" : "Preview seed"}
        </button>
        {result
          && (result.error ? (
            <p role="alert">{result.error}</p>
          ) : (
            <p role="status">
              Preview succeeded. The temporary copy was discarded.
              {result.revision !== revision
                && " The database has changed since this run."}
            </p>
          ))}
      </div>
    </section>
  );
};
