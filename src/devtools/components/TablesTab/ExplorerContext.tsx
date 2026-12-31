import { DeleteTable } from "./DeleteTable";
import { TableExport } from "./TableExport";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useDatabaseRevision } from "../../hooks/useDatabaseRevision";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import {
  getDatabaseInfo,
  getObjects,
  type DatabaseInfo,
} from "../../services/databaseService";
import { currentSelection } from "../../services/inspectionSession";
import { databaseId } from "../../utils/databaseNames";
import { type SchemaObject, objectKey, objectPath, routeKey } from "./explorer";

type DatabaseMenu = { id: string; x: number; y: number };
interface Explorer {
  databaseMenu?: DatabaseMenu;
  setDatabaseMenu: (menu?: DatabaseMenu) => void;
  objects: SchemaObject[];
  selected?: SchemaObject;
  opened: SchemaObject[];
  loading: boolean;
  error: string | null;
  revision: number;
  rowRevision: number;
  info: ReturnType<typeof useInspectedWindowRequest<DatabaseInfo | null>>;
  autoRefresh: boolean;
  enabled: boolean;
  toggleAutoRefresh: () => void;
  dirty: boolean;
  editing: boolean;
  setEditing: (editing: boolean) => void;
  refresh: () => void;
  refreshRows: () => void;
  tableAction: (table: SchemaObject, action: "export" | "delete") => void;
  open: (item: SchemaObject) => void;
  close: (item: SchemaObject) => void;
}

const Context = createContext<Explorer | null>(null);
export const useExplorer = () => {
  const value = useContext(Context);
  if (!value) {
    throw new Error("Missing ExplorerProvider");
  }
  return value;
};

const preference = import.meta.env?.SQLITE_SDK
  ? "web-sqlite-devtools:auto-refresh"
  : "panel-auto-refresh";

function readAutoRefresh() {
  try {
    return window.localStorage.getItem(preference) !== "false";
  } catch {
    return true;
  }
}

export function ExplorerProvider({ children }: { children: ReactNode }) {
  const { target } = useDatabases();
  const id = target ? databaseId(target) : "";
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const key = routeKey(pathname);
  const [databaseMenu, setDatabaseMenu] = useState<DatabaseMenu>();
  const [enabled, setEnabled] = useState(readAutoRefresh);
  const [editing, setEditing] = useState(false);
  const schema = useDatabaseRevision(target, null);
  // Freeze both requests while reading a paused grid or editing a row.
  const [held, setHeld] = useState<{
    id: string;
    key: string;
    schema: number;
    rows: number;
  }>();
  const toggleAutoRefresh = () => {
    setEnabled(!enabled);
    try {
      window.localStorage.setItem(preference, String(!enabled));
    } catch {
      // Keep the preference for this session when storage is unavailable.
    }
  };
  const [pageRefresh, bumpPage] = useState(0);
  const [manual, setManual] = useState(0);
  const revision = (held?.schema ?? schema) + manual;
  const [tabs, setTabs] = useState<string[]>([]);
  // The header and sidebar still need the live version while a grid is paused.
  const info = useInspectedWindowRequest(
    async () => {
      const selection = currentSelection(target);
      const result = await getDatabaseInfo(target);
      return { ...result, data: result.data && { ...result.data, selection } };
    },
    [id, schema, manual],
    null,
    { enabled: !!target },
  );
  const { data, isLoading, error } = useInspectedWindowRequest(
    async () => {
      const selection = currentSelection(target);
      const response = await getObjects(target);
      return {
        ...response,
        data: { selection, revision, objects: response.data ?? [] },
      };
    },
    [id, revision],
    null,
    { enabled: !!target },
  );

  // Returning to the same database after leaving it starts a new selection.
  const current = currentSelection(target);
  const [prompt, setPrompt] = useState<{
    table: SchemaObject;
    action: "export" | "delete";
    selection: typeof current;
  }>();
  useEffect(() => {
    if (prompt && prompt.selection !== current) {
      setPrompt(undefined);
    }
  }, [current, prompt]);
  const catalog = current && data?.selection === current ? data : null;
  const objects = !error && catalog ? catalog.objects : [];
  const selected = objects.find((item) => objectKey(item) === key);
  const grid = selected?.type === "table" || selected?.type === "view";
  const autoRefresh = !grid || (enabled && !editing);
  const scope =
    selected?.type === "table" && !selected.indirect
      ? selected.name
      : undefined;
  const rows = useDatabaseRevision(target, grid ? scope : null);
  if (autoRefresh && held) {
    setHeld(undefined);
  }
  if (!autoRefresh && (held?.id !== id || held.key !== key)) {
    setHeld({ id, key, schema, rows });
  }
  useEffect(() => {
    setTabs([]);
    setDatabaseMenu(undefined);
  }, [id]);
  const closed = useRef<string>();
  useEffect(() => {
    if (state?.closeObject && closed.current === state.closeObject) {
      setTabs((prev) => prev.filter((k) => k !== state.closeObject));
      closed.current = undefined;
    }
  }, [state]);
  useEffect(() => {
    if (selected) {
      setTabs((prev) => (prev.includes(key) ? prev : [...prev, key]));
    }
  }, [selected, key]);
  const opened = tabs.flatMap((k) =>
    objects.filter((item) => objectKey(item) === k),
  );
  const open = (item: SchemaObject) =>
    navigate(objectPath(id, objectKey(item)));
  const close = (item: SchemaObject) => {
    const remaining = opened.filter((tab) => tab !== item);
    if (item !== selected) {
      setTabs(remaining.map(objectKey));
    }
    if (item === selected) {
      const next = remaining[opened.indexOf(item)] ?? remaining.at(-1);
      closed.current = key;
      navigate(objectPath(id, next ? objectKey(next) : ""), {
        replace: true,
        state: { closeObject: key },
      });
    }
  };
  const TableDialog = prompt?.action === "delete" ? DeleteTable : TableExport;
  return (
    <Context.Provider
      value={{
        databaseMenu,
        setDatabaseMenu,
        objects,
        selected,
        opened,
        loading:
          isLoading || !!(target && !error && catalog?.revision !== revision),
        error,
        revision,
        info: {
          ...info,
          data: current && info.data?.selection === current ? info.data : null,
        },
        rowRevision: (held?.rows ?? rows) + manual + pageRefresh,
        refreshRows: () => {
          setHeld(undefined);
          bumpPage((n) => n + 1);
        },
        tableAction: (table, action) =>
          setPrompt({ table, action, selection: current }),
        autoRefresh,
        enabled,
        toggleAutoRefresh,
        dirty: !!held && held.rows !== rows,
        editing,
        setEditing,
        refresh: () => {
          setHeld(undefined);
          setManual((n) => n + 1);
        },
        open,
        close,
      }}
    >
      {children}
      {prompt && current && prompt.selection === current && (
        <TableDialog
          table={prompt.table}
          target={current}
          stale={
            !!error
            || isLoading
            || (held?.schema !== undefined && held.schema !== schema)
            || !objects.includes(prompt.table)
          }
          close={() => setPrompt(undefined)}
        />
      )}
    </Context.Provider>
  );
}
