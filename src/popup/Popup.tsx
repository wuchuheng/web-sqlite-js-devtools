import { useState, useEffect } from "react";
import { subscribeToTab, type TabState } from "../shared/messages";
import {
  databaseId,
  databaseLabel,
  databaseTooltip,
} from "../devtools/utils/databaseNames";
import "./Popup.css";

export const Popup = () => {
  const [state, setState] = useState<TabState>();
  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (disposed) {
        return;
      }
      if (tab?.id === undefined) {
        setState({ tabId: -1, docs: [], databases: [], status: "detached" });
        return;
      }
      unsubscribe = subscribeToTab(tab.id, setState);
    });
    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, []);

  const count = state?.databases.length ?? 0;
  const statusText = {
    connected: count === 1 ? "1 open database" : count + " open databases",
    ready: "No open databases",
    absent: "Waiting for Web SQLite",
    detached: "Page unavailable",
    error: state?.error || "Cannot inspect this page",
  };

  return (
    <main
      className="popup-container"
      data-status={!state ? "loading" : count ? "active" : "inactive"}
    >
      <header>
        <img width="22" height="22" src="/img/logo.svg" alt="" />
        <strong>Web SQLite</strong>
        <small>{chrome.runtime.getManifest().version_name}</small>
      </header>
      <div className="popup-status" role="status" aria-live="polite">
        {state ? statusText[state.status] : "Checking status..."}
      </div>
      {!!count && (
        <ul>
          {state?.databases.map((db) => (
            <li key={databaseId(db)} title={databaseTooltip(db)}>
              {databaseLabel(db)}
            </li>
          ))}
        </ul>
      )}
      <footer>
        Open Chrome DevTools and select <strong>SQLite</strong>.
      </footer>
    </main>
  );
};

export default Popup;
