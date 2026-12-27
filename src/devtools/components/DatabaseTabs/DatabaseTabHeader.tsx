import { useEffect, useState } from "react";
import { NavLink, Outlet, useParams, useMatch, Link } from "react-router-dom";
import {
  FiGrid,
  FiTerminal,
  FiActivity,
  FiGitBranch,
  FiPackage,
  FiInfo,
  FiFolder,
} from "react-icons/fi";
import { OpenedDBList } from "../OpenedDBList";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { databaseLabel } from "../../utils/databaseNames";
import { useExplorer } from "../TablesTab/ExplorerContext";
import { objectKey, objectPath } from "../TablesTab/explorer";

const tabs = [
  ["tables", "Tables", FiGrid],
  ["query", "Query", FiTerminal],
  ["logs", "Log", FiActivity],
  ["migration", "Migration", FiGitBranch],
  ["seed", "Seed", FiPackage],
  ["about", "About", FiInfo],
  ["opfs", "OPFS", FiFolder],
] as const;

export const DatabaseTabHeader = ({ targetId }: { targetId: string }) => {
  const { target } = useDatabases();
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
      {target && (
        <span className="db-current" title={databaseLabel(target)}>
          {databaseLabel(target)}
        </span>
      )}
    </header>
  );
};

export const DatabaseTabs = () => {
  const { targetId } = useParams();
  const { target, unavailable, error, retry, state } = useDatabases();
  const editing = useMatch("/openedDB/:targetId/query");
  return (
    <section className="db-session">
      {target && targetId && <DatabaseTabHeader targetId={targetId} />}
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
        ) : state?.databases.length ? (
          <OpenedDBList />
        ) : null}
      </div>
    </section>
  );
};
