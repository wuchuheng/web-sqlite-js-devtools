// Isolate large-file creation in the same SQLite build, without any extension.
const { chromium } = require("playwright");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { fixtureServer, createBench, createArchive } = require("./fixture.cjs");

async function main() {
  const server = fixtureServer().listen(0, "127.0.0.1");
  const errors = [];
  try {
    await once(server, "listening");

    for (let i = 1; i <= 10; i++) {
      const context = await chromium.launchPersistentContext("", {
        channel: "chromium",
        headless: true,
        args: ["--disable-extensions"],
      });
      if (i === 1) {
        console.log("Chromium", context.browser().version());
      }
      const page = context.pages()[0];
      page.on("console", (m) => {
        if (m.type() === "error") {
          errors.push(m.text().slice(0, 200));
        }
      });
      try {
        await page.goto("http://127.0.0.1:" + server.address().port);
        await createBench(page);
        await page.reload();
        await page.waitForFunction(() => window.openDB);
        await page.evaluate(async () => {
          const db = await window.openDB("bench", { debug: true });
          await db.devTool.previewSeed("DELETE FROM events;");
          await db.devTool.release({
            version: "0.0.1",
            migrationSQL:
              "CREATE TABLE totals AS SELECT count(*) AS n FROM events;",
          });
        });
        const bytes = await createArchive(page);
        if (
          await page.evaluate(
            () => typeof window.sqlite.archive.export === "function",
          )
        ) {
          const result = page.waitForEvent("download");
          await page.evaluate(async () => {
            const db = window.sqlite.archive;
            const file = await db.export();
            await db.exec("DELETE FROM chunks WHERE rowid=1");
            await db.close();
            const link = document.createElement("a");
            link.download = file.name;
            link.href = URL.createObjectURL(file);
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 2000);
          });
          const download = await result;
          assert.equal(download.suggestedFilename(), "archive-1.0.0.sqlite3");
          const backup = new DatabaseSync(await download.path(), {
            readOnly: true,
          });
          try {
            assert.equal(
              backup.prepare("PRAGMA integrity_check").get().integrity_check,
              "ok",
            );
            assert.equal(
              backup.prepare("SELECT sum(length(data)) n FROM chunks").get().n,
              513 * 65536,
            );
            assert.equal(
              backup.prepare("SELECT label FROM events").get().label,
              "archive-only",
            );
          } finally {
            backup.close();
          }
          await page.evaluate(async () => {
            const db = await window.openDB("archive");
            await db.exec("INSERT INTO chunks VALUES(zeroblob(65536))");
          });
          console.log("Verified application File after mutation and close");
        }
        const counts = await page.evaluate(async () => [
          ...(await window.sqlite.bench.query("SELECT n FROM totals")),
          ...(await window.sqlite.archive.query(
            "SELECT count(*) AS n FROM chunks",
          )),
        ]);
        assert.deepEqual(counts, [{ n: 100000 }, { n: 513 }]);
        console.log("PASS", i, bytes);
      } catch (error) {
        errors.push(String(error));
        console.error("FAIL", i, error);
      } finally {
        await context.close();
      }
    }
  } finally {
    server.close();
  }
  assert.deepEqual(errors, []);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
