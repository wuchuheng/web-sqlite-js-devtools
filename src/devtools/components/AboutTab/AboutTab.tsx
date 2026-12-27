import { useDatabases } from "@/devtools/contexts/DatabaseRefreshContext";
import { useDatabaseRevision } from "@/devtools/hooks/useDatabaseRevision";
import { useInspectedWindowRequest } from "@/devtools/hooks/useInspectedWindowRequest";
import {
  getDatabaseInfo,
  getStorage,
  getTableList,
} from "@/devtools/services/databaseService";
import { databaseLabel } from "@/devtools/utils/databaseNames";
import { UpgradeNotice } from "../MigrationTab/UpgradeNotice";
import "../MigrationTab/release-tools.css";

export const AboutTab = () => {
  const { target } = useDatabases();
  const revision = useDatabaseRevision(target);
  const info = useInspectedWindowRequest(
    () => getDatabaseInfo(target),
    [target?.instanceId, revision],
    null,
    { enabled: !!target },
  );
  const tables = useInspectedWindowRequest(
    () => getTableList(target),
    [target?.instanceId, revision],
    [],
    { enabled: !!target },
  );
  const storage = useInspectedWindowRequest(
    () => getStorage(target),
    [target?.instanceId, revision],
    null,
    { enabled: !!target },
  );

  if (!target) {
    return null;
  }
  const db = info.data;
  return (
    <section className="release-tools">
      <div className="release-heading">
        <h2>{databaseLabel(target)}</h2>
        <button
          disabled={info.isLoading || tables.isLoading || storage.isLoading}
          onClick={() => {
            if (!info.unsupported) {
              void info.reload();
            }
            void tables.reload();
            void storage.reload();
          }}
        >
          Refresh
        </button>
      </div>
      {info.unsupported ? (
        <UpgradeNotice feature="database details" />
      ) : info.error ? (
        <p role="alert">{info.error}</p>
      ) : !db ? (
        <p role="status">Reading database details…</p>
      ) : null}
      <dl className="release-info">
        {db && !info.error && (
          <>
            <dt>Active version</dt>
            <dd>
              {db.version} · {db.mode}
            </dd>
            <dt>web-sqlite-js</dt>
            <dd>{db.libraryVersion}</dd>
            <dt>SQLite</dt>
            <dd>{db.sqliteVersion}</dd>
          </>
        )}
        <dt>OPFS file</dt>
        <dd>
          {storage.error
            || (storage.data
              ? `/${storage.data.directory}/${storage.data.activeFile}`
              : "Locating the active file…")}
        </dd>
        <dt>Web SQLite DevTools</dt>
        <dd>{chrome.runtime.getManifest().version_name}</dd>
        <dt>Extension license</dt>
        <dd>
          <a
            href="https://github.com/wuchuheng/web-sqlite-js-devtools/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            MIT + NO CLAUDE (MITNC-1.0)
          </a>
        </dd>
      </dl>
      {tables.error ? (
        <p role="alert">{tables.error}</p>
      ) : (
        <div>
          <h3>Tables · {tables.data.length}</h3>
          <ul className="release-tables">
            {tables.data.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
          {!tables.isLoading && !tables.data.length && (
            <p>No tables in this version.</p>
          )}
        </div>
      )}
    </section>
  );
};
