import { useDatabases } from "@/devtools/contexts/DatabaseRefreshContext";
import { useDatabaseRevision } from "@/devtools/hooks/useDatabaseRevision";
import { useInspectedWindowRequest } from "@/devtools/hooks/useInspectedWindowRequest";
import {
  getDatabaseInfo,
  getTableList,
} from "@/devtools/services/databaseService";
import { databaseLabel } from "@/devtools/utils/databaseNames";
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

  if (!target) {
    return null;
  }
  const db = info.data;
  return (
    <section className="release-tools">
      <div className="release-heading">
        <h2>{databaseLabel(target)}</h2>
        <button
          disabled={info.isLoading || tables.isLoading}
          onClick={() => {
            void info.reload();
            void tables.reload();
          }}
        >
          Refresh
        </button>
      </div>
      {info.error ? (
        <p role="alert">{info.error}</p>
      ) : db ? (
        <dl className="release-info">
          <dt>Active version</dt>
          <dd>
            {db.version} · {db.mode}
          </dd>
          <dt>web-sqlite-js</dt>
          <dd>{db.libraryVersion}</dd>
          <dt>SQLite</dt>
          <dd>{db.sqliteVersion}</dd>
          <dt>OPFS file</dt>
          <dd>
            /{db.filename}/{db.version}
            {db.mode === "dev" ? ".dev" : ""}.sqlite3
          </dd>
        </dl>
      ) : (
        <p role="status">Reading database details…</p>
      )}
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
