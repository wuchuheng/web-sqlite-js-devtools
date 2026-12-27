const fs = require("node:fs");
const http = require("node:http");
const assert = require("node:assert/strict");
const path = require("node:path");
const packageDir = path.resolve(
  process.env.SQLITE_PACKAGE || "node_modules/web-sqlite-js",
);
const library = require(path.join(packageDir, "package.json")).version;

function fixtureServer() {
  const bundle = fs.readFileSync(require.resolve(packageDir));
  return http.createServer((req, res) => {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    const js = req.url === "/db.js";
    res.setHeader("Content-Type", js ? "text/javascript" : "text/html");
    res.end(
      js
        ? bundle
        : '<!doctype html><title>SQLite load test</title><link rel="icon" href="data:,"><script type="module">import openDB from "/db.js"; window.openDB=openDB</script>',
    );
  });
}

async function createBench(page) {
  await page.waitForFunction(() => window.openDB);
  const count = await page.evaluate(async () => {
    const db = await window.openDB("bench", { debug: true });
    await db.exec(`CREATE TABLE events(id INTEGER PRIMARY KEY, category TEXT NOT NULL, label TEXT NOT NULL, amount INTEGER NOT NULL);
      WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<100000)
      INSERT INTO events SELECT n,printf('group-%02d',n%100),printf('event-%06d',n),n*3 FROM seq;
      CREATE VIEW wide AS SELECT id, ${Array.from({ length: 95 }, (_, i) => "id+" + (i + 1) + " AS col" + (i + 1)).join(",")} FROM events;`);
    return db.query("SELECT count(*) AS n, sum(amount) AS total FROM events");
  });
  assert.deepEqual(count, [{ n: 100000, total: 15000150000 }]);
  return count;
}

async function createArchive(page) {
  const bytes = await page.evaluate(async () => {
    await window.openDB("archive", {
      releases: [
        {
          version: "1.0.0",
          migrationSQL:
            "CREATE TABLE events(id INTEGER PRIMARY KEY, label TEXT); CREATE TABLE chunks(data BLOB);",
          seedSQL:
            "INSERT INTO events VALUES(1,'archive-only'); WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<513) INSERT INTO chunks SELECT zeroblob(65536) FROM seq;",
        },
      ],
    });
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle("archive");
    const versions = await dir.getDirectoryHandle("versions");
    return (await (await versions.getFileHandle("1.0.0.sqlite3")).getFile())
      .size;
  });
  assert(bytes > 32 * 1024 * 1024);
  return bytes;
}

module.exports = { fixtureServer, createBench, createArchive, library };
