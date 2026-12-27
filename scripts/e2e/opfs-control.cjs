// Isolate large-file creation in the same SQLite build, without any extension.
const { chromium } = require("playwright");
const { once } = require("node:events");
const assert = require("node:assert/strict");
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
