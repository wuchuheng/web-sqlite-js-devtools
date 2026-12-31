import { useState } from "react";
import { ObjectActions } from "./ObjectActions";
import { Link } from "react-router-dom";
import { FiEye, FiGrid, FiList, FiMoreHorizontal, FiZap } from "react-icons/fi";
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
  const [menu, setMenu] = useState<{
    item: SchemaObject;
    x: number;
    y: number;
    button: HTMLButtonElement;
  }>();
  const filter = search.toLowerCase();
  const matches = filter
    ? objects.filter((item) => item.name.toLowerCase().includes(filter))
    : objects;
  const current =
    menu
    && matches.find(
      (item) =>
        item.type === menu.item.type
        && item.name === menu.item.name
        && item.sql === menu.item.sql
        && item.indirect === menu.item.indirect,
    );
  if (menu && !current) {
    setMenu(undefined);
  }
  if (!matches.length) {
    return (
      <div className="db-tree-hint">
        {loading ? "Reading schema…" : search ? "No matches" : "No objects"}
      </div>
    );
  }

  return (
    <>
      {categories.map(({ type, label, icon: Icon }) => {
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
                const count =
                  type === "table" ? counts?.[item.name] : undefined;
                return (
                  <div
                    key={key}
                    className="db-object-row"
                    onContextMenu={(event) => {
                      event.preventDefault();
                      const button =
                        event.currentTarget.querySelector("button")!;
                      setMenu({
                        item,
                        button,
                        x: event.clientX,
                        y: event.clientY,
                      });
                    }}
                  >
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
                    <button
                      className="db-icon db-more"
                      aria-haspopup="dialog"
                      title="More actions"
                      aria-label={"More actions for " + item.name}
                      onClick={(e) => {
                        const button = e.currentTarget;
                        const { left, bottom } = button.getBoundingClientRect();
                        setMenu({ item, button, x: left, y: bottom });
                      }}
                    >
                      <FiMoreHorizontal />
                    </button>
                  </div>
                );
              }}
            </CatalogPage>
          </details>
        );
      })}
      {menu && current && (
        <ObjectActions
          id={id}
          {...menu}
          item={current}
          close={() => {
            setMenu(undefined);
            menu.button.focus();
          }}
        />
      )}
    </>
  );
}
