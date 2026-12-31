import { ActionMenu } from "../Sidebar/ActionMenu";
import { RunFile } from "../QueryTab/RunFile";
import { copyText } from "../TablesTab/SchemaDDLView";
import { useEffect, useState } from "react";
import {
  useNavigate,
  NavLink,
  Outlet,
  useParams,
  useMatch,
  Link,
} from "react-router-dom";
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
import {
  databaseName,
  databaseLabel,
  databaseTooltip,
} from "../../utils/databaseNames";
import { DatabaseExport } from "./DatabaseExport";
import { observeMigration } from "../../services/inspectionSession";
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
  const { target, unavailable, error, retry, state, queryRunning } =
    useDatabases();
  const {
    info,
    databaseMenu,
    setDatabaseMenu,
    editing: rowEditing,
    refresh,
  } = useExplorer();
  const navigate = useNavigate();
  const closeMenu = () => setDatabaseMenu(undefined);
  const [copied, setCopied] = useState("");
  useEffect(() => setCopied(""), [databaseMenu]);
  const current = info.error ? null : info.data;
  const missingVersion =
    current || info.unsupported || info.error ? "Unavailable" : "…";
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    if (target && current) {
      observeMigration(target, current.version, current.mode);
    }
  }, [target, current]);
  function download() {
    closeMenu();
    setExporting(true);
  }
  const editing = useMatch("/openedDB/:targetId/query");
  return (
    <section className="db-session">
      {target && (
        <>
          {databaseMenu?.id === targetId && (
            <ActionMenu
              x={databaseMenu.x}
              y={databaseMenu.y}
              label={"Database actions for " + databaseLabel(target)}
              close={closeMenu}
            >
              <button
                disabled={queryRunning}
                onClick={() => {
                  closeMenu();
                  if (!editing) {
                    navigate("/openedDB/" + targetId + "/query");
                  }
                }}
              >
                Open Query
              </button>
              <RunFile
                disabled={queryRunning || rowEditing}
                onClose={closeMenu}
              />
              <hr />
              <button
                onClick={async () =>
                  setCopied(await copyText(databaseName(target)))
                }
              >
                Copy Database Name
              </button>
              <button onClick={download}>Export Database…</button>
              <hr />
              <button
                disabled={rowEditing}
                onClick={() => {
                  closeMenu();
                  refresh();
                }}
              >
                Refresh Database
              </button>
              <small role="status">{copied}</small>
            </ActionMenu>
          )}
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
              onClick={download}
              title="Export the current database"
            >
              <FiDownload /> Export
            </button>
          </header>
          {exporting && (
            <DatabaseExport target={target} close={() => setExporting(false)} />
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
