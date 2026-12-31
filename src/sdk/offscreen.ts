import { tabState } from "../background/iconState";
import { isDatabaseFile, isSQLite } from "../devtools/services/databaseService";
import type { DatabaseTarget } from "../shared/messages";
import { INSPECT, REPORT, readReport } from "../shared/messaging/channel";
import { monitorAndNotifyBackground } from "../shared/web-sqlite/monitor";
import { operations, portName } from "./operations";

type Port = chrome.runtime.Port;
type Request = {
  id: number;
  operation: keyof typeof operations;
  args: unknown[];
  database: DatabaseTarget;
};

const documentId = crypto.randomUUID();
const panelURL = chrome.runtime.getURL("web-sqlite-devtools/panel.html");
const panels = new Set<Port>();
let databases: DatabaseTarget[] = [];
let stop: (() => void) | undefined;

function detach(port: Port) {
  if (panels.delete(port) && !panels.size) {
    window.removeEventListener(REPORT, report);
    stop?.();
    stop = undefined;
    databases = [];
  }
}

function send(port: Port, message: unknown) {
  if (!panels.has(port)) {
    return;
  }
  try {
    port.postMessage(message);
  } catch {
    detach(port);
    port.disconnect();
  }
}

function report(event: Event) {
  const message = readReport(event);
  if (!message) {
    return;
  }
  if (message.type === "snapshot") {
    const state = tabState(-1, [{ documentId, frameId: 0, snapshot: message }]);
    databases = state.databases;
    for (const port of panels) {
      send(port, state);
    }
    return;
  }
  const target = databases.find(
    (db) => db.name === message.name && db.instanceId === message.instanceId,
  );
  if (!target) {
    return;
  }
  const update =
    message.type === "changed"
      ? { ...target, ...message }
      : { ...target, ...message, database: target.name };
  for (const port of panels) {
    send(port, update);
  }
}

function current(input: DatabaseTarget) {
  if (
    input?.documentId !== documentId
    || input.tabId !== -1
    || input.frameId !== 0
  ) {
    return undefined;
  }
  const target = databases.find(
    (db) => db.name === input.name && db.instanceId === input.instanceId,
  );
  const resolve = Reflect.get(
    window,
    Symbol.for("web-sqlite-devtools.resolve"),
  );
  return target && resolve?.(target.name, target.instanceId)
    ? target
    : undefined;
}

// Derive the physical directory from SQLite, including older flat layouts.
async function bindFile({ operation, args }: Request, target: DatabaseTarget) {
  const path = args[0];
  const denied = new Error(
    "This path is outside the selected database or protected.",
  );
  if (
    typeof path !== "string"
    || path.split("/").some((p) => !p || p === "." || p === "..")
  ) {
    throw denied;
  }
  const scope = await operations.inspectDatabase(target, '{"type":"storage"}');
  if (!scope.data) {
    throw new Error(scope.error || denied.message);
  }
  const { directory, activeFile, metadataFile } = JSON.parse(scope.data);
  const active = directory + "/" + activeFile;
  if (
    !path.startsWith(directory + "/")
    && !(operation === "listOpfsInPage" && path === directory)
  ) {
    throw denied;
  }
  if (operation === "listOpfsInPage") {
    args[1] = active;
    args[2] = directory + "/" + metadataFile;
  } else if (operation === "saveFileInPage") {
    if (args[2] && path !== active) {
      throw denied;
    }
    args[1] = target;
  } else if (operation === "capture") {
    if (args[4]) {
      if (path !== active) {
        throw denied;
      }
      args[4] = {
        target,
        filename: (args[4] as { filename: string }).filename,
      };
    }
    if (!isSQLite(path)) {
      throw denied;
    }
    args[1] = JSON.stringify([target.instanceId, path, args[1]]);
  } else if (
    operation === "deleteFileInPage"
    || operation === "deleteDirectoryInPage"
  ) {
    if (isDatabaseFile(path) || active.startsWith(path + "/")) {
      throw denied;
    }
    args[1] = target;
  }
}

async function respond(port: Port, request: Request) {
  if (!Number.isSafeInteger(request?.id)) {
    return;
  }
  const { id, operation, database, args } = request;
  const stale = { id, error: "The selected connection closed.", stale: true };
  try {
    if (
      typeof operation !== "string"
      || !Object.hasOwn(operations, operation)
      || !Array.isArray(args)
    ) {
      throw new Error("Invalid inspection request.");
    }
    const target = current(database);
    if (!target) {
      send(port, stale);
      return;
    }
    if (
      operation === "inspectDatabase"
      || operation === "mutate"
      || operation === "inPage"
    ) {
      args[0] = target;
    } else {
      await bindFile(request, target);
      if (!panels.has(port) || !current(target)) {
        send(port, stale);
        return;
      }
    }
    const result = await Reflect.apply(operations[operation], undefined, args);
    send(port, current(target) ? { id, result: result ?? null } : stale);
  } catch (error) {
    send(port, current(database) ? { id, error: String(error) } : stale);
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== portName) {
    return;
  }
  if (
    port.sender?.id !== chrome.runtime.id
    || port.sender.url?.split("#")[0] !== panelURL
  ) {
    port.disconnect();
    return;
  }
  if (!panels.size) {
    window.addEventListener(REPORT, report);
    stop = monitorAndNotifyBackground();
  }
  panels.add(port);
  port.onDisconnect.addListener(() => detach(port));
  port.onMessage.addListener((request: Request) => void respond(port, request));
  window.dispatchEvent(new Event(INSPECT));
});
