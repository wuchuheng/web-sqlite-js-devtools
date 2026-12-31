import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import { test } from "node:test";
import type {
  DatabaseTarget,
  LogEntryMessage,
  PageSnapshot,
} from "../../shared/messages";
import { monitorAndNotifyBackground } from "../../shared/web-sqlite/monitor";
import {
  execSQL,
  executeSQL,
  getDatabaseInfo,
  getDbVersion,
  getStorage,
  getOpfsFiles,
  deleteOpfsDirectory,
  deleteOpfsFile,
  downloadOpfsFile,
  exportCurrent,
  getDatabaseOverview,
  getObjects,
  getTableCounts,
  getDatabaseSummary,
  activeVersion,
  getFileContent,
  getReleases,
  getTableList,
  previewSeed,
  queryTableData,
} from "./databaseService";
import {
  currentSelection,
  receiveLog,
  observeMigration,
  receiveChange,
  selectedRevision,
  clearLogs,
  selectedLogs,
  selectTarget,
} from "./inspectionSession";

test("same-instance snapshots keep logs and only invalidate reads for missed changes", (t) => {
  const target = {
    tabId: 1,
    frameId: 5,
    documentId: "doc",
    instanceId: "a",
    name: "db",
    changeId: 3,
  };
  selectTarget(target);
  t.after(() => selectTarget());
  const selection = currentSelection(target);
  receiveLog({
    ...target,
    database: "db",
    type: "log-entry",
    message: "retained",
    timestamp: 1,
    level: "info",
  });
  const logs = selectedLogs(target);
  selectTarget({ ...target });
  equal(currentSelection(target), selection);
  equal(selectedRevision(target), 0);
  receiveChange({ ...target, changeId: 4, tables: ["todos"] });
  selectTarget({ ...target, changeId: 4 });
  selectTarget(target);
  equal(selectedRevision(target, "todos"), 1);
  equal(selectedRevision(target, "other"), 0);
  selectTarget({ ...target, changeId: 5 });
  receiveChange({ ...target, changeId: 5, tables: ["todos"] });
  equal(selectedRevision(target, "other"), 2);
  receiveChange({ ...target, changeId: 7, tables: ["todos"] });
  equal(selectedRevision(target, "other"), 3);
  equal(selectedLogs(target), logs);
  equal(currentSelection(target), selection);
});

test("table revisions retain every touched table until an unscoped change or a new connection", (t) => {
  const target = {
    tabId: 1,
    frameId: 0,
    documentId: "doc",
    instanceId: "a",
    name: "db",
  };
  const other = { ...target, instanceId: "b" };
  selectTarget(target);
  t.after(() => selectTarget());
  receiveChange({ ...other, tables: ["users"] });
  equal(selectedRevision(target), 0);
  receiveChange({ ...target, tables: ["users", "items"] });
  receiveChange({ ...target, tables: ["items"] });
  equal(selectedRevision(target), 2);
  equal(selectedRevision(target, null), 0);
  equal(selectedRevision(target, "users"), 1);
  equal(selectedRevision(target, "items"), 2);
  equal(selectedRevision(target, "unrelated"), 0);
  equal(selectedRevision(other, "items"), 0);

  receiveChange({ ...target, tables: null });
  equal(selectedRevision(target, "users"), 3);
  equal(selectedRevision(target, "unrelated"), 3);
  receiveChange({ ...target, tables: ["items"] });
  equal(selectedRevision(target, "items"), 4);
  equal(selectedRevision(target, null), 3);
  equal(selectedRevision(target, "users"), 3);
  receiveChange(target);
  equal(selectedRevision(target, "users"), 5);
  equal(selectedRevision(target, "items"), 5);
  equal(selectedRevision(target, null), 5);
  selectTarget(other);
  selectTarget(target);
  equal(selectedRevision(target, "items"), 0);
});

