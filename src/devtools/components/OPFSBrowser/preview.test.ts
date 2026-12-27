import { deepEqual, equal } from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import type { OpfsFileEntry, OpfsScope } from "../../services/databaseService";
import { canDelete, fileRole, isSQLite, sortedFiles } from "./files";
import { filterQuery, pageSize, schemaQuery } from "./previewSql";

const scope: OpfsScope = {
  directory: "目录",
  metadataFile: "metadata.sqlite3",
  activeFile: "versions/1.11.0.dev.sqlite3",
  target: {
    tabId: 4,
    frameId: 0,
    documentId: "doc",
    name: "目录",
    instanceId: "id",
  },
};
const entry = (
  name: string,
  purpose?: OpfsFileEntry["purpose"],
): OpfsFileEntry => ({
  name,
  path: "目录/versions/" + name,
  type: "file",
  size: 20,
  sizeFormatted: "20 B",
  purpose,
});

test("OPFS puts the current version first and distinguishes system, initial and ordinary files", () => {
  const files = [
    entry("1.8.0.sqlite3", "Data file"),
    entry("1.10.0.sqlite3", "Data file"),
    entry("1.11.0.dev.sqlite3", "Current data"),
    entry("0.0.0.sqlite3", "Data file"),
  ];
  deepEqual(
    sortedFiles(files, scope).map((file) => [file.name, fileRole(file, scope)]),
    [
      ["1.11.0.dev.sqlite3", "Current"],
      ["1.10.0.sqlite3", "Release"],
      ["1.8.0.sqlite3", "Release"],
      ["0.0.0.sqlite3", "Default"],
    ],
  );
  const metadata = {
    ...entry("metadata.sqlite3", "Version history"),
    path: "目录/metadata.sqlite3",
  };
  const versions = {
    ...entry("versions"),
    path: "目录/versions",
    type: "directory" as const,
  };
  deepEqual(sortedFiles([metadata, versions], scope), [versions, metadata]);
  equal(fileRole(metadata, scope), "System");
  equal(
    fileRole(entry("0.0.0.sqlite3", "Data file"), {
      ...scope,
      metadataFile: "release.sqlite3",
    }),
    "Release",
  );
  equal(canDelete(versions), false);
  for (const name of [
    "0.0.0.sqlite3",
    "db.sqlite3-wal",
    "db.sqlite3-journal",
    "db.sqlite3-shm",
    "notes.db",
    "main.sqlite",
  ]) {
    equal(canDelete(entry(name)), false, name);
  }
  equal(isSQLite("0.0.0.sqlite3"), true);
  equal(isSQLite("notes.db"), true);
  equal(isSQLite("main.sqlite"), true);
  equal(isSQLite("main.sqlite3-journal"), false);
  equal(canDelete(entry("example.txt")), true);
});

test("snapshot schema and full-table filtering handle quoted identifiers and literal search terms", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const name = "书'籍\"清单";
    db.exec(
      'CREATE TABLE "书\'籍""清单"("id" INTEGER PRIMARY KEY, "作""者" TEXT)',
    );
    const insert = db.prepare('INSERT INTO "书\'籍""清单" VALUES (?,?)');
    for (let i = 1; i <= pageSize; i++) {
      insert.run(i, "A");
    }
    insert.run(pageSize + 1, "D'Angelo %_");
    const schema = db.prepare(schemaQuery(name)).all();
    deepEqual(
      schema.map((row) => [row.Column, row.Type, row.Key]),
      [
        ["id", "INTEGER", "Primary"],
        ['作"者', "TEXT", "—"],
      ],
    );
    const query = (filter: string) =>
      db
        .prepare(
          filterQuery(name, ["id", '作"者'], filter) + " LIMIT " + pageSize,
        )
        .all();
    equal(query("d'ang").length, 1);
    equal(query("%_")[0].id, pageSize + 1);
    equal(query("') OR 1=1 --").length, 0);
    equal(query("").length, pageSize);
    db.exec(
      "CREATE TABLE samples(v BLOB); INSERT INTO samples VALUES(zeroblob(10485760))",
    );
    equal(
      db.prepare(filterQuery("samples", ["v"], "")).get()?.v,
      "BLOB · 10485760 B",
    );
    equal(db.prepare(filterQuery("samples", ["v"], "BLOB")).all().length, 0);
  } finally {
    db.close();
  }
});
