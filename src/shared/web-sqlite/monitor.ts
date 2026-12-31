import type { DBInterface } from "../../types/DB";
import type { InspectedGlobals, WebSqliteNamespace } from "../../types/global";
import type { PageMessage } from "../messages";

// Keep this MAIN script self-contained so page CSP cannot block a dynamic import.
const resolverKey = Symbol.for("web-sqlite-devtools.resolve");
const signals = [
  "web-sqlite:ready",
  "web-sqlite:opened",
  "web-sqlite:closed",
  "web-sqlite-devtools:inspect",
];

const instanceIds = new WeakMap<DBInterface, string>();
function identify(db: DBInterface): string {
  let id = instanceIds.get(db);
  if (!id) {
    id = crypto.getRandomValues(new Uint32Array(4)).join("-");
    instanceIds.set(db, id);
  }
  return id;
}

function readPage() {
  const page = window as InspectedGlobals;
  const snapshot = page.sqlite;
  // Ignore unrelated globals. The library publishes a frozen null-prototype dictionary.
  if (
    snapshot
    && Object.getPrototypeOf(snapshot) === null
    && Object.isFrozen(snapshot)
  ) {
    return { entries: Object.entries(snapshot), legacy: undefined };
  }
  const legacy = page.__web_sqlite;
  if (legacy?.databases && typeof legacy.databases === "object") {
    const entries = Object.entries(legacy.databases).map(
      ([filename, record]): [string, DBInterface] => [
        filename.replace(/\.sqlite3$/, ""),
        record.db,
      ],
    );
    return { entries, legacy };
  }
  return undefined;
}

function report(message: PageMessage): void {
  const detail = JSON.stringify(message, (_, value) => {
    if (
      (ArrayBuffer.isView(value) || value instanceof ArrayBuffer)
      && value.byteLength > 1024
    ) {
      return "BLOB · " + value.byteLength + " B";
    }
    return typeof value === "bigint" ? String(value) : value;
  });
  window.dispatchEvent(
    new CustomEvent("web-sqlite-devtools:report", { detail }),
  );
}

type Observation = {
  db: DBInterface;
  instanceId: string;
  changeId?: number;
  unsubscribe: () => void;
};

export function monitorAndNotifyBackground(): () => void {
  const active = new Map<string, Observation>();
  let legacy: WebSqliteNamespace | undefined;
  let unsubscribeLegacy: (() => void) | undefined;

  // executeScript runs outside this closure. Recheck the live reference before each operation.
  function resolve(name: string, id: string) {
    const observed = active.get(name);
    if (observed?.instanceId !== id) {
      return undefined;
    }
    return readPage()?.entries.find(
      ([key, db]) => key === name && db === observed.db,
    )?.[1];
  }

  function reconcile(entries: Map<string, DBInterface>) {
    for (const [name, old] of active) {
      if (entries.get(name) !== old.db) {
        active.delete(name);
        old.unsubscribe();
      }
    }
    for (const [name, db] of entries) {
      if (active.has(name)) {
        continue;
      }
      const instanceId = identify(db);
      const unsubscribe = db.onLog(({ level, data }) => {
        if (active.get(name)?.db === db) {
          try {
            report({
              type: "log-entry",
              name,
              instanceId,
              level,
              message: data,
              timestamp: Date.now(),
            });
          } catch {
            // A cyclic log payload must not interrupt application SQL.
          }
        }
      });
      const stopChanges = db.onChange?.((change) => {
        const observed = active.get(name);
        if (observed?.db === db) {
          observed.changeId = (observed.changeId ?? 0) + 1;
          report({
            type: "changed",
            name,
            instanceId,
            changeId: observed.changeId,
            tables: change?.tables ?? null,
          });
        }
      });
      active.set(name, {
        db,
        instanceId,
        changeId: stopChanges ? 0 : undefined,
        unsubscribe: () => {
          stopChanges?.();
          unsubscribe();
        },
      });
    }
  }

  function sync() {
    try {
      const page = readPage();
      if (legacy !== page?.legacy) {
        unsubscribeLegacy?.();
        legacy = page?.legacy;
        unsubscribeLegacy = legacy?.onDatabaseChange?.(sync);
      }
      const entries = new Map(page?.entries);
      for (const db of entries.values()) {
        if (
          typeof db?.query !== "function"
          || typeof db.exec !== "function"
          || typeof db.onLog !== "function"
        ) {
          throw new Error("Incompatible Web SQLite connection");
        }
      }
      reconcile(entries);
      if (active.size && Reflect.get(window, resolverKey) !== resolve) {
        Object.defineProperty(window, resolverKey, {
          value: resolve,
          configurable: true,
        });
      }
      report({
        type: "snapshot",
        status: !page ? "absent" : active.size ? "connected" : "ready",
        databases: Array.from(active, ([name, { instanceId, changeId }]) => ({
          name,
          instanceId,
          changeId,
        })),
      });
    } catch (error) {
      reconcile(new Map());
      report({
        type: "snapshot",
        status: "error",
        error: String(error),
        databases: [],
      });
    }
  }

  for (const signal of signals) {
    window.addEventListener(signal, sync);
  }
  sync();
  return () => {
    for (const signal of signals) {
      window.removeEventListener(signal, sync);
    }
    if (Reflect.get(window, resolverKey) === resolve) {
      Reflect.deleteProperty(window, resolverKey);
    }
    unsubscribeLegacy?.();
    reconcile(new Map());
  };
}
