import { Link } from "react-router-dom";
import { FiEye, FiGrid, FiList, FiZap } from "react-icons/fi";
import { CatalogPage } from "../Shared/CatalogPage";
import {
  objectKey,
  objectPath,
  type SchemaObject,
} from "../TablesTab/explorer";

export const categories = [
  { type: "table", label: "Tables", icon: FiGrid },
  { type: "view", label: "Views", icon: FiEye },
  { type: "index", label: "Indexes", icon: FiList },
  { type: "trigger", label: "Triggers", icon: FiZap },
] as const;

interface ObjectTreeProps {
  id: string;
  objects: SchemaObject[];
  selected?: SchemaObject;
  counts?: Record<string, number>;
  search: string;
  loading: boolean;
}

export function ObjectTree({
  id,
  objects,
  selected,
  counts,
  search,
  loading,
}: ObjectTreeProps) {
  const filter = search.toLowerCase();
  const matches = filter
    ? objects.filter((item) => item.name.toLowerCase().includes(filter))
    : objects;
  if (!matches.length) {
    return (
      <div className="db-tree-hint">
        {loading ? "Reading schema…" : search ? "No matches" : "No objects"}
      </div>
    );
  }

  return categories.map(({ type, label, icon: Icon }) => {
    const items = matches.filter((item) => item.type === type);
    if (!items.length) {
      return null;
    }
    return (
      <details key={type} open>
        <summary>
          {label} <span>{items.length}</span>
        </summary>
        <CatalogPage
          key={filter}
          label={label}
          items={items}
          selected={selected}
        >
          {(item) => {
            const key = objectKey(item);
            const count = type === "table" ? counts?.[item.name] : undefined;
            return (
              <Link
                className="db-object"
                key={key}
                title={item.name}
                aria-current={item === selected ? "page" : undefined}
                to={objectPath(id, key)}
              >
                <Icon />
                <span>{item.name || '""'}</span>
                {typeof count === "number" && <code>{count}</code>}
              </Link>
            );
          }}
        </CatalogPage>
      </details>
    );
  });
}
