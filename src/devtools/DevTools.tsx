import {
  createHashRouter,
  RouterProvider,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { useEffect, useState, useRef } from "react";
import { Sidebar } from "./components/Sidebar/Sidebar";
import { DatabaseTabs } from "./components/DatabaseTabs";
import { TablesTab, TableDetail } from "./components/TablesTab";
import { ExplorerProvider } from "./components/TablesTab/ExplorerContext";
import { QueryTab } from "./components/QueryTab";
import { MigrationTab } from "./components/MigrationTab";
import { LogView } from "./components/LogTab/LogView";
import { OPFSGallery } from "./components/OPFSBrowser";
import { KeyboardShortcutsHelp } from "./components/KeyboardShortcutsHelp";
import { OpenedDBList } from "./components/OpenedDBList";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { DatabaseProvider } from "./contexts/DatabaseRefreshContext";
import "./DevTools.css";

const themeKey = import.meta.env.SQLITE_SDK
  ? "web-sqlite-devtools:theme"
  : "panel-theme";

const DevToolsContent = () => {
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

const router = createHashRouter(
  [
    {
      path: "*",
      element: (
        <DatabaseProvider>
          <ExplorerProvider>
            <DevToolsContent />
          </ExplorerProvider>
        </DatabaseProvider>
      ),
    },
  ],
  { future: { v7_relativeSplatPath: true } },
);
export const DevTools = () => (
  <RouterProvider router={router} future={{ v7_startTransition: true }} />
);

export default DevTools;
