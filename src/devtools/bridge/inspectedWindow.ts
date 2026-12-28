import {
  subscribeToTab,
  type TabState,
  type LogEntryMessage,
  type ChangeMessage,
  type DatabaseTarget,
} from "@/shared/messages";

export class StaleDocumentError extends Error {}

export type ExecuteOptions = {
  tabId?: number;
  world?: "MAIN" | "ISOLATED";
  database?: DatabaseTarget;
};

export type ExecuteRequest<Args extends unknown[], Result> = {
  func: (...args: Args) => Result | Promise<Result>;
  args?: Args;
  options?: ExecuteOptions;
};

/** Database and OPFS requests must target the selected document, including child frames. */
async function executeInMainWorld<Args extends unknown[], Result>(
  config: ExecuteRequest<Args, Result>,
): Promise<Result> {
  if (!chrome.scripting?.executeScript) {
    throw new Error(
      "The scripting permission is required to inspect this page.",
    );
  }

  const { func, args = [], options } = config;
  const tabId = options?.tabId ?? chrome.devtools.inspectedWindow.tabId;
  const database = options?.database;
  if (!Number.isInteger(tabId) || tabId <= 0) {
    throw new Error("The inspected tab is unavailable.");
  }
  if (database && (database.tabId !== tabId || !database.documentId)) {
    throw new StaleDocumentError("The selected document is unavailable.");
  }

  const target = database
    ? { tabId, documentIds: [database.documentId] }
    : { tabId };
  const filteredArgs: unknown[] = [...args];
  while (
    filteredArgs.length > 0
    && filteredArgs[filteredArgs.length - 1] === undefined
  ) {
    filteredArgs.pop();
  }

  const [reply] = await chrome.scripting.executeScript({
    target,
    world: options?.world ?? "MAIN",
    func,
    args: filteredArgs as Args,
  });
  if (!reply || reply.result === undefined) {
    throw new Error("No result returned from the inspected page.");
  }
  if (
    database
    && (reply.frameId !== database.frameId
      || !("documentId" in reply)
      || reply.documentId !== database.documentId)
  ) {
    throw new StaleDocumentError("The inspected document changed.");
  }
  return reply.result as Result;
}

function subscribe(
  onState: (state: TabState) => void,
  onLog: (log: LogEntryMessage) => void,
  onChange: (change: ChangeMessage) => void,
): () => void {
  const tabId = chrome.devtools.inspectedWindow.tabId;
  if (!Number.isInteger(tabId) || tabId <= 0) {
    onState({
      tabId,
      status: "error",
      error: "The inspected tab is unavailable.",
      docs: [],
      databases: [],
    });
    return () => {};
  }
  return subscribeToTab(tabId, onState, onLog, onChange);
}

export let inspectedWindowBridge = Object.freeze({
  execute: executeInMainWorld,
  subscribe,
});

// The embedded entry point selects its transport before mounting the shared panel.
export function installPanelBridge(bridge: typeof inspectedWindowBridge) {
  inspectedWindowBridge = Object.freeze(bridge);
}
