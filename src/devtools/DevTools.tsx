import {
  HashRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useEffect, useState, useRef } from "react";
import { Sidebar } from "./components/Sidebar/Sidebar";
import { DatabaseTabs } from "./components/DatabaseTabs";
import { TablesTab, TableDetail } from "./components/TablesTab";
import { ExplorerProvider } from "./components/TablesTab/ExplorerContext";
import { objectPath } from "./components/TablesTab/explorer";
import { QueryTab } from "./components/QueryTab";
import { MigrationTab } from "./components/MigrationTab";
import { LogView } from "./components/LogTab/LogView";
import { OPFSGallery } from "./components/OPFSBrowser";
import { KeyboardShortcutsHelp } from "./components/KeyboardShortcutsHelp";
import { OpenedDBList } from "./components/OpenedDBList";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import {
  DatabaseProvider,
  useDatabases,
} from "./contexts/DatabaseRefreshContext";
import { databaseId } from "./utils/databaseNames";
import "./DevTools.css";

const themeKey = import.meta.env.SQLITE_SDK
  ? "web-sqlite-devtools:theme"
  : "panel-theme";

const DevToolsContent = () => {
  const { state } = useDatabases();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const firstArrival = useRef(true);
  const [collapsed, setCollapsed] = useState(false);
  const [dark, setDark] = useState(
    () =>
      (localStorage.getItem(themeKey) ?? chrome.devtools.panels.themeName)
      === "dark",
  );
  const onThemeToggle = () => {
    localStorage.setItem(themeKey, dark ? "light" : "dark");
    setDark(!dark);
  };
  const queryExecuteRef = useRef<(() => void) | null>(null);
  const queryClearRef = useRef<(() => void) | null>(null);
  const queryToggleHistoryRef = useRef<(() => void) | null>(null);
  const {
    isHelpOpen,
    openHelp,
    closeHelp,
    shortcutCategories,
    setSidebarToggle,
    setQueryCallbacks,
  } = useKeyboardShortcuts();

  useEffect(() => {
    // Never redirect a closed selection to a new instance of the same name.
    if (!firstArrival.current || !state?.databases.length) {
      return;
    }
    firstArrival.current = false;
    if (
      state.databases.length === 1
      && (pathname === "/" || pathname === "/openedDB")
    ) {
      navigate(objectPath(databaseId(state.databases[0])), { replace: true });
    }
  }, [navigate, pathname, state]);

  useEffect(() => {
    setSidebarToggle(() => () => setCollapsed((value) => !value));
    setQueryCallbacks({
      onExecute: () => queryExecuteRef.current?.(),
      onClear: () => queryClearRef.current?.(),
      onToggleHistory: () => queryToggleHistoryRef.current?.(),
    });
  }, [setQueryCallbacks, setSidebarToggle]);

  return (
    <div
      className={`devtools-panel${collapsed ? " is-compact" : ""}`}
      data-theme={dark ? "dark" : "light"}
    >
      <Sidebar
        isCollapsed={collapsed}
        onToggle={() => setCollapsed((value) => !value)}
        onHelp={openHelp}
        dark={dark}
        onThemeToggle={onThemeToggle}
      />
      <main className="db-workspace">
        <Routes>
          <Route path="/" element={<Navigate to="/openedDB" replace />} />
          <Route path="/openedDB" element={<OpenedDBList />} />
          <Route path="/openedDB/:targetId" element={<DatabaseTabs />}>
            <Route index element={<Navigate to="tables" replace />} />
            <Route path="tables" element={<TablesTab />}>
              <Route path=":tableName" element={<TableDetail />} />
            </Route>
            <Route
              path="query"
              element={
                <QueryTab
                  onExecuteRef={queryExecuteRef}
                  onClearRef={queryClearRef}
                  onToggleHistoryRef={queryToggleHistoryRef}
                />
              }
            />
            <Route path="logs" element={<LogView />} />
            <Route path="migration" element={<MigrationTab />} />
            <Route path="opfs" element={<OPFSGallery />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <KeyboardShortcutsHelp
        isOpen={isHelpOpen}
        onClose={closeHelp}
        categories={shortcutCategories}
        dark={dark}
        onThemeToggle={onThemeToggle}
      />
    </div>
  );
};

export const DevTools = () => (
  <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <DatabaseProvider>
      <ExplorerProvider>
        <DevToolsContent />
      </ExplorerProvider>
    </DatabaseProvider>
  </HashRouter>
);

export default DevTools;
