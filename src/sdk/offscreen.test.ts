import { deepEqual, equal, match, ok } from "node:assert/strict";
import { test } from "node:test";
import type { DatabaseTarget, TabState } from "../shared/messages";
import { portName } from "./operations";

type Reply = { id: number; result?: unknown; error?: string; stale?: boolean };
const panelURL = "chrome-extension://local/web-sqlite-devtools/panel.html";
let connect: (port: unknown) => void;

function panel(url = panelURL, id = "local", name = portName) {
  let receive: (request: unknown) => void;
  let close: () => void;
  let reply: (value: Reply) => void;
  let sequence = 0;
  const states: TabState[] = [];
  const port = {
    sender: { id, url },
    name,
    rejected: false,
    disconnect() {
      this.rejected = true;
    },
    onMessage: { addListener: (fn: typeof receive) => (receive = fn) },
    onDisconnect: { addListener: (fn: typeof close) => (close = fn) },
    postMessage(message: TabState | Reply) {
      const value = JSON.parse(JSON.stringify(message));
      if ("id" in message) {
        reply(value);
      } else {
        states.push(value);
      }
    },
    states,
    close: () => close(),
    request(database: DatabaseTarget, operation: string, ...args: unknown[]) {
      return new Promise<Reply>((resolve) => {
        reply = resolve;
        receive({ id: ++sequence, database, operation, args });
      });
    },
  };
  connect(port);
  return port;
}

test("only the bundled panel can address a live offscreen instance and its own files", async (t) => {
  const page = new EventTarget();
  const onConnect = { addListener: (fn: typeof connect) => (connect = fn) };
  const getURL = (path: string) => "chrome-extension://local/" + path;
  Object.assign(globalThis, {
    window: page,
    chrome: { runtime: { id: "local", getURL, onConnect } },
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "chrome");
  });
  let subscriptions = 0;
  const writes: string[] = [];
  const database = (name: string) => ({
    query: async () => [{ file: "/" + name + "/versions/0.0.0.sqlite3" }],
    exec: async () => ({ changes: writes.push(name) }),
    onLog() {
      subscriptions++;
      return () => subscriptions--;
    },
  });
  const open = () => {
    const dbs = { a: database("a"), b: database("b") };
    const sqlite = Object.freeze(Object.assign(Object.create(null), dbs));
    Object.assign(page, { sqlite });
    page.dispatchEvent(new Event("web-sqlite:opened"));
  };
  open();
  await import("./offscreen");
  ok(panel(panelURL, "foreign").rejected);
  ok(panel(panelURL + "?other").rejected);
  equal(panel(panelURL, "local", "unrelated").states.length, 0);
  equal(subscriptions, 0);

  const first = panel(panelURL + "#/openedDB");
  const second = panel();
  const [a, b] = first.states[0].databases;
  equal(subscriptions, 2);
  const exec = (target: DatabaseTarget) =>
    first.request(
      target,
      "inspectDatabase",
      b,
      '{"type":"exec","sql":"INSERT"}',
    );
  equal((await exec(a)).id, 1);
  deepEqual(writes, ["a"]);
  ok((await exec({ ...a, documentId: "other" })).stale);
  ok((await exec({ ...a, tabId: 1 })).stale);
  ok((await first.request(a, "constructor")).error);
  for (const path of [
    "a/../b/x",
    "b/x",
    "a.sqlite3/x",
    "a/versions",
    "a/x.db-wal",
  ]) {
    const reply = await first.request(a, "deleteFileInPage", path);
    match(reply.error ?? "", /outside|protected/);
  }
  open();
  ok((await exec(a)).stale);
  deepEqual(writes, ["a"]);
  first.close();
  equal(subscriptions, 2);
  second.close();
  equal(subscriptions, 0);
  equal(
    Reflect.get(page, Symbol.for("web-sqlite-devtools.resolve")),
    undefined,
  );
});
