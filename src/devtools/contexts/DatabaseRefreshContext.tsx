import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useMatch } from "react-router-dom";
import {
  subscribeToTab,
  type DatabaseTarget,
  type TabState,
} from "@/shared/messages";
import {
  receiveLog,
  selectTarget,
  receiveChange,
} from "../services/inspectionSession";
import { databaseId, selectionFor } from "../utils/databaseNames";

type PanelState = {
  state?: TabState;
  target?: DatabaseTarget;
  unavailable?: string;
  error?: string;
  retry: () => void;
  drafts: Map<string, string>;
};

const DatabaseContext = createContext<PanelState | null>(null);

export const DatabaseProvider = ({ children }: { children: ReactNode }) => {
  const [state, setState] = useState<TabState>();
  const [attempt, setAttempt] = useState(0);
  const [drafts] = useState(() => new Map<string, string>());
  const route = useMatch("/openedDB/:targetId/*");
  const id = route?.params.targetId;
  const selection = selectionFor(state, id);
  const activeId = useRef(id);

  useLayoutEffect(() => {
    activeId.current = id;
    selectTarget(selection.target);
  }, [id, selection.target]);
  useLayoutEffect(() => () => selectTarget(undefined), []);

  useEffect(() => {
    const tabId = chrome.devtools.inspectedWindow.tabId;
    if (!Number.isInteger(tabId) || tabId <= 0) {
      setState({
        tabId,
        status: "error",
        error: "The inspected tab is unavailable.",
        docs: [],
        databases: [],
      });
      return undefined;
    }
    return subscribeToTab(
      tabId,
      (next) => {
        // Invalidate pending work immediately, even if React batches a detach and reconnect.
        if (!next.databases.some((db) => databaseId(db) === activeId.current)) {
          selectTarget(undefined);
        }
        setState(next);
      },
      receiveLog,
      receiveChange,
    );
  }, [attempt]);

  const retry = () => {
    setState(undefined);
    setAttempt((n) => n + 1);
  };

  return (
    <DatabaseContext.Provider value={{ state, ...selection, retry, drafts }}>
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
