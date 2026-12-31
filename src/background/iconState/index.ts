import type {
  DatabaseTarget,
  PageSnapshot,
  TabState,
} from "../../shared/messages";

export type DocumentSnapshot = {
  documentId: string;
  frameId: number;
  snapshot: PageSnapshot;
};

function describeSources(group: DatabaseTarget[]) {
  const counts = new Map<string, number>();
  for (const { frame } of group) {
    if (frame) {
      for (const text of new Set([frame.title, frame.path])) {
        counts.set(text, (counts.get(text) ?? 0) + 1);
      }
    }
  }
  // A page can supply a title identical to another frame's path or fallback label.
  const unique = (text?: string) =>
    text
    && text !== "/"
    && !/^(Main page|Frame \d+)$/i.test(text)
    && counts.get(text) === 1;

  for (const db of group) {
    db.source = db.frameId
      ? ([db.frame?.title, db.frame?.path].find(unique)
        ?? `Frame ${db.frameId}`)
      : "Main page";
  }
}

/** A document can replace its own list without affecting any sibling frame. */
export function tabState(
  tabId: number,
  sessions: Iterable<DocumentSnapshot>,
): TabState {
  const docs: TabState["docs"] = [];
  const databases: TabState["databases"] = [];
  const groups = new Map<string, DatabaseTarget[]>();
  for (const { documentId, frameId, snapshot } of sessions) {
    const { status, error } = snapshot;
    docs.push({ documentId, frameId, status, error });
    for (const { name, instanceId, changeId } of snapshot.databases) {
      const db = {
        tabId,
        frameId,
        documentId,
        name,
        instanceId,
        ...(changeId !== undefined && { changeId }),
        frame: snapshot.frame,
      };
      databases.push(db);
      const group = groups.get(name);
      if (group) {
        group.push(db);
      } else {
        groups.set(name, [db]);
      }
    }
  }
  for (const group of groups.values()) {
    if (group.length > 1) {
      describeSources(group);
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
