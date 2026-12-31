/** Chrome supplies all document IDs. Frame descriptions are for display only. */
export type Instance = { name: string; instanceId: string; changeId?: number };
type FrameDescription = { title: string; host: string; path: string };
export type DatabaseTarget = Instance & {
  tabId: number;
  frameId: number;
  documentId: string;
  frame?: FrameDescription;
  source?: string;
};

export const LOG_ENTRY_MESSAGE = "log-entry";
export type LogLevel = "info" | "debug" | "error" | "warn";
export type PageLog = Instance & {
  type: typeof LOG_ENTRY_MESSAGE;
  level: LogLevel;
  message: unknown;
  timestamp: number;
};
export type LogEntryMessage = PageLog & DatabaseTarget & { database: string };

export type PageSnapshot = {
  type: "snapshot";
  frame?: FrameDescription;
  status: "absent" | "ready" | "connected" | "error";
  error?: string;
  databases: Instance[];
};
export type PageChange = Instance & {
  type: "changed";
  tables?: readonly string[] | null;
};
export type ChangeMessage = PageChange & DatabaseTarget;
export type PageMessage = PageSnapshot | PageLog | PageChange;

export type DocumentState = Pick<DatabaseTarget, "frameId" | "documentId">
  & Pick<PageSnapshot, "status" | "error">;

export type TabState = {
  tabId: number;
  status: PageSnapshot["status"] | "detached";
  error?: string;
  docs: DocumentState[];
  databases: DatabaseTarget[];
};

export const RELAY_PORT = "web-sqlite:document";
export const PANEL_PORT = "web-sqlite:tab:";
export const REQUEST_SNAPSHOT = "web-sqlite:request-snapshot";
export const DOCUMENT_AVAILABLE = "web-sqlite:document-available";

/** Panels and the popup share the worker's per-tab view. */
export function subscribeToTab(
  tabId: number,
  onState: (state: TabState) => void,
  onLog?: (log: LogEntryMessage) => void,
  onChange?: (message: ChangeMessage) => void,
): () => void {
  let port: chrome.runtime.Port | undefined;
  let detached = false;
  let lastState: TabState | undefined;
  let partial: TabState | undefined;
  let recovery: ReturnType<typeof setTimeout> | undefined;
  const offline: TabState = {
    tabId,
    status: "detached",
    docs: [],
    databases: [],
  };

  function publish(state: TabState) {
    clearTimeout(recovery);
    recovery = undefined;
    partial = undefined;
    lastState = state;
    detached = state.status === "detached";
    onState(state);
  }

  const connect = () => {
    if (port) {
      return;
    }
    const next = chrome.runtime.connect({ name: PANEL_PORT + tabId });
    port = next;
    detached = false;
    next.onMessage.addListener(
      (message: TabState | LogEntryMessage | ChangeMessage) => {
        if (port !== next || message.tabId !== tabId) {
          return;
        }
        if ("type" in message) {
          if (message.type === "changed") {
            onChange?.(message);
          } else {
            onLog?.(message);
          }
        } else {
          // A restarted worker reports one frame at a time, often the empty parent first.
          if (
            recovery !== undefined
            && (!message.error || message.docs.length > 0)
            && lastState?.databases.some(
              (db) => !message.docs.some((doc) => doc.frameId === db.frameId),
            )
          ) {
            partial = message;
            return;
          }
          publish(message);
        }
      },
    );
    next.onDisconnect.addListener(() => {
      if (port === next) {
        port = undefined;
        const connected =
          recovery === undefined && lastState?.status === "connected";
        if (connected && onChange) {
          // Preserve the live panel while frames report. The popup has no selection.
          recovery = setTimeout(() => publish(partial ?? offline), 1500);
        } else {
          publish(offline);
        }
        // A worker restart drops a healthy Port. A failed handshake must not loop.
        if (connected) {
          connect();
        }
      }
    });
  };

  const onAvailable = (message: { type?: string; tabId?: number }) => {
    if (message?.type === DOCUMENT_AVAILABLE && message.tabId === tabId) {
      connect();
    }
  };

  const resume = () => {
    // The panel Port can survive the loss of the inspected document's relay.
    if (detached && port) {
      const previous = port;
      port = undefined;
      previous.disconnect();
    }
    connect();
  };
  chrome.runtime.onMessage.addListener(onAvailable);
  window.addEventListener("focus", resume);
  window.addEventListener("pageshow", resume);
  connect();
  return () => {
    clearTimeout(recovery);
    chrome.runtime.onMessage.removeListener(onAvailable);
    window.removeEventListener("focus", resume);
    window.removeEventListener("pageshow", resume);
    const current = port;
    port = undefined;
    current?.disconnect();
  };
}
