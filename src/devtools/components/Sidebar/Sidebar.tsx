import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiDatabase,
  FiRefreshCw,
  FiSearch,
  FiSettings,
  FiSidebar,
} from "react-icons/fi";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import {
  databaseId,
  databaseLabel,
  databaseTooltip,
} from "../../utils/databaseNames";
import { useExplorer } from "../TablesTab/ExplorerContext";
import { objectKey, objectPath } from "../TablesTab/explorer";
import { ResizeHandle } from "../Shared";
import { DatabaseList } from "./DatabaseList";
import { categories } from "./ObjectTree";
import { ThemeToggle, type ThemeControl } from "./ThemeToggle";
import "../Shared/CatalogPage.css";
import "./Sidebar.css";

interface SidebarProps extends ThemeControl {
  isCollapsed: boolean;
  onToggle: () => void;
  onHelp: () => void;
}

export const Sidebar = ({
  isCollapsed,
  onToggle,
  onHelp,
  dark,
  onThemeToggle,
}: SidebarProps) => {
  const { state, target } = useDatabases();
  const { objects, selected, open, refresh, editing } = useExplorer();
  const [width, setWidth] = useState(216);
  const [manual, setManual] = useState(0);
  const [search, setSearch] = useState<string | null>(null);
  const [narrow, setNarrow] = useState(false);
  const collapse = useRef<HTMLButtonElement>(null);
  const expand = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  useLayoutEffect(() => {
    const desktop = window.matchMedia("(min-width: 741px)");
    const update = () => setNarrow(!desktop.matches);
    update();
    desktop.addEventListener("change", update);
    return () => desktop.removeEventListener("change", update);
  }, []);
  useLayoutEffect(() => {
    const previous = isCollapsed ? collapse : expand;
    const next = isCollapsed ? expand : collapse;
    if (document.activeElement === previous.current) {
      next.current?.focus({ preventScroll: true });
    }
  }, [isCollapsed]);

  const toggle = (inside: boolean) => (
    <button
      ref={inside ? collapse : expand}
      type="button"
      className="db-icon db-toggle"
      title="Toggle sidebar (Ctrl+B)"
      aria-label={inside ? "Collapse sidebar" : "Expand sidebar"}
      aria-expanded={!isCollapsed}
      onClick={onToggle}
    >
      <FiSidebar />
    </button>
  );
  return (
    <>
      <aside
        className="db-sidebar"
        style={{ "--sidebar-width": width + "px" } as CSSProperties}
      >
        <div className="db-title">
          <Link to="/openedDB">
            <img width="26" height="26" alt="" src="./img/logo.svg" /> Web
            SQLite
          </Link>
          {toggle(true)}
        </div>
        <div className="db-tree-title">
          <Link to="/openedDB">Databases</Link>
          {!!state?.databases.length && (
            <div className="db-tree-actions">
              <button
                type="button"
                className="db-icon"
                title="Find objects in expanded databases"
                aria-label="Find objects"
                aria-expanded={search !== null}
                onClick={() => setSearch(search === null ? "" : null)}
              >
                <FiSearch />
              </button>
              <button
                type="button"
                className="db-icon"
                title="Refresh structure and rows"
                aria-label="Refresh structure and rows"
                disabled={editing}
                onClick={() => {
                  setManual((value) => value + 1);
                  refresh();
                }}
              >
                <FiRefreshCw />
              </button>
            </div>
          )}
          <span>{state?.databases.length ?? 0}</span>
        </div>
        {search !== null && (
          <label className="db-search">
            <FiSearch />
            <input
              autoFocus
              aria-label="Find objects"
              type="search"
              placeholder="Find objects"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearch(null);
                }
              }}
            />
          </label>
        )}
        <DatabaseList search={search ?? ""} manual={manual} />
        <footer className="db-tools">
          <button
            type="button"
            title="Settings (Ctrl+/)"
            aria-label="Settings"
            onClick={onHelp}
          >
            <FiSettings /> Settings <kbd>Ctrl + /</kbd>
          </button>
          <ThemeToggle dark={dark} onThemeToggle={onThemeToggle} />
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
        {toggle(false)}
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
          title={target && databaseTooltip(target)}
          value={target ? databaseId(target) : ""}
          onChange={(e) =>
            navigate(e.target.value ? objectPath(e.target.value) : "/openedDB")
          }
        >
          <option value="">Databases</option>
          {state?.databases.map((db) => (
            <option
              key={databaseId(db)}
              value={databaseId(db)}
              title={databaseTooltip(db)}
            >
              {databaseLabel(db)}
            </option>
          ))}
        </select>
        {target && (narrow || isCollapsed) && (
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
        <button
          type="button"
          className="db-icon"
          title="Settings (Ctrl+/)"
          aria-label="Settings"
          onClick={onHelp}
        >
          <FiSettings />
        </button>
      </nav>
    </>
  );
};
