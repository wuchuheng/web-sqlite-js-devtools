import type {
  ChangeMessage,
  DatabaseTarget,
  LogEntryMessage,
} from "@/shared/messages";

let selected: DatabaseTarget | undefined;
const listeners = new Set<() => void>();
export type SessionLog = LogEntryMessage & {
  migration?: string;
  previousMigration?: string;
};
const empty: SessionLog[] = [];
let migration: string | undefined;
export const logLimits = [100, 500, 1000, 5000] as const;
const preference = import.meta.env?.SQLITE_SDK
  ? "web-sqlite-devtools:log-limit"
  : "panel-log-limit";
function readLimit() {
  try {
    const saved = Number(window.localStorage.getItem(preference));
    return logLimits.find((value) => value === saved) ?? 500;
  } catch {
    return 500;
  }
}
let capacity = readLimit();
export const logLimit = () => capacity;
let entries: SessionLog[] = [];
let first = 0;
let snapshot: SessionLog[] | undefined;

function orderedEntries() {
  snapshot ??= entries.slice(first).concat(entries.slice(0, first));
  return snapshot;
}

function replaceEntries(next: SessionLog[] = []) {
  entries = next;
  first = 0;
  snapshot = undefined;
  listeners.forEach((notify) => notify());
}

export function setLogLimit(limit: number) {
  const next = logLimits.find((value) => value === limit);
  if (!next || next === capacity) {
    return;
  }
  capacity = next;
  replaceEntries(orderedEntries().slice(-capacity));
  try {
    window.localStorage.setItem(preference, String(capacity));
  } catch {
    // Keep the preference in this panel when persistent storage is unavailable.
  }
}
let revision = 0;
let broadRevision = 0;
let lastChangeId: number | undefined;
const tableRevisions = new Map<string, number>();

export function receiveChange(
  target: DatabaseTarget & Pick<ChangeMessage, "tables">,
) {
  if (currentSelection(target)) {
    let tables = target.tables;
    if (target.changeId !== undefined) {
      if (lastChangeId !== undefined && target.changeId <= lastChangeId) {
        return;
      }
      // A gap means the worker missed changes whose table names are unknown.
      if (lastChangeId === undefined || target.changeId !== lastChangeId + 1) {
        tables = null;
      }
      lastChangeId = target.changeId;
    }
    revision++;
    if (tables?.length) {
      for (const name of tables) {
        tableRevisions.set(name, revision);
      }
    } else {
      broadRevision = revision;
      tableRevisions.clear();
    }
    listeners.forEach((notify) => notify());
  }
}

/** Omit table for all commits, or pass null for schema and unscoped changes only. */
export function selectedRevision(
  target?: DatabaseTarget | null,
  table?: string | null,
) {
  if (!currentSelection(target)) {
    return 0;
  }
  if (table === undefined) {
    return revision;
  }
  return table === null
    ? broadRevision
    : (tableRevisions.get(table) ?? broadRevision);
}

export function currentSelection(target?: DatabaseTarget | null) {
  if (
    selected
    && target
    && selected.tabId === target.tabId
    && selected.frameId === target.frameId
    && selected.documentId === target.documentId
    && selected.instanceId === target.instanceId
    && selected.name === target.name
  ) {
    return selected;
  }
  return undefined;
}

export function selectTarget(target?: DatabaseTarget | null) {
  if (target && currentSelection(target)) {
    if (target.changeId !== undefined) {
      receiveChange(target);
    }
    return;
  }
  if (!selected && !target) {
    return;
  }
  // A → B → A must invalidate work still pending from the first selection.
  selected = target ? { ...target } : undefined;
  lastChangeId = target?.changeId;
  revision = broadRevision = 0;
  tableRevisions.clear();
  migration = undefined;
  replaceEntries();
}

export function clearLogs(target?: DatabaseTarget | null) {
  if (currentSelection(target)) {
    replaceEntries();
  }
}

export function observeMigration(
  target: DatabaseTarget,
  version: string,
  mode: string,
) {
  if (!currentSelection(target)) {
    return;
  }
  const next = version + (mode === "dev" ? " Dev" : "");
  const previousMigration = migration;
  migration = next;
  if (previousMigration && previousMigration !== next) {
    appendLog({
      ...target,
      database: target.name,
      type: "log-entry",
      level: "info",
      timestamp: Date.now(),
      message: "Migration",
      previousMigration,
    });
  }
}

function appendLog(entry: SessionLog) {
  const next = migration ? { ...entry, migration } : entry;
  if (entries.length < capacity) {
    entries.push(next);
  } else {
    entries[first] = next;
    first = (first + 1) % capacity;
  }
  // Readers and paused lists hold immutable snapshots. Appending never copies
  // the entire ring until a subscriber actually asks for the next view.
  snapshot = undefined;
  listeners.forEach((notify) => notify());
}

export function receiveLog(message: LogEntryMessage) {
  if (currentSelection(message)) {
    appendLog(message);
  }
}

export function selectedLogs(target?: DatabaseTarget | null) {
  return currentSelection(target) ? orderedEntries() : empty;
}

export function subscribeToLogs(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
