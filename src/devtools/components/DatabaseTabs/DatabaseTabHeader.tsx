import { useEffect, useState } from "react";
import { NavLink, Outlet, useParams, useMatch, Link } from "react-router-dom";
import {
  FiGrid,
  FiTerminal,
  FiActivity,
  FiGitBranch,
  FiDownload,
  FiFolder,
} from "react-icons/fi";
import { OpenedDBList } from "../OpenedDBList";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { databaseLabel, databaseTooltip } from "../../utils/databaseNames";
import { getDatabaseInfo, exportCurrent } from "../../services/databaseService";
import { observeMigration } from "../../services/inspectionSession";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import { useExplorer } from "../TablesTab/ExplorerContext";
import { objectKey, objectPath } from "../TablesTab/explorer";

const tabs = [
  ["tables", "Tables", FiGrid],
  ["query", "Query", FiTerminal],
  ["logs", "Log", FiActivity],
  ["migration", "Migrations", FiGitBranch],
  ["opfs", "OPFS", FiFolder],
] as const;

export const DatabaseTabHeader = ({ targetId }: { targetId: string }) => {
  const { selected, opened } = useExplorer();
  const [lastKey, setLastKey] = useState("");
  const browsing = useMatch("/openedDB/:targetId/tables/*");
  useEffect(() => {
    if (selected) {
      setLastKey(objectKey(selected));
    }
  }, [selected]);
  const last = browsing
    ? selected
    : (opened.find((item) => objectKey(item) === lastKey) ?? opened.at(-1));
  return (
    <header className="db-tabs">
      <nav aria-label="Database tools">
        {tabs.map(([path, label, Icon]) => (
          <NavLink
            key={path}
            to={
              path === "tables"
                ? objectPath(targetId, last ? objectKey(last) : "")
                : `/openedDB/${targetId}/${path}`
            }
            className={({ isActive }) => (isActive ? "is-current" : "")}
          >
            <Icon />
            {label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
};

export const DatabaseTabs = () => {
  const { targetId } = useParams();
  return <Session key={targetId} targetId={targetId!} />;
};

function Session({ targetId }: { targetId: string }) {
  const { target, unavailable, error, retry, state } = useDatabases();
  const { liveRevision } = useExplorer();
  const info = useInspectedWindowRequest(
    () => getDatabaseInfo(target),
    [targetId, liveRevision],
    null,
    { enabled: !!target },
  );
  const current = info.error ? null : info.data;
  const missingVersion =
    current || info.unsupported || info.error ? "Unavailable" : "…";
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  useEffect(() => {
    if (target && current) {
      observeMigration(target, current.version, current.mode);
    }
  }, [target, current]);
  async function download() {
    if (!target || saving) {
      return;
    }
    setSaving(true);
    setFailure("");
    try {
      const result = await exportCurrent(target);
      if (!result.success) {
        setFailure(result.error || "Export failed.");
      }
    } catch (error) {
      setFailure(String(error));
    } finally {
      setSaving(false);
    }
  }
  const editing = useMatch("/openedDB/:targetId/query");
  return (
    <section className="db-session">
      {target && (
        <>
          <header className="db-masthead">
            <strong title={databaseTooltip(target)}>
              {databaseLabel(target)}
            </strong>
            <div className="db-migration">
              <span>Current migration</span>
              {current ? (
                <>
                  <code title={`Current migration · ${current.version}`}>
                    {current.version}
                  </code>
                  <b data-mode={current.mode}>
                    {current.mode === "dev"
                      ? "Dev"
                      : current.version === "0.0.0"
                        ? "Default"
                        : "Release"}
                  </b>
                </>
              ) : (
                <span>{missingVersion}</span>
              )}
            </div>
            <div className="db-runtime">
              <span title="Library used by this connection">
                web-sqlite-js{" "}
                <code data-version="library">
                  {current?.libraryVersion ?? missingVersion}
                </code>
              </span>
              <span title="SQLite engine used by this connection">
                SQLite{" "}
                <code data-version="sqlite">
                  {current?.sqliteVersion ?? missingVersion}
                </code>
                <span className="db-storage"> · OPFS</span>
              </span>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={download}
              title="Export the current SQLite file"
            >
              <FiDownload /> {saving ? "Saving…" : "Export"}
            </button>
          </header>
          {failure && (
            <div className="db-alert" role="alert">
              {failure}
              <button onClick={() => setFailure("")}>Dismiss</button>
            </div>
          )}
          {info.error && (
            <div className="db-alert" role="alert">
              {info.error}
              <button onClick={info.reload}>Retry</button>
            </div>
          )}
          <DatabaseTabHeader targetId={targetId} />
        </>
      )}
      {!target && (
        <div role={error ? "alert" : "status"} className="db-alert">
          {error || unavailable || "Connecting to the inspected page…"}
          {state && (editing || !state.databases.length) && (
            <Link to="/openedDB">Open databases</Link>
          )}
          {(error || state?.status === "detached") && (
            <button type="button" onClick={retry}>
              Retry
            </button>
          )}
        </div>
      )}
      <div className="db-viewport">
        {target || editing ? (
          <Outlet key={targetId} />
        ) : state?.databases.length || state?.status === "ready" ? (
          <OpenedDBList />
        ) : null}
      </div>
    </section>
  );
}
