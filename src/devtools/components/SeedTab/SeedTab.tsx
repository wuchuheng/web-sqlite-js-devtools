import { useState } from "react";
import { useDatabases } from "@/devtools/contexts/DatabaseRefreshContext";
import { useDatabaseRevision } from "@/devtools/hooks/useDatabaseRevision";
import { useInspectedWindowRequest } from "@/devtools/hooks/useInspectedWindowRequest";
import {
  getDatabaseInfo,
  previewSeed,
} from "@/devtools/services/databaseService";
import { UpgradeNotice } from "../MigrationTab/UpgradeNotice";
import "../MigrationTab/release-tools.css";

export const SeedTab = ({
  onBusyChange,
}: {
  onBusyChange?: (busy: boolean) => void;
}) => {
  const { target } = useDatabases();
  const [sql, setSql] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ error?: string; revision: number }>();
  const revision = useDatabaseRevision(target);
  const info = useInspectedWindowRequest(
    () => getDatabaseInfo(target, { requireSeedPreview: true }),
    [target?.instanceId, revision],
    null,
    { enabled: !!target },
  );

  if (!target) {
    return null;
  }
  if (info.unsupported) {
    return (
      <section className="release-editor">
        <UpgradeNotice feature="seed preview" />
      </section>
    );
  }
  if (info.error) {
    return (
      <section className="release-editor">
        <div className="release-actions">
          <p role="alert">{info.error}</p>
          <button onClick={info.reload}>Retry</button>
        </div>
      </section>
    );
  }
  if (!info.data) {
    return (
      <p className="release-editor" role="status">
        Checking seed preview…
      </p>
    );
  }
  const ready = !info.isLoading && !busy && !!sql.trim();
  const run = async () => {
    if (!ready) {
      return;
    }
    setBusy(true);
    onBusyChange?.(true);
    setResult(undefined);
    try {
      const response = await previewSeed(target, sql);
      if (response.unsupported) {
        await info.reload();
      } else if (!response.stale) {
        setResult({
          revision,
          error: response.success
            ? undefined
            : response.error || "Seed preview failed.",
        });
      }
    } catch (failure) {
      setResult({ revision, error: String(failure) });
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  return (
    <section className="release-editor">
      <h3>Preview seed data</h3>
      <p>
        Test SQL on a temporary in-memory copy of the active database. This
        skips the migration draft. The copy is discarded after each run. The app
        keeps its data and active version.
      </p>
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
