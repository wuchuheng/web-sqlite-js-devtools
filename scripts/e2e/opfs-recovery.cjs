// Delay one physical flush in an isolated profile containing only test data.
const { chromium } = require("playwright");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const { fixtureServer, library } = require("./fixture.cjs");

async function main() {
  const server = fixtureServer().listen(0, "127.0.0.1");
  let context;
  try {
    await once(server, "listening");
    context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      args: ["--disable-extensions"],
    });
    const page = context.pages()[0];
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForFunction(() => window.openDB);
    await page.evaluate(async () => {
      const sibling = await window.openDB("sibling");
      await sibling.exec("CREATE TABLE proof AS SELECT 42 AS n");
    });
    const siblings = new Set(page.workers());
    await page.evaluate(async () => {
      const db = await window.openDB("slow");
      await db.exec("CREATE TABLE proof(n); INSERT INTO proof VALUES(1)");
      if (!db.export) {
        throw new Error("This test needs web-sqlite-js 2.4.0-beta.2 or newer");
      }
    });
    const workers = page.workers().filter((w) => !siblings.has(w));
    assert.equal(workers.length, 2);
    for (const worker of workers) {
      await worker.evaluate(() => {
        const proto = globalThis.FileSystemSyncAccessHandle.prototype;
        const flush = proto.flush;
        proto.flush = function () {
          proto.flush = flush;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3600);
          return flush.call(this);
        };
      });
    }
    const start = Date.now();
    await assert.rejects(
      page.evaluate(() =>
        window.sqlite.slow.exec("INSERT INTO proof VALUES(2)"),
      ),
      /OPFS xSync failed .*timeout/,
    );
    const elapsed = Date.now() - start;
    const result = await page.evaluate(async () => {
      if (window.sqlite.slow) {
        throw new Error("Dead connection is still registered");
      }
      const sibling = await window.sqlite.sibling.query("SELECT n FROM proof");
      const db = await window.openDB("slow");
      const integrity = await db.query("PRAGMA integrity_check");
      await db.exec("INSERT INTO proof VALUES(3)");
      const rows = await db.query("SELECT n FROM proof ORDER BY n");
      await db.close();
      return { sibling, integrity, rows: rows.map((r) => r.n) };
    });
    assert.deepEqual(result.sibling, [{ n: 42 }]);
    assert.deepEqual(result.integrity, [{ integrity_check: "ok" }]);
    assert.deepEqual(result.rows, result.rows.includes(2) ? [1, 2, 3] : [1, 3]);
    console.log("PASS", library, context.browser().version(), elapsed, result);
  } finally {
    await context?.close();
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
