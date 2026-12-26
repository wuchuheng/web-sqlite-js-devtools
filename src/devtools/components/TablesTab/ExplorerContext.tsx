import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useDatabaseRevision } from "../../hooks/useDatabaseRevision";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import { getObjects } from "../../services/databaseService";
import { databaseId } from "../../utils/databaseNames";
import { type SchemaObject, objectKey, objectPath, routeKey } from "./explorer";

interface Explorer {
  objects: SchemaObject[];
  selected?: SchemaObject;
  opened: SchemaObject[];
  loading: boolean;
  error: string | null;
  revision: number;
  refresh: () => void;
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

export function ExplorerProvider({ children }: { children: ReactNode }) {
  const { target } = useDatabases();
  const id = target ? databaseId(target) : "";
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const revision = useDatabaseRevision(target);
  const [manual, setManual] = useState(0);
  const [tabs, setTabs] = useState<string[]>([]);
  const { data, isLoading, error } = useInspectedWindowRequest(
    async () => {
      const response = await getObjects(target);
      return { ...response, data: { id, objects: response.data ?? [] } };
    },
    [id, revision, manual],
    null,
    { enabled: !!target },
  );

  const objects = !error && data?.id === id ? data.objects : [];
  const key = routeKey(pathname);
  const selected = objects.find((item) => objectKey(item) === key);
  useEffect(() => setTabs([]), [id]);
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
    setTabs(remaining.map(objectKey));
    if (item === selected) {
      const next = remaining[opened.indexOf(item)] ?? remaining.at(-1);
      navigate(objectPath(id, next ? objectKey(next) : ""), { replace: true });
    }
  };
  return (
    <Context.Provider
      value={{
        objects,
        selected,
        opened,
        loading: isLoading || !!(target && !error && id !== data?.id),
        error,
        revision: revision + manual,
        refresh: () => setManual((n) => n + 1),
        open,
        close,
      }}
    >
      {children}
    </Context.Provider>
  );
}
