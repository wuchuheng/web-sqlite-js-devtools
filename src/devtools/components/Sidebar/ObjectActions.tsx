import { ActionMenu } from "./ActionMenu";
import { useExplorer } from "../TablesTab/ExplorerContext";
import { useLocation, useNavigate } from "react-router-dom";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { databaseId } from "../../utils/databaseNames";
import { objectKey, objectPath, rowQuery } from "../TablesTab/explorer";
import { useState } from "react";
import { SchemaDDLView, copyText } from "../TablesTab/SchemaDDLView";
import type { SchemaObject } from "../TablesTab/explorer";

export function ObjectActions({
  id,
  item,
  x,
  y,
  close,
}: {
  id: string;
  item: SchemaObject;
  x: number;
  y: number;
  close: () => void;
}) {
  const { tableAction, refreshRows, selected, editing, loading } =
    useExplorer();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { target, queryRunning } = useDatabases();
  const active = target && databaseId(target) === id;
  const [notice, setNotice] = useState("");
  const [definition, setDefinition] = useState(false);
  const select =
    item.type === "table" || item.type === "view"
      ? rowQuery(item.name, [], "").sql + " LIMIT 50;"
      : "";
  function open(showSchema: boolean) {
    close();
    const path = objectPath(id, objectKey(item));
    navigate(path, { replace: path === pathname, state: { showSchema } });
  }
  const ordinary =
    active && item.type === "table" && item.indirect === 0 && !!item.sql;
  const menu = { x, y, close, label: "Actions for " + item.name };
  if (definition && item.sql) {
    return (
      <ActionMenu {...menu}>
        <button onClick={close}>Close</button>
        <SchemaDDLView ddl={item.sql} />
      </ActionMenu>
    );
  }
  return (
    <ActionMenu {...menu}>
      {select && (
        <>
          <button disabled={!!queryRunning} onClick={() => open(false)}>
            {item.type === "table" ? "Open Table" : "Open View"}
          </button>
          <button disabled={!!queryRunning} onClick={() => open(true)}>
            View Schema
          </button>
        </>
      )}
      {item.sql?.trim() && (
        <button onClick={() => setDefinition(true)}>View DDL</button>
      )}
      {(select || item.sql?.trim()) && <hr />}
      <button onClick={async () => setNotice(await copyText(item.name))}>
        Copy Name
      </button>
      {item.sql?.trim() && (
        <button onClick={async () => setNotice(await copyText(item.sql!))}>
          Copy DDL
        </button>
      )}
      {select && (
        <button onClick={async () => setNotice(await copyText(select))}>
          Copy SELECT
        </button>
      )}
      {active && select && <hr />}
      {active && select && (
        <button
          disabled={queryRunning}
          onClick={() => {
            close();
            navigate("/openedDB/" + id + "/query", {
              state: { sql: select },
            });
          }}
        >
          Open SELECT in Query
        </button>
      )}
      {ordinary && (
        <button
          disabled={queryRunning}
          onClick={() => {
            close();
            tableAction(item, "export");
          }}
        >
          Export all rows…
        </button>
      )}
      {active && select && selected === item && (
        <>
          <hr />
          <button
            disabled={editing || loading}
            onClick={() => {
              close();
              refreshRows();
            }}
          >
            Refresh rows
          </button>
        </>
      )}
      {ordinary && (
        <>
          <hr />
          <button
            className="delete-table"
            disabled={queryRunning || editing || loading}
            onClick={() => {
              close();
              tableAction(item, "delete");
            }}
          >
            Delete Table…
          </button>
        </>
      )}
      <small role="status">{notice}</small>
    </ActionMenu>
  );
}
