import { strict as assert } from "node:assert";
import { test } from "node:test";
import { subscribeToTab, type TabState } from "../src/shared/messages";
import { tabState } from "../src/background/iconState";
import {
  databaseId,
  databaseFilename,
  databaseLabel,
  databaseTooltip,
  draftKey,
  selectionFor,
} from "../src/devtools/utils/databaseNames";

const page = {
  documentId: "top",
  frameId: 0,
  snapshot: {
    type: "snapshot" as const,
    status: "connected" as const,
    databases: [{ name: "users", instanceId: "1" }],
  },
};
const frame = { ...page, documentId: "child", frameId: 5 };
const state = tabState(42, [page, frame]);
const [top, child] = state.databases;
const id = databaseId(child);
assert.equal(selectionFor(state, id).target, child);
assert.notEqual(databaseLabel(top), databaseLabel(child));
assert.equal(selectionFor(tabState(42, [page]), id).target, undefined);
assert.match(
  selectionFor(tabState(42, [page]), id).unavailable || "",
  /Select a database/,
);

const drafts = new Map([[draftKey(child), "SELECT 1"]]);
const reopened = tabState(42, [
  page,
  {
    ...frame,
    snapshot: {
      ...frame.snapshot,
      databases: [{ name: "users", instanceId: "2" }],
    },
  },
]);
assert.equal(selectionFor(reopened, id).target, undefined);
assert.match(selectionFor(reopened, id).unavailable || "", /closed/);
const replacement = reopened.databases[1];
assert.equal(
  selectionFor(reopened, databaseId(replacement)).target,
  replacement,
);
assert.equal(drafts.get(draftKey(replacement)), "SELECT 1");
assert.equal(drafts.get(draftKey(top)), undefined);

const failed = tabState(42, [
  page,
  {
    ...frame,
    snapshot: {
      type: "snapshot",
      status: "error",
      error: "Inspection denied",
      databases: [],
    },
  },
]);
assert.equal(selectionFor(failed, id).error, "Inspection denied");
assert.equal(selectionFor(failed, databaseId(top)).target, failed.databases[0]);

const lone = tabState(42, [page]).databases[0];
for (const name of ["a%20b", "a b", "__proto__", "foo.sqlite3", ""]) {
  assert.equal(databaseLabel({ ...lone, name }), name || ".sqlite3");
  assert.equal(databaseFilename({ ...lone, name }), name + ".sqlite3");
}

test("only duplicate names show sources and changing labels preserves selection", () => {
  const named = {
    ...frame,
    snapshot: {
      ...frame.snapshot,
      frame: { title: "React todo list", host: "demo.test", path: "/react" },
    },
  };
  const alone = tabState(42, [named]);
  const db = alone.databases[0];
  assert.equal(databaseLabel(db), "users");
  assert.equal(
    databaseTooltip(db),
    "users · React todo list · demo.test/react · Frame 5",
  );
  const both = tabState(42, [page, named]);
  assert.deepEqual(both.databases.map(databaseLabel), [
    "users · Main page",
    "users · React todo list",
  ]);
  assert.equal(selectionFor(both, databaseId(db)).target, both.databases[1]);
  assert.equal(selectionFor(alone, databaseId(both.databases[1])).target, db);
});

test("ambiguous or reserved titles fall back to a unique path or frame ID", () => {
  const child = (frameId: number, title: string, path: string) => ({
    frameId,
    documentId: String(frameId),
    snapshot: { ...page.snapshot, frame: { title, host: "demo.test", path } },
  });
  const view = tabState(42, [
    page,
    child(1, "Tasks", "/a"),
    child(2, "Tasks", "/b"),
    child(3, "Tasks", "/b"),
    child(4, "Main page", "/"),
    child(5, "Frame 4", "/"),
    child(6, "/a", "/c"),
    child(7, "", "/notes"),
  ]);
  assert.deepEqual(
    view.databases.map((db) => db.source),
    [
      "Main page",
      "Frame 1",
      "Frame 2",
      "Frame 3",
      "Frame 4",
      "Frame 5",
      "/c",
      "/notes",
    ],
  );
});

test("a detached document and an initialized empty page have distinct messages", () => {
  const detached = tabState(42, []);
  const ready = tabState(42, [
    { ...page, snapshot: { type: "snapshot", status: "ready", databases: [] } },
  ]);
  assert.match(selectionFor(detached, id).unavailable || "", /Reconnecting/);
  assert.match(
    selectionFor(ready, id).unavailable || "",
    /No databases are open/,
  );
});

test("a worker disconnect recovers once per established connection, without retries on failed handshakes", (t) => {
  const panel = new EventTarget();
  const ports: { receive: (msg: TabState) => void; disconnect: () => void }[] =
    [];
  const runtime = {
    onMessage: { addListener() {}, removeListener() {} },
    connect() {
      const port = {
        receive: (_msg: TabState) => {},
        disconnect: () => {},
        onMessage: {
          addListener(fn: (msg: TabState) => void) {
            port.receive = fn;
          },
        },
        onDisconnect: {
          addListener(fn: () => void) {
            port.disconnect = fn;
          },
        },
      };
      ports.push(port);
      return port;
    },
  };
  Object.assign(globalThis, { window: panel, chrome: { runtime } });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "chrome");
  });
  const statuses: string[] = [];
  const stop = subscribeToTab(42, (view) => statuses.push(view.status));
  ports[0].receive(state);
  panel.dispatchEvent(new Event("focus"));
  assert.equal(ports.length, 1);
  ports[0].disconnect();
  assert.equal(ports.length, 2);
  ports[1].receive(state);
  assert.deepEqual(statuses, ["connected", "detached", "connected"]);
  ports[1].receive(tabState(42, []));
  panel.dispatchEvent(new Event("focus"));
  assert.equal(ports.length, 3);
  ports[2].disconnect();
  assert.equal(ports.length, 3);
  panel.dispatchEvent(new Event("pageshow"));
  ports[3].receive(state);
  stop();
  panel.dispatchEvent(new Event("focus"));
  assert.equal(ports.length, 4);
});