test("only the selected document and live instance receive commands, replies and logs", async (t) => {
  const page = new EventTarget();
  const frame = { tabId: 3, frameId: 4, documentId: "child" };
  let replyDocument = frame.documentId;
  let calls = 0;
  let runs = 0;
  let mainFile = "/foo.sqlite3.sqlite3/default.sqlite3";
  const db = {
    query: async (sql: string) => {
      if (sql.includes("pragma_database_list")) {
        return [{ file: mainFile }];
      }
      if (sql === "PRAGMA table_list") {
        return [{ name: "users", type: "table" }];
      }
      if (sql === "INSERT RETURNING") {
        runs++;
        return [
          {
            n: 9223372036854775807n,
            bytes: new Uint8Array([0, 255]),
            nothing: null,
          },
        ];
      }
      return sql.startsWith("SELECT COUNT")
        ? [{ total: 1 }]
        : [{ marker: "child" }];
    },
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
  deepStrictEqual((await getDatabaseOverview(target, false)).data, {
    version: null,
    objects: [],
    counts: {},
  });
  ok(
    !(await getDatabaseOverview({ ...target, instanceId: "replaced" })).success,
  );

  await t.test(
    "OPFS uses the active file and never falls back to the root or a sibling",
    async () => {
      const storage = (await getStorage(target)).data;
      ok(storage);
      deepStrictEqual(storage, {
        directory: "foo.sqlite3.sqlite3",
        activeFile: "default.sqlite3",
        metadataFile: "release.sqlite3",
      });
      const scope = { ...storage, target };
      const path = storage.directory + "/";
      for (const response of [
        await getOpfsFiles(scope, ""),
        await getOpfsFiles(scope, path + ".."),
        await getFileContent(scope, storage.directory + "-copy/secret.txt"),
        await downloadOpfsFile(scope, "private.txt"),
        await deleteOpfsFile(scope, path + "default.sqlite3"),
        await deleteOpfsFile(scope, path + "release.sqlite3"),
        await deleteOpfsFile(scope, path + "1.0.0.dev.sqlite3-wal"),
        await getOpfsFiles({ ...scope, target: other }),
      ]) {
        equal(response.success, false);
        ok(response.error?.includes("selected database"));
      }
      mainFile = "foo.sqlite3.sqlite3/1.0.0.dev.sqlite3";
      equal((await getStorage(target)).data?.activeFile, "1.0.0.dev.sqlite3");
      for (mainFile of [
        "other.sqlite3/default.sqlite3",
        "default.sqlite3",
        "other/versions/0.0.0.sqlite3",
        "foo.sqlite3/wrong/0.0.0.sqlite3",
        "foo.sqlite3/versions/../0.0.0.sqlite3",
        "foo.sqlite3/versions/metadata.sqlite3",
        "foo.sqlite3/metadata.sqlite3",
        "/versions/0.0.0.sqlite3",
      ]) {
        equal((await getStorage(target)).success, false, mainFile);
      }
    },
  );

  await t.test(
    "flat and nested OPFS layouts label and download the selected file",
    async (t) => {
      // Keep the fake origin in memory, with both layouts for the same short name.
      const directory = (
        name: string,
        files: string[],
        children: { name: string }[] = [],
      ) => {
        const handles = files.map((filename) => ({
          name: filename,
          kind: "file",
          getFile: async () => new File([`${name}/${filename}`], filename),
        }));
        return {
          name,
          kind: "directory",
          values: () => [...handles, ...children].values(),
          getDirectoryHandle: async (key: string) =>
            children.find((entry) => entry.name === key),
          getFileHandle: async (key: string) =>
            handles.find((entry) => entry.name === key),
        };
      };
      const versions = directory("versions", [
        "0.0.0.sqlite3",
        "1.0.0.dev.sqlite3",
        "1.1.0.dev.sqlite3",
        "1.0.0.sqlite3",
      ]);
      const root = directory(
        "",
        [],
        [
          directory(
            name,
            ["metadata.sqlite3", "1.1.0.dev.sqlite3"],
            [versions],
          ),
          directory(name + ".sqlite3", ["release.sqlite3", "default.sqlite3"]),
        ],
      );
      const downloaded: { href: string; download: string }[] = [];
      const createElement = () => ({
        href: "",
        download: "",
        click() {
          downloaded.push(this);
        },
      });
      Object.assign(navigator, { storage: { getDirectory: async () => root } });
      Object.assign(globalThis, { document: { createElement } });
      t.after(() => {
        Reflect.deleteProperty(navigator, "storage");
        Reflect.deleteProperty(globalThis, "document");
      });

      mainFile = `/${name}.sqlite3/default.sqlite3`;
      const flat = (await getStorage(target)).data;
      ok(flat);
      const legacyScope = { ...flat, target };
      deepStrictEqual(
        (await getOpfsFiles(legacyScope)).data?.map((entry) => [
          entry.name,
          entry.purpose,
        ]),
        [
          ["default.sqlite3", "Current data"],
          ["release.sqlite3", "Version history"],
        ],
      );
      ok(
        (
          await downloadOpfsFile(
            legacyScope,
            `${flat.directory}/${flat.activeFile}`,
          )
        ).success,
      );
      equal(
        await resolveObjectURL(downloaded[0].href)?.text(),
        mainFile.slice(1),
      );

      for (const filename of [
        "0.0.0.sqlite3",
        "1.0.0.sqlite3",
        "1.1.0.dev.sqlite3",
      ]) {
        mainFile = `/${name}/versions/${filename}`;
        deepStrictEqual((await getStorage(target)).data, {
          directory: name,
          activeFile: `versions/${filename}`,
          metadataFile: "metadata.sqlite3",
        });
      }
      const nested = (await getStorage(target)).data;
      ok(nested);
      selectTarget();
      const summary = await getDatabaseSummary(target);
      deepStrictEqual(summary.data, {
        ...nested,
        size: nested.activeFile.length,
      });
      equal(activeVersion(nested.activeFile), "1.1.0");
      ok((await getStorage(target)).stale);
      ok((await execSQL(target, "not selected")).stale);
      ok((await getDatabaseSummary({ ...target, instanceId: "closed" })).stale);
      selectTarget(target);
      const scope = { ...nested, target };
      const path = `${name}/versions`;
      deepStrictEqual(
        (await getOpfsFiles(scope)).data?.map((entry) => [
          entry.name,
          entry.purpose,
        ]),
        [
          ["versions", undefined],
          ["metadata.sqlite3", "Version history"],
          ["1.1.0.dev.sqlite3", undefined],
        ],
      );
      const rows = (await getOpfsFiles(scope, path)).data;
      ok(rows);
      equal(rows[0].path, mainFile.slice(1));
      equal(rows[0].purpose, "Current data");
      equal(
        rows.find((entry) => entry.name === "1.0.0.dev.sqlite3")?.purpose,
        "Development copy",
      );
      equal(
        rows.find((entry) => entry.name === "0.0.0.sqlite3")?.purpose,
        "Data file",
      );
      equal((await getFileContent(scope, rows[0].path)).data?.type, "binary");
      ok((await downloadOpfsFile(scope, rows[0].path)).success);
      equal(downloaded[1].download, "1.1.0.dev.sqlite3");
      equal(
        await resolveObjectURL(downloaded[1].href)?.text(),
        nested.activeFile,
      );
      ok((await exportCurrent(target)).success);
      equal(downloaded[2].download, name + "-1.1.0.sqlite3");
      equal(
        await resolveObjectURL(downloaded[2].href)?.text(),
        nested.activeFile,
      );
      for (const response of [
        await downloadOpfsFile(scope, `${name}.sqlite3/default.sqlite3`),
        await downloadOpfsFile(scope, `${path}/../metadata.sqlite3`),
        await deleteOpfsDirectory(scope, path),
        await deleteOpfsFile(scope, `${name}/metadata.sqlite3`),
        await deleteOpfsFile(scope, rows[0].path),
        await deleteOpfsFile(scope, rows[0].path + "-journal"),
      ]) {
        ok(response.error?.includes("selected database"));
      }
      equal(downloaded.length, 3);
      Object.assign(db, {
        export: async () => new File(["stable"], name + "-1.1.0.sqlite3"),
      });
      ok((await exportCurrent(target)).success);
      equal(await resolveObjectURL(downloaded[3].href)?.text(), "stable");
      Object.assign(db, {
        export: async () => {
          throw new Error("snapshot failed");
        },
      });
      equal((await exportCurrent(target)).success, false);
      equal(downloaded.length, 4);
      Reflect.deleteProperty(db, "export");
    },
  );

  await t.test(
    "deletes recheck the live instance even before a new snapshot arrives",
    async (t) => {
      const removed: string[] = [];
      const directory = {
        getDirectoryHandle: async () => directory,
        values: () => [],
        removeEntry: async (name: string) => removed.push(name),
      };
      Object.assign(navigator, {
        storage: { getDirectory: async () => directory },
      });
      t.after(() => {
        Reflect.deleteProperty(navigator, "storage");
        Object.assign(page, { sqlite: snapshot(db) });
      });
      const scope = { ...(await getStorage(target)).data!, target };
      const file = scope.directory + "/note.txt";
      const folder = scope.directory + "/notes";
      ok((await deleteOpfsFile(scope, file)).success);
      ok((await deleteOpfsDirectory(scope, folder)).success);
      Object.assign(page, { sqlite: snapshot({ ...db }) });
      equal((await deleteOpfsFile(scope, file)).success, false);
      equal((await deleteOpfsDirectory(scope, folder)).success, false);
      deepStrictEqual(removed, ["note.txt", "notes"]);
    },
  );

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
  clearLogs(other);
  deepStrictEqual(selectedLogs(target), [log]);
  clearLogs(target);
  deepStrictEqual(selectedLogs(target), []);
  observeMigration(target, "0.0.0", "release");
  receiveLog(log);
  observeMigration(other, "9.0.0", "dev");
  observeMigration(target, "0.0.1", "dev");
  receiveLog(log);
  deepStrictEqual(
    selectedLogs(target).map((row) => [row.migration, row.previousMigration]),
    [
      ["0.0.0", undefined],
      ["0.0.1 Dev", "0.0.0"],
      ["0.0.1 Dev", undefined],
    ],
  );
  clearLogs(target);
  receiveChange(other);
  equal(selectedRevision(target), 0);
  const legacyResult = await executeSQL(target, "INSERT RETURNING");
  deepStrictEqual(legacyResult.data?.columns, ["n", "bytes", "nothing"]);
  deepStrictEqual(legacyResult.data?.rows, [
    [9223372036854775807n, new Uint8Array([0, 255]), null],
  ]);
  equal(selectedRevision(target), 1);
  equal(runs, 1);
  equal(calls, 0);
  await t.test("missing APIs only disable their own tools", async () => {
    for (const response of [
      await getDatabaseInfo(target),
      await getReleases(target),
      await previewSeed(target, "DROP TABLE users"),
    ]) {
      equal(response.success, false);
      equal(response.unsupported, true);
      equal(response.error, undefined);
    }
    equal(calls, 0);
    deepStrictEqual((await getTableList(target)).data, ["users"]);
    const info = {
      filename: "foo.sqlite3.sqlite3",
      version: "default",
      mode: "release",
      sqliteVersion: "3.50",
      libraryVersion: "2.3.1",
    };
    Object.assign(db, { devTool: { getInfo: async () => info } });
    deepStrictEqual((await getDatabaseInfo(target)).data, info);
    equal(
      (await getDatabaseInfo(target, { requireSeedPreview: true })).unsupported,
      true,
    );
  });

  await t.test("runtime failures stay visible for supported APIs", async () => {
    const fail = async () => {
      throw new Error(
        "Database details require web-sqlite-js 2.4.0 beta or later.",
      );
    };
    Object.assign(db, {
      devTool: { getInfo: fail, getReleases: fail, previewSeed: fail },
    });
    for (const response of [
      await getDatabaseInfo(target, { requireSeedPreview: true }),
      await getReleases(target),
      await previewSeed(target, "SELECT 1"),
    ]) {
      equal(response.success, false);
      equal(response.unsupported, undefined);
      ok(response.error?.includes("Database details require"));
    }
  });
  Object.assign(db, {
    devTool: {
      execute: async (sql: string) => {
        runs++;
        if (sql === "fail") {
          throw new Error("execution failed");
        }
        return { columns: ["n", "n"], rows: [], changes: 0, duration: 1 };
      },
    },
  });
  const inspected = await executeSQL(target, "empty");
  deepStrictEqual(inspected.data?.columns, ["n", "n"]);
  equal((await executeSQL(target, "fail")).success, false);
  equal(runs, 3);
  equal(calls, 0);
  equal(selectedRevision(target), 1);
  await t.test(
    "sidebar recounts only affected badges, in one quoted query",
    async () => {
      const commands: string[] = [];
      const names = ["users", 'a"b', "items"];
      Object.assign(db, {
        devTool: {
          execute: async (sql: string) => {
            commands.push(sql);
            if (sql.includes("sqlite_schema")) {
              return {
                columns: ["name", "type"],
                rows: names.map((name) => [name, "table"]),
              };
            }
            return {
              columns: ["n"],
              rows: sql.split(" UNION ALL ").map((_, i) => [i + 1]),
            };
          },
        },
      });
      const objects = (await getObjects(target)).data;
      ok(objects);
      const before = (await getTableCounts(target, objects)).data;
      ok(before);
      deepStrictEqual(before.counts, { users: 1, 'a"b': 2, items: 3 });
      equal(commands.length, 2);
      commands.length = 0;
      receiveChange({ ...target, tables: ["unrelated"] });
      await getTableCounts(target, objects, before);
      equal(commands.length, 0);
      receiveChange({ ...target, tables: ['a"b'] });
      receiveChange({ ...target, tables: ["items"] });
      const next = (await getTableCounts(target, objects, before)).data;
      deepStrictEqual(commands, [
        'SELECT count(*) AS n FROM main."a""b" UNION ALL SELECT count(*) AS n FROM main."items"',
      ]);
      deepStrictEqual(next?.counts, { users: 1, 'a"b': 1, items: 2 });
      deepStrictEqual(before.counts, { users: 1, 'a"b': 2, items: 3 });

      names.push(...Array.from({ length: 30 }, (_, i) => "t" + i));
      commands.length = 0;
      receiveChange({ ...target, tables: null });
      const catalog = (await getObjects(target)).data;
      ok(catalog);
      const large = (await getTableCounts(target, catalog)).data;
      ok(large);
      deepStrictEqual(large.counts, {});
      receiveChange({ ...target, tables: ["users"] });
      await getTableCounts(target, catalog, large);
      equal(commands.length, 1);
      ok(commands[0].includes("sqlite_schema"));
    },
  );
  Reflect.deleteProperty(db, "devTool");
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
