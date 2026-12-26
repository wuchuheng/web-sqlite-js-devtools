import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import type {
  DatabaseTarget,
  LogEntryMessage,
  PageSnapshot,
} from "../../shared/messages";
import { monitorAndNotifyBackground } from "../../shared/web-sqlite/monitor";
import { execSQL, getDbVersion, queryTableData } from "./databaseService";
import { receiveLog, selectedLogs, selectTarget } from "./inspectionSession";

test("only the selected document and live instance receive commands, replies and logs", async (t) => {
  const page = new EventTarget();
  const frame = { tabId: 3, frameId: 4, documentId: "child" };
  let replyDocument = frame.documentId;
  let calls = 0;
  const db = {
    query: async (sql: string) =>
      sql.startsWith("SELECT COUNT") ? [{ total: 1 }] : [{ marker: "child" }],
    exec: async () => ({ changes: ++calls }),
    onLog: () => () => {},
  };
  const name = "foo.sqlite3";
  const snapshot = (instance: typeof db) =>
    Object.freeze(Object.assign(Object.create(null), { [name]: instance }));
  const legacy = {
    databases: {
      "foo.sqlite3.sqlite3": { db, migrationSQL: new Map([["2.0.0", ""]]) },
    },
  };
  Object.assign(page, { sqlite: snapshot(db), __web_sqlite: legacy });
  let instances: PageSnapshot["databases"] = [];
  page.addEventListener("web-sqlite-devtools:report", (event) => {
    const message = JSON.parse((event as CustomEvent).detail);
    if (message.type === "snapshot") {
      instances = message.databases;
    }
  });
  const executeScript = async (injection: {
    target: unknown;
    world: string;
    args: unknown[];
    func: (...args: unknown[]) => Promise<unknown>;
  }) => {
    deepStrictEqual(injection.target, {
      tabId: frame.tabId,
      documentIds: [frame.documentId],
    });
    equal(injection.world, "MAIN");
    const result = await injection.func(...injection.args);
    return [{ frameId: frame.frameId, documentId: replyDocument, result }];
  };
  Object.assign(globalThis, {
    window: page,
    chrome: {
      devtools: { inspectedWindow: { tabId: frame.tabId } },
      scripting: { executeScript },
    },
  });
  const stop = monitorAndNotifyBackground();
  t.after(() => {
    selectTarget();
    stop();
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "chrome");
  });

  const target: DatabaseTarget = { ...frame, ...instances[0] };
  equal(target.name, name);
  const other = { ...target, documentId: "main", frameId: 0 };
  selectTarget(target);
  const response = await queryTableData(target, "SELECT * FROM markers", 10, 0);
  deepStrictEqual(response.data?.rows, [{ marker: "child" }]);
  equal((await getDbVersion(target)).data?.version, "2.0.0");
  ok((await execSQL(other, "wrong frame")).stale);
  equal(calls, 0);

  const log: LogEntryMessage = {
    ...target,
    type: "log-entry",
    database: name,
    level: "debug",
    message: "test",
    timestamp: 1,
  };
  receiveLog({ ...log, ...other });
  receiveLog({ ...log, instanceId: "other" });
  receiveLog(log);
  deepStrictEqual(selectedLogs(target), [log]);
  const pending = execSQL(target, "original");
  selectTarget(other);
  selectTarget(target);
  ok((await pending).stale);
  deepStrictEqual(selectedLogs(target), []);
  equal(calls, 1);

  replyDocument = "other";
  ok((await getDbVersion(target)).stale);
  replyDocument = frame.documentId;
  const previous = queryTableData(target, "SELECT * FROM markers", 10, 0);
  Object.assign(page, { sqlite: snapshot({ ...db }) });
  page.dispatchEvent(new Event("web-sqlite:opened"));
  ok((await previous).stale);
  ok((await execSQL(target, "closed instance")).stale);
  equal(calls, 1);
  selectTarget({ ...frame, ...instances[0] });
  const replacement = await execSQL(
    { ...frame, ...instances[0] },
    "replacement",
  );
  equal(replacement.data?.changes, 2);

  Reflect.deleteProperty(page, "sqlite");
  page.dispatchEvent(new Event("web-sqlite:ready"));
  const restored = { ...frame, ...instances[0] };
  selectTarget(restored);
  equal((await execSQL(restored, "legacy")).data?.changes, 3);
  stop();
  ok((await execSQL(restored, "detached")).stale);
  equal(calls, 3);
});
