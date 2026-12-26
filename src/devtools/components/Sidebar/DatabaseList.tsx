import { useState } from "react";
import { Link } from "react-router-dom";
import {
  FiChevronDown,
  FiChevronRight,
  FiDatabase,
  FiEye,
  FiGrid,
  FiList,
  FiSearch,
  FiZap,
} from "react-icons/fi";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { databaseId, databaseLabel } from "../../utils/databaseNames";
import { useExplorer } from "../TablesTab/ExplorerContext";
import { objectKey, objectPath } from "../TablesTab/explorer";

export const categories = [
  { type: "table", label: "Tables", icon: FiGrid },
  { type: "view", label: "Views", icon: FiEye },
  { type: "index", label: "Indexes", icon: FiList },
  { type: "trigger", label: "Triggers", icon: FiZap },
] as const;

function ObjectTree() {
  const { objects, selected, loading, error, open, refresh } = useExplorer();
  const [search, setSearch] = useState("");
  const matches = objects.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase()),
  );
  if (error) {
    return (
      <div role="alert" className="db-alert">
        {error}{" "}
        <button type="button" onClick={refresh}>
          Retry
        </button>
      </div>
    );
  }
  return (
    <div className="db-tree">
      <label className="db-search">
        <FiSearch />
        <input
          aria-label="Find objects"
          type="search"
          placeholder="Find objects"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      {categories.map(({ type, label, icon: Icon }) => {
        const items = matches.filter((item) => item.type === type);
        if (!items.length) {
          return null;
        }
        return (
          <details key={type} open>
            <summary>
              {label}
              <span>{items.length}</span>
            </summary>
            {items.map((item) => (
              <button
                type="button"
                className="db-object"
                key={objectKey(item)}
                title={item.name}
                aria-current={item === selected ? "page" : undefined}
                onClick={() => open(item)}
              >
                <Icon />
                <span>{item.name || '""'}</span>
              </button>
            ))}
          </details>
        );
      })}
      {!matches.length && (
        <div className="db-tree-hint">
          {loading ? "Reading schema…" : search ? "No matches" : "No objects"}
        </div>
      )}
    </div>
  );
}

export const DatabaseList = () => {
  const { state, target } = useDatabases();
  const [folded, setFolded] = useState("");
  return (
    <nav className="db-list" aria-label="Database tree">
      {state?.databases.map((db) => {
        const id = databaseId(db);
        const active = db === target;
        const expanded = active && folded !== id;
        return (
          <div key={id}>
            <Link
              to={objectPath(id)}
              className="db-branch"
              title={databaseLabel(db)}
              aria-expanded={expanded}
              aria-current={active ? "true" : undefined}
              onClick={(e) => {
                if (active) {
                  e.preventDefault();
                }
                setFolded(expanded ? id : "");
              }}
            >
              {expanded ? <FiChevronDown /> : <FiChevronRight />}
              <FiDatabase />
              <span>{databaseLabel(db)}</span>
            </Link>
            {expanded && <ObjectTree />}
          </div>
        );
      })}
      {state?.status === "ready" && (
        <div className="db-tree-hint">No open databases</div>
      )}
      {state?.status === "absent" && (
        <div className="db-tree-hint">Waiting for Web SQLite</div>
      )}
      {state?.docs
        .filter((doc) => doc.status === "error")
        .map((doc) => (
          <div role="alert" key={doc.documentId} className="db-alert">
            Frame {doc.frameId} · {doc.error || "Inspection failed"}
          </div>
        ))}
    </nav>
  );
};
