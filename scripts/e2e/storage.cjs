const { createArchive } = require("./fixture.cjs");
const assert = require("node:assert/strict");
const { statSync } = require("node:fs");
const { DatabaseSync } = require("node:sqlite");

module.exports = async ({
  page,
  panel,
  click,
  waitLabel,
  change,
  tab,
  measure,
  shot,
  download,
}) => {
  const totals =
    "SELECT count(*) AS n, sum(amount) AS total, sum(amount IS NOT id*3) AS wrong FROM events WHERE id BETWEEN 1 AND 100000";
  const expected = { n: 100000, total: 15000150000, wrong: 0 };
  const bench = (sql) =>
    page.evaluate((sql) => window.sqlite.bench.query(sql), sql);
  const choose = async (name) => {
    await click("aside a", name);
    await waitLabel(
      "selected " + name,
      "document.querySelector('.db-masthead strong')?.title==="
        + JSON.stringify(name),
    );
    const { version, libraryVersion, sqliteVersion } = await page.evaluate(
      (key) => window.sqlite[key].devTool.getInfo(),
      name,
    );
    const expectedVersions = [version, libraryVersion, sqliteVersion];
    await waitLabel(
      name + " header versions " + expectedVersions.join(", "),
      `(() => {
        const selectors = [".db-migration code", ".db-runtime [data-version=library]", ".db-runtime [data-version=sqlite]"];
        return ${JSON.stringify(expectedVersions)}.every((value, i) => {
          const el = document.querySelector(".db-masthead " + selectors[i]);
          if (!el?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
          const rect = el.getBoundingClientRect();
          return el.textContent === value && rect.width > 0 && rect.height > 0 &&
            rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
        });
      })()`,
    );
  };
  const active = (version) =>
    waitLabel(
      "active " + version,
      "document.querySelector('.db-migration code')?.textContent==="
        + JSON.stringify(version),
    );
  const tool = (label) => click(".migration-dialog button", label);

  await choose("bench");
  await active("0.0.0");
  assert.deepEqual(await bench(totals), [expected]);
  await tab("Migrations");
  await click(".migrations button", "Development tools");
  await tool("Seed preview");
  await change(".release-editor textarea", "DELETE FROM events;");
  await measure("seed-preview-100k", async () => {
    await tool("Preview seed");
    await waitLabel(
      "discarded seed copy",
      "document.querySelector('.release-editor [role=status]')?.textContent.includes('Preview succeeded')",
    );
    return { rows: expected.n };
  });
  assert.deepEqual(
    await bench(totals),
    [expected],
    "Seed preview modified the source",
  );

  const migration =
    "CREATE TABLE e2e_totals(n INTEGER, total INTEGER, wrong INTEGER);";
  const seed = "INSERT INTO e2e_totals " + totals + ";";
  await tool("New version");
  await change(".migration-dialog fieldset input", "0.0.1");
  await change(".migration-dialog fieldset textarea[rows='5']", migration);
  await change(".migration-dialog fieldset textarea[rows='3']", seed);
  await tool("Review changes");
  await measure("dev-migration-100k", async () => {
    await tool("Create and switch");
    await active("0.0.1");
    await waitLabel(
      "migration and seed recorded",
      "document.querySelectorAll('.migration-code pre').length===2",
    );
    return { rows: expected.n };
  });
  assert.deepEqual(
    await panel(
      "Array.from(document.querySelectorAll('.migration-code pre'),p=>p.textContent)",
    ),
    [migration, seed],
  );
  assert.deepEqual(await bench("SELECT * FROM e2e_totals"), [expected]);
  await shot("dev-migration");

  await measure("Compare version schemas", async () => {
    await click(".migrations button", "Compare schema");
    const changed = (label) =>
      waitLabel(
        label + " table",
        `document.querySelector('.schema-changes summary')?.textContent.includes('${label} table · e2e_totals')`,
      );
    await changed("Added");
    await shot("migration-schema-diff");
    assert.match(
      await panel("document.querySelector('.schema-sides pre').textContent"),
      /CREATE TABLE e2e_totals/,
    );
    await click(".schema-diff button", "Swap");
    await changed("Removed");
    await click(".schema-diff button", "Close comparison");
    await active("0.0.1");
    assert.deepEqual(await bench("SELECT * FROM e2e_totals"), [expected]);
    return { versions: 2 };
  });

  // Browsing an older version must not redirect Export to that file.
  await click(".migration-timeline button:last-child");
  await waitLabel(
    "base selected",
    "!!document.querySelector('.migration-base')",
  );
  await click(".db-masthead button", "Export");
  const script = await download("bench-0.0.1.sql", () =>
    click(".database-export button", "SQL"),
  );
  const restored = new DatabaseSync(":memory:");
  try {
    restored.exec(require("node:fs").readFileSync(script, "utf8"));
    assert.deepEqual({ ...restored.prepare(totals).get() }, expected);
    assert.deepEqual(
      { ...restored.prepare("SELECT * FROM e2e_totals").get() },
      expected,
    );
  } finally {
    restored.close();
  }
  let file;
  await measure("export-100k", async () => {
    file = await download("bench-0.0.1.sqlite3", async () => {
      await click(".db-masthead button", "Export");
      await click(".database-export button", "SQLite3");
    });
    return { bytes: statSync(file).size };
  });
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(
      db.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
    assert.deepEqual({ ...db.prepare(totals).get() }, expected);
    assert.deepEqual(
      { ...db.prepare("SELECT * FROM e2e_totals").get() },
      expected,
    );
  } finally {
    db.close();
  }

  // A real second SQLite file with the same table name and >32 MiB of payload.
  const bytes = await createArchive(page);
  await measure("switch-database", async () => {
    await choose("archive");
    await active("1.0.0");
    await click(".db-branch[aria-current] + .db-children .db-object", "events");
    await waitLabel(
      "isolated archive rows",
      "document.querySelector('main .db-grid')?.textContent.includes('archive-only')",
    );
    return { bytes };
  });
  await tab("OPFS");
  await waitLabel(
    "oversize file listed",
    "!!document.querySelector('.opfs-file[data-role=Current]')",
  );
  await measure("opfs-large-read-only", async () => {
    await click(".opfs-file button", "Preview 1.0.0.sqlite3");
    await waitLabel(
      "large preview",
      "!!document.querySelector('.snapshot-dialog .snapshot-grid')",
    );
    await click(".snapshot-tabs button", "Query");
    await change(
      ".snapshot-editor",
      "SELECT label, (SELECT sum(length(data)) FROM chunks) AS bytes FROM events",
    );
    await click(".snapshot-run", "Run SQL");
    await waitLabel(
      "archive rows and blob size",
      "document.querySelector('.snapshot-grid')?.textContent.includes('archive-only') && document.querySelector('.snapshot-grid')?.textContent.includes('33619968')",
    );
    await change(".snapshot-editor", "DELETE FROM events");
    await click(".snapshot-run", "Run SQL");
    await waitLabel(
      "large file read only",
      "document.querySelector('.snapshot-pane [role=alert]')?.textContent.includes('Read only')",
    );
    return { bytes };
  });
  await shot("opfs-oversize");
  await click(".snapshot-dialog button", "Close preview");
  await click(".opfs-file button", "Preview metadata.sqlite3");
  await waitLabel(
    "metadata preview recovered",
    "document.querySelector('.snapshot-grid')?.textContent.includes('1.0.0')",
  );
  await click(".snapshot-dialog button", "Close preview");

  await choose("bench");
  await active("0.0.1");
  await tab("Migrations");
  await click(".migrations button", "Development tools");
  await tool("Roll back");
  await change(".migration-dialog select", "0.0.0");
  await tool("Review rollback");
  await measure("rollback-100k", async () => {
    await tool("Confirm rollback");
    await active("0.0.0");
    await waitLabel(
      "rollback completed",
      "document.querySelector('.migrations')?.textContent.includes('Rolled back to 0.0.0.')",
    );
    return { rows: expected.n };
  });
  assert.deepEqual(await bench(totals), [expected]);
  assert.deepEqual(
    await bench("SELECT name FROM sqlite_schema WHERE name='e2e_totals'"),
    [],
  );
  assert.deepEqual(
    await page.evaluate(() =>
      window.sqlite.archive.query("SELECT label FROM events"),
    ),
    [{ label: "archive-only" }],
  );
  await page.evaluate(() => window.sqlite.archive.close());
  await waitLabel(
    "closed sibling removed",
    "!document.querySelector('aside a[title=archive]')",
  );
  await active("0.0.0");
};
