import { useState, useEffect } from "react";
import { subscribeToTab, type TabState } from "../shared/messages";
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
      <div className="popup-status" role="status" aria-live="polite">
        {state ? statusText[state.status] : "Checking status..."}
      </div>
    </main>
  );
};

export default Popup;
