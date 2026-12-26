import type { PageSnapshot, TabState } from "../../shared/messages";

export type DocumentSnapshot = {
  documentId: string;
  frameId: number;
  snapshot: PageSnapshot;
};

/** A document can replace its own list without affecting any sibling frame. */
export function tabState(
  tabId: number,
  sessions: Iterable<DocumentSnapshot>,
): TabState {
  const docs: TabState["docs"] = [];
  const databases: TabState["databases"] = [];
  for (const { documentId, frameId, snapshot } of sessions) {
    const { status, error } = snapshot;
    docs.push({ documentId, frameId, status, error });
    for (const { name, instanceId } of snapshot.databases) {
      databases.push({ tabId, frameId, documentId, name, instanceId });
    }
  }
  const failed = docs.find((doc) => doc.status === "error");
  const status = databases.length
    ? "connected"
    : failed
      ? "error"
      : docs.some((doc) => doc.status === "ready")
        ? "ready"
        : docs.length
          ? "absent"
          : "detached";
  return { tabId, docs, databases, status, error: failed?.error };
}

export function setTabIcon(tabId: number, active: boolean) {
  const suffix = active ? "" : "-inactive";
  const path = Object.fromEntries(
    [16, 32, 48, 128].map((size) => [
      size,
      "img/logo-" + size + suffix + ".png",
    ]),
  );
  void chrome.action.setIcon({ tabId, path }).catch(() => {
    // A tab can close before its last Port disconnects.
  });
}
