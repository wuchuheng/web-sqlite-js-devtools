import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  FiDatabase,
  FiFolder,
  FiRefreshCw,
  FiSidebar,
  FiCommand,
} from "react-icons/fi";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { databaseId, databaseLabel } from "../../utils/databaseNames";
import { useExplorer } from "../TablesTab/ExplorerContext";
import { objectKey, objectPath } from "../TablesTab/explorer";
import { ResizeHandle } from "../Shared";
import { DatabaseList, categories } from "./DatabaseList";

interface SidebarProps {
  isCollapsed: boolean;
  onToggle: () => void;
  onHelp: () => void;
}

export const Sidebar = ({ isCollapsed, onToggle, onHelp }: SidebarProps) => {
  const { state, target } = useDatabases();
  const { objects, selected, open, refresh } = useExplorer();
  const [width, setWidth] = useState(224);
  const navigate = useNavigate();
  const help = (
    <button
      type="button"
      className="db-icon"
      title="Keyboard shortcuts (Ctrl+/)"
      aria-label="Keyboard shortcuts"
      onClick={onHelp}
    >
      <FiCommand />
    </button>
  );
  const toggle = (
    <button
      type="button"
      className="db-icon db-toggle"
      title="Toggle sidebar (Ctrl+B)"
      aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
      onClick={onToggle}
    >
      <FiSidebar />
    </button>
  );
  return (
    <>
      <aside className="db-sidebar" style={{ width }}>
        <div className="db-title">
          <Link to="/openedDB">
            <img width="21" height="21" alt="" src="/img/logo.svg" /> Web SQLite
          </Link>
          <span className="db-beta">Beta</span>
          {toggle}
        </div>
        <div className="db-tree-title">
          <Link to="/openedDB">
            Databases <span>{state?.databases.length ?? 0}</span>
          </Link>
          {target && (
            <button
              type="button"
              className="db-icon"
              title="Refresh structure and rows"
              aria-label="Refresh structure and rows"
              onClick={refresh}
            >
              <FiRefreshCw />
            </button>
          )}
        </div>
        <DatabaseList />
        <footer className="db-tools">
          <NavLink to="/opfs" title="Origin private file system">
            <FiFolder /> OPFS
          </NavLink>
          {help}
        </footer>
        <ResizeHandle
          position="right"
          currentWidth={width}
          minWidth={182}
          maxWidth={380}
          onDrag={(dx) => setWidth((w) => w + dx)}
        />
      </aside>
      <nav className="db-pickers" aria-label="Browse databases">
        {toggle}
        <Link
          to="/openedDB"
          className="db-icon"
          title="All databases"
          aria-label="All databases"
        >
          <FiDatabase />
        </Link>
        <select
          aria-label="Database"
          value={target ? databaseId(target) : ""}
          onChange={(e) =>
            navigate(e.target.value ? objectPath(e.target.value) : "/openedDB")
          }
        >
          <option value="">Databases</option>
          {state?.databases.map((db) => (
            <option key={databaseId(db)} value={databaseId(db)}>
              {databaseLabel(db)}
            </option>
          ))}
        </select>
        {target && (
          <select
            aria-label="Database object"
            value={selected ? objectKey(selected) : ""}
            onChange={(e) => {
              const item = objects.find(
                (obj) => objectKey(obj) === e.target.value,
              );
              if (item) {
                open(item);
              } else {
                navigate(objectPath(databaseId(target)));
              }
            }}
          >
            <option value="">Objects</option>
            {categories.map(({ type, label }) => (
              <optgroup key={type} label={label}>
                {objects
                  .filter((obj) => obj.type === type)
                  .map((item) => (
                    <option key={objectKey(item)} value={objectKey(item)}>
                      {item.name || '""'}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        )}
        <NavLink className="db-icon" aria-label="OPFS" title="OPFS" to="/opfs">
          <FiFolder />
        </NavLink>
        {help}
      </nav>
    </>
  );
};
