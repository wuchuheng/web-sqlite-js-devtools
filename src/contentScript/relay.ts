import {
  RELAY_PORT,
  REQUEST_SNAPSHOT,
  type PageMessage,
} from "../shared/messages";
import { INSPECT, REPORT, readReport } from "../shared/messaging/channel";

let port: chrome.runtime.Port | undefined;
let attached = true;
let receivedSnapshot = false;

function connect() {
  const next = chrome.runtime.connect({ name: RELAY_PORT });
  next.onDisconnect.addListener(() => {
    if (port === next) {
      port = undefined;
    }
  });
  port = next;
  return next;
}

function forward(message: PageMessage) {
  if (!port && message.type !== "snapshot") {
    // After suspension the worker needs the document's identity before the first log.
    refresh();
  }
  (port ?? connect()).postMessage(message);
}

function refresh() {
  receivedSnapshot = false;
  window.dispatchEvent(new Event(INSPECT));
  // DOM dispatch is synchronous, so missing MAIN access is distinguishable from an empty list.
  if (!receivedSnapshot) {
    forward({
      type: "snapshot",
      status: "error",
      databases: [],
      error: "Cannot reach the Web SQLite page observer.",
    });
  }
}

window.addEventListener(REPORT, (event) => {
  if (!attached || !chrome.runtime?.id) {
    return;
  }
  const message = readReport(event);
  if (message) {
    if (message.type === "snapshot") {
      receivedSnapshot = true;
      if (window !== window.top && message.databases.length) {
        // Cross-origin frames cannot read the embedding element.
        const title =
          window.frameElement?.getAttribute("title")?.trim() || document.title;
        message.frame = {
          title: title
            .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 96),
          host: location.host,
          path: location.pathname.slice(0, 160),
        };
      }
    }
    forward(message);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  if (message?.type === REQUEST_SNAPSHOT && attached) {
    refresh();
    respond(true);
  }
});

window.addEventListener("pagehide", () => {
  attached = false;
  if (port) {
    port.disconnect();
    port = undefined;
  } else if (chrome.runtime?.id) {
    // A suspended worker has already dropped this Port. Restore the remaining frames.
    void chrome.runtime.sendMessage({ type: REQUEST_SNAPSHOT }).catch(() => {});
  }
});
window.addEventListener("pageshow", () => {
  if (!attached) {
    attached = true;
    refresh();
  }
});
refresh();
