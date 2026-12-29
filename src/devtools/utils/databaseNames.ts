import type { DatabaseTarget, TabState } from "@/shared/messages";

// Chrome document IDs and observer IDs are URL-safe. Names never enter the route.
export const databaseId = (target: DatabaseTarget) =>
  `${target.documentId}:${target.instanceId}`;

export const databaseName = (target: DatabaseTarget) =>
  target.name || ".sqlite3";

export const databaseLabel = (target: DatabaseTarget) =>
  target.source
    ? `${databaseName(target)} · ${target.source}`
    : databaseName(target);

export const databaseTooltip = (target: DatabaseTarget) => {
  if (!target.frameId) {
    return databaseLabel(target);
  }
  const { frame, frameId } = target;
  return [
    databaseName(target),
    frame?.title,
    frame && frame.host + frame.path,
    `Frame ${frameId}`,
  ]
    .filter(Boolean)
    .join(" · ");
};

export const databaseFilename = (target: DatabaseTarget) =>
  `${target.name}.sqlite3`;

export const draftKey = (target: DatabaseTarget) =>
  `${target.documentId}:${target.name}`;

export function selectionFor(state: TabState | undefined, id?: string) {
  const target = state?.databases.find((db) => databaseId(db) === id);
  if (!id || !state || target) {
    return { target };
  }

  const doc = state.docs.find((item) => item.documentId === id.split(":")[0]);
  if (doc?.status === "error" || (!doc && state.status === "error")) {
    return {
      error: doc?.error || state.error || "Unable to inspect the document.",
    };
  }
  if (!doc || doc.status === "absent") {
    if (state.databases.length) {
      return {
        unavailable:
          "The page or frame changed. Select a database to continue.",
      };
    }
    if (state.status === "ready") {
      return { unavailable: "Web SQLite is ready. No databases are open." };
    }
    return {
      unavailable:
        state.status === "detached"
          ? "Reconnecting to the inspected page…"
          : "Waiting for Web SQLite on the current page…",
    };
  }
  return {
    unavailable:
      "The selected database closed. Select an open database to continue.",
  };
}
