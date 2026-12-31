import { strict as assert } from "node:assert";
import { restoreInspection } from "../src/background/discovery";
import { tabState } from "../src/background/iconState";
import { INSPECT, REPORT, readReport } from "../src/shared/messaging/channel";
import { monitorAndNotifyBackground } from "../src/shared/web-sqlite/monitor";
import type { PageChange, PageLog, PageSnapshot } from "../src/shared/messages";
import type { DatabaseChange, LogEntry } from "../src/types/DB";

const page = new EventTarget();
Object.assign(globalThis, { window: page });
const snapshots: PageSnapshot[] = [];
const logs: PageLog[] = [];
const changes: PageChange[] = [];
page.addEventListener(REPORT, (event) => {
  const message = readReport(event);
  if (message?.type === "snapshot") {
    snapshots.push(message);
  } else if (message?.type === "changed") {
    changes.push(message);
  } else if (message) {
    logs.push(message);
  }
});

function connection() {
  const callbacks = new Set<(entry: LogEntry) => void>();
  const watchers = new Set<(change?: DatabaseChange) => void>();
  return {
    watchers,
    onChange(callback: (change?: DatabaseChange) => void) {
      watchers.add(callback);
      return () => watchers.delete(callback);
    },
    callbacks,
    query() {},
    exec() {},
    onLog(callback: (entry: LogEntry) => void) {
      callbacks.add(callback);
      return () => callbacks.delete(callback);
    },
  };
}
function snapshot(entries: Record<string, unknown>, event: string) {
  const sqlite = Object.freeze(Object.assign(Object.create(null), entries));
  Object.assign(page, { sqlite });
  page.dispatchEvent(new Event(event));
}
const last = () => snapshots[snapshots.length - 1];
const symbol = Symbol.for("web-sqlite-devtools.resolve");
const stop = monitorAndNotifyBackground();
assert.equal(last().status, "absent");
assert.equal(Reflect.get(page, symbol), undefined);
snapshot({}, "web-sqlite:ready");
assert.equal(last().status, "ready");
const first = connection();
snapshot({ ["__proto__"]: first }, "web-sqlite:opened");
const { name, instanceId } = last().databases[0];
assert.equal(name, "__proto__");
assert.equal(Reflect.get(page, symbol)(name, instanceId), first);
page.dispatchEvent(new Event(INSPECT));
assert.equal(first.callbacks.size, 1);
first.callbacks.forEach((fn) => fn({ level: "info", data: 3n }));
assert.equal(logs[0].message, "3");
assert.equal(logs[0].instanceId, instanceId);
first.callbacks.forEach((fn) =>
  fn({ level: "debug", data: { bind: [new Uint8Array(1024 * 1024)] } }),
);
assert.deepEqual(logs[1].message, { bind: ["BLOB · 1048576 B"] });
const data = { sql: "SELECT 1", source: "internal", role: "devTool" };
first.callbacks.forEach((fn) => fn({ level: "debug", data }));
assert.deepEqual(logs.at(-1)?.message, data);
first.watchers.forEach((fn) => fn());
const changed = {
  type: "changed",
  name,
  instanceId,
  tables: null,
  changeId: 1,
};
assert.deepEqual(changes, [changed]);
const tables = ["todos", "my notes", "__proto__"];
first.watchers.forEach((fn) => fn({ tables }));
assert.deepEqual(changes[1], { ...changed, tables, changeId: 2 });
page.dispatchEvent(new Event(INSPECT));
assert.equal(last().databases[0].changeId, 2);
for (const changeId of [-1, 1.5, "2", null]) {
  const detail = JSON.stringify({ ...changed, changeId });
  const safe = readReport(new CustomEvent(REPORT, { detail }));
  assert.ok(safe && !("changeId" in safe));
}
for (const tables of [undefined, [], "todos", ["todos", 2]]) {
  const detail = JSON.stringify({ ...changed, tables, frameId: 7 });
  assert.deepEqual(readReport(new CustomEvent(REPORT, { detail })), changed);
}

const top = { documentId: "A", frameId: 0, snapshot: last() };
snapshot({}, "web-sqlite:closed");
assert.equal(first.callbacks.size, 0);
assert.equal(first.watchers.size, 0);
const empty = { documentId: "B", frameId: 1, snapshot: last() };
assert.equal(tabState(2, [top, empty]).databases[0].documentId, "A");
const replacement = connection();
snapshot({ [name]: replacement }, "web-sqlite:opened");
assert.equal(Reflect.get(page, symbol)(name, instanceId), undefined);
assert.notEqual(last().databases[0].instanceId, instanceId);
stop();
assert.equal(replacement.callbacks.size, 0);
assert.equal(Reflect.get(page, symbol), undefined);

let legacyAttached = false;
Object.assign(page, {
  sqlite: { unrelated: true },
  __web_sqlite: {
    databases: { "foo.sqlite3.sqlite3": { db: first } },
    onDatabaseChange() {
      legacyAttached = true;
      return () => {
        legacyAttached = false;
      };
    },
  },
});
const detach = monitorAndNotifyBackground();
assert.equal(last().databases[0].name, "foo.sqlite3");
assert.equal(legacyAttached, true);
snapshot({ "foo.sqlite3": first, "": replacement }, "web-sqlite:ready");
assert.equal(last().databases[1].name, "");
assert.equal(
  Reflect.get(page, symbol)("", last().databases[1].instanceId),
  replacement,
);
assert.equal(legacyAttached, false);
assert.equal(first.callbacks.size, 1);
assert.equal(last().databases[0].name, "foo.sqlite3");
detach();
assert.equal(first.callbacks.size, 0);
assert.equal(first.watchers.size, 0);
assert.equal(readReport(new CustomEvent(REPORT, { detail: "{" })), undefined);
const forged = readReport(
  new CustomEvent(REPORT, {
    detail: JSON.stringify({
      ...last(),
      frame: { title: "Main page" },
      frameId: 0,
    }),
  }),
);
assert.ok(forged && !("frame" in forged) && !("frameId" in forged));
console.log("Discovery checks passed");

// The old MAIN observer must keep its instance IDs and exactly one log listener.
const injections: unknown[] = [];
Object.assign(globalThis, {
  location: { protocol: "https:" },
  chrome: {
    runtime: {
      getManifest: () => ({
        content_scripts: [
          { world: "MAIN", js: ["observer.js"] },
          { js: ["relay.js"] },
        ],
      }),
    },
    scripting: {
      executeScript: async (options: {
        func?: (inspect: string, report: string) => boolean | null;
        args: [string, string];
      }) => {
        if (options.func) {
          const missing = options.func(...options.args);
          const stop = monitorAndNotifyBackground();
          const existing = options.func(...options.args);
          stop();
          return [
            { documentId: "main", result: existing },
            { documentId: "child", result: missing },
            { documentId: "restricted", result: null },
          ];
        }
        injections.push(options);
        return [];
      },
    },
  },
});
assert.equal(await restoreInspection(42), true);
assert.deepEqual(injections, [
  {
    target: { tabId: 42, documentIds: ["child"] },
    world: "MAIN",
    files: ["observer.js"],
  },
  {
    target: { tabId: 42, documentIds: ["main", "child"] },
    world: "ISOLATED",
    files: ["relay.js"],
  },
]);
