import type { Instance, PageMessage, PageLog } from "../messages";

// Only strings cross the DOM boundary. Never forward page-supplied routing data.
export const REPORT = "web-sqlite-devtools:report";
export const INSPECT = "web-sqlite-devtools:inspect";

function isInstance(value: unknown): value is Instance {
  return (
    !!value
    && typeof value === "object"
    && "name" in value
    && typeof value.name === "string"
    && "instanceId" in value
    && typeof value.instanceId === "string"
    && value.instanceId.length > 0
  );
}

function identity({ name, instanceId, changeId }: Instance): Instance {
  return changeId !== undefined
    && Number.isSafeInteger(changeId)
    && changeId >= 0
    ? { name, instanceId, changeId }
    : { name, instanceId };
}

export function readReport(event: Event): PageMessage | undefined {
  if (!(event instanceof CustomEvent) || typeof event.detail !== "string") {
    return undefined;
  }

  let message;
  try {
    message = JSON.parse(event.detail);
  } catch {
    return undefined;
  }
  if (
    message?.type === "snapshot"
    && Array.isArray(message.databases)
    && message.databases.every(isInstance)
    && ["ready", "absent", "connected", "error"].includes(message.status)
    && (message.status === "connected"
      ? message.databases.length > 0
      : message.databases.length === 0)
    && (message.error === undefined || typeof message.error === "string")
  ) {
    return {
      type: "snapshot",
      status: message.status,
      error: message.error,
      databases: message.databases.map(identity),
    };
  }
  if (message?.type === "changed" && isInstance(message)) {
    const tables = "tables" in message ? message.tables : null;
    return {
      type: "changed",
      ...identity(message),
      tables:
        Array.isArray(tables)
        && tables.length > 0
        && tables.every((name) => typeof name === "string" && name.length > 0)
          ? tables
          : null,
    };
  }
  if (
    message?.type === "log-entry"
    && ["info", "warn", "debug", "error"].includes(message.level)
    && Number.isFinite(message.timestamp)
    && isInstance(message)
  ) {
    const {
      name,
      instanceId,
      level,
      timestamp,
      message: data,
    } = message as PageLog;
    return {
      type: "log-entry",
      name,
      instanceId,
      level,
      timestamp,
      message: data,
    };
  }
  return undefined;
}
