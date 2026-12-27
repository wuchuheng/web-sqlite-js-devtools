import { strict as assert } from "node:assert";
import { test } from "node:test";
import { subscribeToTab, type TabState } from "../src/shared/messages";
import { tabState } from "../src/background/iconState";
import {
  databaseId,
  databaseFilename,
  databaseLabel,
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

for (const name of ["a%20b", "a b", "__proto__", "foo.sqlite3", ""]) {
  assert.equal(databaseLabel({ ...top, name }), name || ".sqlite3");
  assert.equal(databaseFilename({ ...top, name }), name + ".sqlite3");
}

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
