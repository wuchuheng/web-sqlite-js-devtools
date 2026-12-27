import { Outlet, useParams } from "react-router-dom";
import { FiRefreshCw } from "react-icons/fi";
import { SqlText } from "../../utils/sqlHighlighter";
import { useExplorer } from "./ExplorerContext";
import { OpenedTableTabs } from "./OpenedTableTabs";
import { categories } from "../Sidebar/DatabaseList";
import { objectKey } from "./explorer";

export const TablesTab = () => {
  const { tableName } = useParams();
  const { opened, objects, loading, error, refresh, open, selected } =
    useExplorer();
  const missing = tableName && !selected && !loading;
  return (
    <div className="db-tables">
      {!!opened.length && <OpenedTableTabs />}
      {error ? (
        <div role="alert" className="db-alert">
          {error}
          <button onClick={refresh}>Retry</button>
        </div>
      ) : selected ? (
        <Outlet key={objectKey(selected)} />
      ) : (
        <div className="db-inventory">
          {missing && (
            <div className="db-alert" role="status">
              This object is no longer available. Choose another object.
            </div>
          )}
          <header>
            <h2>Database objects</h2>
            <button
              className="db-icon"
              title="Refresh objects"
              aria-label="Refresh objects"
              onClick={refresh}
            >
              <FiRefreshCw />
            </button>
          </header>
          {!objects.length && (
            <p role="status">
              {loading
                ? "Reading schema…"
                : "No tables, views, indexes or triggers yet."}
            </p>
          )}
          {categories.map(({ type, icon: Icon, label }) => {
            const group = objects.filter((item) => item.type === type);
            if (!group.length) {
              return null;
            }
            return (
              <section key={type}>
                <h3>
                  {label} <span>{group.length}</span>
                </h3>
                {group.map((item) => (
                  <button key={objectKey(item)} onClick={() => open(item)}>
                    <Icon />
                    <span>{item.name || '""'}</span>
                    {item.tableName !== item.name && (
                      <small>{item.tableName}</small>
                    )}
                    <code>
                      {item.sql ? (
                        <SqlText sql={item.sql} inline />
                      ) : (
                        "Automatic index"
                      )}
                    </code>
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
