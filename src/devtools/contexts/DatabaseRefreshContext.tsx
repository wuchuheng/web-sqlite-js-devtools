import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useMatch, useNavigate } from "react-router-dom";
import { inspectedWindowBridge } from "../bridge/inspectedWindow";
import { type DatabaseTarget, type TabState } from "@/shared/messages";
import {
  receiveLog,
  selectTarget,
  receiveChange,
} from "../services/inspectionSession";
import { databaseId, selectionFor } from "../utils/databaseNames";
import { objectPath } from "../components/TablesTab/explorer";

type PanelState = {
  state?: TabState;
  target?: DatabaseTarget;
  unavailable?: string;
  error?: string;
  retry: () => void;
  queryRunning: boolean;
  setQueryRunning: (running: boolean) => void;
  drafts: Map<string, string>;
};

const DatabaseContext = createContext<PanelState | null>(null);

export const DatabaseProvider = ({ children }: { children: ReactNode }) => {
  const [snapshot, setSnapshot] = useState<TabState>();
  const [attempt, setAttempt] = useState(0);
  const [queryRunning, setQueryRunning] = useState(false);
  const [drafts] = useState(() => new Map<string, string>());
  const route = useMatch("/openedDB/:targetId/*");
  const id = route?.params.targetId;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [firstArrival, setFirstArrival] = useState(true);
  const autoOpen =
    firstArrival
    && snapshot?.databases.length === 1
    && (pathname === "/" || pathname === "/openedDB")
      ? databaseId(snapshot.databases[0])
      : undefined;
  // Keep the list from inspecting a database we are about to open.
  const state = autoOpen ? undefined : snapshot;
  useEffect(() => {
    if (autoOpen) {
      navigate(objectPath(autoOpen), { replace: true });
    } else if (firstArrival && state?.databases.length) {
      setFirstArrival(false);
    }
  }, [autoOpen, firstArrival, navigate, state]);

  const selection = selectionFor(state, id);
  const activeId = useRef(id);

  useLayoutEffect(() => {
    activeId.current = id;
    selectTarget(selection.target);
  }, [id, selection.target]);
  useLayoutEffect(() => () => selectTarget(undefined), []);

  useEffect(() => {
    return inspectedWindowBridge.subscribe(
      (next) => {
        // Invalidate pending work immediately, even if React batches a detach and reconnect.
        if (!next.databases.some((db) => databaseId(db) === activeId.current)) {
          selectTarget(undefined);
        }
        setSnapshot(next);
      },
      receiveLog,
      receiveChange,
    );
  }, [attempt]);

  const retry = () => {
    setSnapshot(undefined);
    setAttempt((n) => n + 1);
  };

  return (
    <DatabaseContext.Provider
      value={{
        state,
        ...selection,
        retry,
        drafts,
        queryRunning,
        setQueryRunning,
      }}
    >
      {children}
    </DatabaseContext.Provider>
  );
};

export const useDatabases = () => {
  const context = useContext(DatabaseContext);
  if (!context) {
    throw new Error("DatabaseProvider is missing");
  }
  return context;
};
