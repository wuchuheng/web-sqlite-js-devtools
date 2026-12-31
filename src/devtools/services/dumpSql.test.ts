import { deepEqual, equal, match, doesNotMatch } from "node:assert/strict";
import { test } from "node:test";
import init from "@sqlite.org/sqlite-wasm";
import { dumpSql } from "./dumpSql";

test("database SQL restores schema, row identities, references, sequence and typed data without replaying triggers", async () => {
  const sqlite = await init();
  const source = new sqlite.oo1.DB(":memory:", "c");
  const copy = new sqlite.oo1.DB(":memory:", "c");
  try {
    source.exec(`PRAGMA user_version=42;
 PRAGMA application_id=712;
 CREATE TABLE logs(body TEXT);
 CREATE TABLE child(parent REFERENCES parent(id), v BLOB);
 CREATE TABLE parent(id INTEGER PRIMARY KEY AUTOINCREMENT, "n""m" TEXT, size AS (length("n""m")));
 CREATE INDEX lookup ON child(parent);
 CREATE VIEW joined AS SELECT id,size,hex(v) FROM parent JOIN child ON parent=id;
 CREATE TRIGGER log_insert AFTER INSERT ON parent BEGIN INSERT INTO logs VALUES(new."n""m"); END;
 INSERT INTO parent VALUES(7,'中文 O''Brien'),(12,'next');
 DELETE FROM parent WHERE id=12;
 INSERT INTO child(rowid,parent,v) VALUES(42,7,x'00ff');
 CREATE TABLE items(k INTEGER PRIMARY KEY, v TEXT) WITHOUT ROWID;
 INSERT INTO items VALUES(9223372036854775807, 'a'||char(0)||'b');
 `);
    const script = await dumpSql(source).text();
    match(script, /CREATE TRIGGER/);
    doesNotMatch(script, /DROP TABLE/);
    copy.exec("PRAGMA foreign_keys=ON;");
    copy.exec(script);
    for (const sql of [
      "SELECT type,name,sql FROM sqlite_schema ORDER BY name",
      "SELECT rowid,* FROM child",
      "SELECT * FROM joined",
      "SELECT * FROM logs",
      "SELECT k,hex(v) FROM items",
      "PRAGMA user_version",
      "PRAGMA application_id",
      "PRAGMA foreign_key_check",
    ]) {
      deepEqual(copy.selectArrays(sql), source.selectArrays(sql), sql);
    }
    copy.exec("INSERT INTO parent DEFAULT VALUES");
    equal(copy.selectValue("SELECT max(id) FROM parent"), 13);
    equal(copy.selectValue("SELECT count(*) FROM logs"), 3);
  } finally {
    copy.close();
    source.close();
  }
});

test("virtual table indexes are rebuilt from logical rows", async () => {
  const sqlite = await init();
  const source = new sqlite.oo1.DB(":memory:", "c");
  const copy = new sqlite.oo1.DB(":memory:", "c");
  try {
    source.exec(`CREATE VIRTUAL TABLE docs USING fts5(body);
 INSERT INTO docs(rowid,body) VALUES(12,'old text');
 CREATE VIRTUAL TABLE boxes USING rtree(id,x1,x2);
 INSERT INTO boxes VALUES(7,1,5);`);
    const script = await dumpSql(source).text();
    doesNotMatch(script, /CREATE TABLE 'docs_data'/);
    copy.exec(script);
    deepEqual(
      copy.selectArrays("SELECT rowid,body FROM docs WHERE docs MATCH 'old'"),
      [[12, "old text"]],
    );
    deepEqual(copy.selectArrays("SELECT * FROM boxes"), [[7, 1, 5]]);
  } finally {
    copy.close();
    source.close();
  }
});
