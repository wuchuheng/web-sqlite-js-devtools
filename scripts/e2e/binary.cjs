const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
module.exports = async ({
  page,
  click,
  waitLabel,
  measure,
  download,
  change,
  tab,
}) => {
  const baseline = page.workers().length;
  for (const mib of [10, 50, 100]) {
    const n = mib * 1024 * 1024;
    const name = "binary" + mib;
    await page.evaluate(
      async ({ n, name }) => {
        const db = await window.openDB(name);
        await db.exec(
          "CREATE TABLE binary(id INTEGER PRIMARY KEY, body BLOB); INSERT INTO binary VALUES(42,zeroblob("
            + n
            + "))",
        );
        if ((await db.query("SELECT length(body) n FROM binary"))[0].n !== n) {
          throw new Error("Wrong blob size");
        }
      },
      { n, name },
    );
    await click("aside a", name);
    await waitLabel(
      "selected " + name,
      "document.querySelector('.db-masthead strong')?.title==='" + name + "'",
    );
    await tab("Tables");
    await measure("live row " + mib + " MiB blob", async () => {
      await click(
        "aside .db-branch[aria-current] + .db-children .db-object",
        "binary",
      );
      await waitLabel(
        "protected binary row",
        "document.querySelector('.db-data .db-cell[data-kind=blob]:disabled')?.textContent==='BLOB · "
          + n
          + " B' && !!document.querySelector('.db-copy-row:disabled') && !!document.querySelector('.db-edit-row[aria-label=\"Read-only row\"]')",
      );
    });
    await measure("database export " + mib + " MiB blob", async () => {
      const file = await download(name + "-0.0.0.sqlite3", async () => {
        await click(".db-masthead button", "Export");
        await click(".database-export button", "SQLite3");
      });
      const db = new DatabaseSync(file, { readOnly: true });
      try {
        assert.equal(
          db.prepare("PRAGMA integrity_check").get().integrity_check,
          "ok",
        );
        assert.equal(
          db
            .prepare("SELECT hex(substr(body,-4)) tail FROM binary WHERE id=42")
            .get().tail,
          "00000000",
        );
        assert.equal(
          db.prepare("SELECT length(body) n FROM binary WHERE id=42").get().n,
          n,
        );
      } finally {
        db.close();
      }
      return { bytes: n };
    });
    await tab("OPFS");
    await measure("read-only preview " + mib + " MiB blob", async () => {
      await click(".opfs-file button", "Preview 0.0.0.sqlite3");
      await waitLabel(
        "BLOB size in table",
        "document.querySelector('.snapshot-grid')?.textContent.includes('BLOB · "
          + n
          + " B')",
      );
      await click(".snapshot-tabs button", "Query");
      await change(".snapshot-editor", "SELECT body FROM binary");
      await click(".snapshot-run", "Run SQL");
      await waitLabel(
        "value limit",
        "document.querySelector('.snapshot-pane [role=alert]')?.textContent.includes('8 MiB')",
      );
      await change(
        ".snapshot-editor",
        "SELECT length(body) AS bytes, id FROM binary",
      );
      await click(".snapshot-run", "Run SQL");
      await waitLabel(
        "full blob size and key",
        "document.querySelector('.snapshot-grid')?.textContent.includes('"
          + n
          + "') && document.querySelector('.snapshot-grid')?.textContent.includes('42')",
      );
      await click("dialog button", "Close preview");
      return { bytes: n };
    });
    await click("aside a", "bench");
    await page.evaluate((name) => window.sqlite[name].close(), name);
    await waitLabel(
      "closed binary",
      "document.querySelectorAll('aside .db-branch').length===1",
    );
  }
  assert(page.workers().length <= baseline + 2);
};
