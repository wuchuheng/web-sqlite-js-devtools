import { INSPECT, REPORT } from "../shared/messaging/channel";
import { setTabIcon, tabState, type DocumentSnapshot } from "./iconState";
import {
  DOCUMENT_AVAILABLE,
  PANEL_PORT,
  RELAY_PORT,
  REQUEST_SNAPSHOT,
  type ChangeMessage,
  type LogEntryMessage,
  type PageMessage,
  type TabState,
} from "../shared/messages";

type Port = chrome.runtime.Port;
type Session = DocumentSnapshot & { port: Port };
const documents = new Map<number, Map<number, Session>>();
const panels = new Map<Port, number>();

function publish(tabId: number) {
  const state = tabState(tabId, documents.get(tabId)?.values() ?? []);
  setTabIcon(tabId, state.databases.length > 0);
  sendToPanels(tabId, state);
}

function sendToPanels(
  tabId: number,
  data: TabState | LogEntryMessage | ChangeMessage,
) {
  for (const [port, watched] of panels) {
    if (watched === tabId) {
      port.postMessage(data);
    }
  }
}

function attachDocument(port: Port) {
  const tabId = port.sender?.tab?.id;
  const { frameId, documentId } = port.sender ?? {};
  if (tabId === undefined || frameId === undefined || !documentId) {
    port.disconnect();
    return;
  }

  port.onMessage.addListener((message: PageMessage) => {
    const firstInTab = !documents.has(tabId);
    const frames = documents.get(tabId) ?? new Map<number, Session>();
    const current = frames.get(frameId);
    if (message.type === "snapshot") {
      if (current?.port !== port) {
        current?.port.disconnect();
        // A new relay may be the first event after service worker suspension.
        void chrome.runtime
          .sendMessage({ type: DOCUMENT_AVAILABLE, tabId })
          .catch(() => {});
      }
      frames.set(frameId, { documentId, frameId, snapshot: message, port });
      documents.set(tabId, frames);
      publish(tabId);
      if (firstInTab) {
        // Other live frames can still be idle when this one wakes the worker.
        requestSnapshot(tabId);
      }
    } else if (
      current?.port === port
      && current.snapshot.databases.some(
        (db) =>
          db.name === message.name && db.instanceId === message.instanceId,
      )
    ) {
      if (message.type === "changed") {
        sendToPanels(tabId, { ...message, tabId, frameId, documentId });
        return;
      }
      sendToPanels(tabId, {
        ...message,
        database: message.name,
        tabId,
        frameId,
        documentId,
      });
    }
  });

  port.onDisconnect.addListener(() => {
    const frames = documents.get(tabId);
    if (frames?.get(frameId)?.port === port) {
      frames.delete(frameId);
      if (!frames.size) {
        documents.delete(tabId);
      }
      publish(tabId);
    }
  });
}

// Reloading the extension invalidates the isolated relay, but the page observer can survive.
export async function restoreInspection(tabId: number) {
  const frames = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: (inspect: string, report: string) => {
      if (!["http:", "https:"].includes(location.protocol)) {
        return null;
      }
      let observed = false;
      const received = () => {
        observed = true;
      };
      window.addEventListener(report, received);
      window.dispatchEvent(new Event(inspect));
      window.removeEventListener(report, received);
      return observed;
    },
    args: [INSPECT, REPORT],
  });
  const scripts = chrome.runtime.getManifest().content_scripts ?? [];
  for (const script of scripts) {
    if (!script.js?.length) {
      continue;
    }
    const world =
      "world" in script && script.world === "MAIN" ? "MAIN" : "ISOLATED";
    const documentIds = frames.flatMap((frame) =>
      typeof frame.result === "boolean"
      && (world !== "MAIN" || !frame.result)
      && "documentId" in frame
      && typeof frame.documentId === "string"
        ? [frame.documentId]
        : [],
    );
    if (documentIds.length) {
      const target = { tabId, documentIds };
      await chrome.scripting.executeScript({ target, world, files: script.js });
      if (world === "ISOLATED") {
        // The relay sends the snapshot after its module loads.
        return true;
      }
    }
  }
  return false;
}

const restoring = new Set<number>();

function requestSnapshot(tabId: number, panel?: Port) {
  // Reaches every live relay, including those unknown to a restarted worker.
  void chrome.tabs
    .sendMessage(tabId, { type: REQUEST_SNAPSHOT })
    .catch(async () => {
      if (documents.has(tabId) || restoring.has(tabId)) {
        return;
      }
      // Only a panel or popup attachment can initiate recovery, never background tab activation.
      if (panel && panels.has(panel)) {
        restoring.add(tabId);
        try {
          if (await restoreInspection(tabId)) {
            return;
          }
        } catch {
          // Restricted URLs, revoked access and navigations can prevent injection.
        } finally {
          restoring.delete(tabId);
        }
      }
      if (!documents.has(tabId)) {
        setTabIcon(tabId, false);
        sendToPanels(tabId, {
          tabId,
          docs: [],
          databases: [],
          status: "error",
          error:
            "Cannot inspect this page. Reload the page or check extension access.",
        });
      }
    });
}

export function startDiscovery() {
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name === RELAY_PORT) {
      attachDocument(port);
    } else if (port.name.startsWith(PANEL_PORT)) {
      const tabId = Number(port.name.slice(PANEL_PORT.length));
      if (!Number.isInteger(tabId) || tabId <= 0) {
        port.disconnect();
        return;
      }
      panels.set(port, tabId);
      port.onDisconnect.addListener(() => panels.delete(port));
      requestSnapshot(tabId, port);
    }
  });
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (message?.type === REQUEST_SNAPSHOT && sender.tab?.id !== undefined) {
      requestSnapshot(sender.tab.id);
    }
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    documents.delete(tabId);
    for (const [port, watched] of panels) {
      if (watched === tabId) {
        panels.delete(port);
        port.disconnect();
      }
    }
  });
  chrome.tabs.onActivated.addListener(({ tabId }) => requestSnapshot(tabId));
}
