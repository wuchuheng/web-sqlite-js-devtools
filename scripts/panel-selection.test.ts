import { strict as assert } from "node:assert";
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
  /unavailable/,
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
