import type { DatabaseTarget, LogEntryMessage } from "@/shared/messages";

let selected: DatabaseTarget | undefined;
const listeners = new Set<() => void>();
const empty: LogEntryMessage[] = [];
let entries: LogEntryMessage[] = empty;
let revision = 0;

export function receiveChange(target: DatabaseTarget) {
  if (currentSelection(target)) {
    revision++;
    listeners.forEach((notify) => notify());
  }
}

export function selectedRevision(target?: DatabaseTarget | null) {
  return currentSelection(target) ? revision : 0;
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
  if (currentSelection(target) || (!selected && !target)) {
    return;
  }
  // A → B → A must invalidate work still pending from the first selection.
  selected = target ? { ...target } : undefined;
  revision = 0;
  entries = empty;
  listeners.forEach((notify) => notify());
}

export function clearLogs(target?: DatabaseTarget | null) {
  if (currentSelection(target)) {
    entries = empty;
    listeners.forEach((notify) => notify());
  }
}

export function receiveLog(message: LogEntryMessage) {
  if (currentSelection(message)) {
    entries = [...entries.slice(-499), message];
    listeners.forEach((notify) => notify());
  }
}

export function selectedLogs(target?: DatabaseTarget | null) {
  return currentSelection(target) ? entries : empty;
}

export function subscribeToLogs(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
