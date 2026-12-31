const assert = require("node:assert/strict");

module.exports = async ({
  page,
  panel,
  click,
  change,
  tab,
  waitLabel,
  measure,
  shot,
}) => {
  const exec = (sql) =>
    page.evaluate((sql) => window.sqlite.bench.exec(sql), sql);
  const toggle = '.db-pagination [role=switch][aria-label="Auto refresh"]';
  const state = (on) =>
    waitLabel(
      "Auto refresh " + on,
      `document.querySelector('${toggle}')?.getAttribute('aria-checked') === '${on}'`,
    );
  const value = (row = 1) =>
    `document.querySelector('.db-scroll[aria-busy=false] [aria-label="Copy title cell, row ${row}"]')?.textContent`;
  const dirty = `document.querySelector('.db-data')?.innerText.includes('Data changed')`;
  const ready = (title, row) =>
    waitLabel(title, `${value(row)} === '${title}' && !${dirty}`);
  const open = async (name = "watch_notes") => {
    await click("aside a.db-object", name);
    await waitLabel(
      name,
      `!!document.querySelector('.db-scroll[aria-busy=false] table[aria-label="Rows of ${name}"]')`,
    );
  };
  const reads = () => page.evaluate(() => window.gridReads.splice(0));
  const capture = async (label) => {
    await waitLabel(
      "paused indicator settled",
      "document.querySelector('.db-pagination').getAnimations({subtree:true}).length === 0",
    );
    await shot(label);
  };

  await tab("Tables");
  await exec(`CREATE TABLE watch_notes(id INTEGER PRIMARY KEY, title TEXT);
    CREATE TABLE watch_other(n INTEGER);
    CREATE VIEW watch_view AS SELECT title FROM watch_notes WHERE id=1;
    INSERT INTO watch_notes VALUES(1, 'original');`);
  await page.evaluate(() => {
    window.gridReads = [];
    window.stopWatching = window.sqlite.bench.onLog(({ data }) => {
      if (data?.source !== "devtools") {
        return;
      }
      if (data.sql?.includes('main.table_xinfo("watch_notes")')) {
        window.gridReads.push("schema");
      }
      if (data.sql?.includes('FROM main."watch_notes" AS src')) {
        window.gridReads.push("data");
      }
    });
  });
  await open();
  await ready("original");
  await state(true);
  const footerHeight = async () => {
    // Read the painted layout after ResizeObserver has run.
    await panel(
      "new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))",
    );
    const [sidebar, pagination] = await panel(`
      [".db-sidebar .db-tools", ".db-data .db-pagination"].map(selector => {
        const { top, bottom, height } = document.querySelector(selector).getBoundingClientRect();
        return { top, bottom, height };
      })`);
    assert(pagination.height > 0);
    assert.deepEqual(
      sidebar,
      pagination,
      "Align the database and table footers",
    );
    return pagination.height;
  };
  const single = await footerHeight();
  await panel(
    "document.querySelector('.devtools-panel').style.maxWidth = '900px'",
  );
  await click(".db-data-actions button", "Schema");
  await waitLabel("schema pane open", "!!document.querySelector('.db-schema')");
  assert(
    (await footerHeight()) > single,
    "Pagination wraps in the narrow grid",
  );
  await click(".db-schema button", "Close details");
  await panel(
    "document.querySelector('.devtools-panel').style.removeProperty('max-width')",
  );
  assert.equal(await footerHeight(), single);
  const initial = await reads();
  assert(initial.includes("schema") && initial.includes("data"));

  let scoped;
  await measure("Unrelated commit with an active table", async () => {
    const changes = await page.evaluate(async () => {
      const db = window.sqlite.bench;
      const seen = [];
      const stop = db.onChange((event) => seen.push(event?.tables));
      await db.exec("BEGIN; DELETE FROM watch_notes; ROLLBACK;");
      await db.exec("INSERT INTO watch_other VALUES(1)");
      stop();
      return seen;
    });
    assert.equal(changes.length, 1);
    // The sidebar confirms delivery of the change through the real extension.
    await waitLabel(
      "updated sibling count",
      "document.querySelector('aside [title=watch_other] code')?.textContent === '1'",
    );
    scoped = changes[0] !== undefined;
    if (scoped) {
      assert.deepEqual(changes[0], ["watch_other"]);
    } else {
      await page.waitForFunction(() => window.gridReads.includes("data"));
    }
    const fetched = await reads();
    if (scoped) {
      assert.deepEqual(fetched, []);
    }
    return { scoped, activeReads: fetched.length };
  });

  await exec(
    "BEGIN; UPDATE watch_notes SET title='live'; INSERT INTO watch_other VALUES(2); COMMIT;",
  );
  await ready("live");
  await click(toggle);
  await state(false);
  await tab("Log");
  await waitLabel("left the grid", "!!document.querySelector('.monitor-bar')");
  assert.equal(
    await panel("localStorage.getItem('panel-auto-refresh')"),
    "false",
  );
  await open();
  await ready("live");
  await state(false);
  await reads();
  await exec("UPDATE watch_notes SET title='manual'");
  await waitLabel("pending changes", dirty);
  assert.equal(await panel(value()), "live");
  assert.deepEqual(await reads(), []);
  await capture("refresh-paused");
  await click(".db-pagination button", "Refresh rows");
  await ready("manual");
  await state(false);
  await exec("UPDATE watch_notes SET title='resumed'");
  await waitLabel("another pending change", dirty);
  await click(toggle);
  await state(true);
  await ready("resumed");

  const input = '[aria-label="Value of title"]';
  if (scoped) {
    await click(".db-edit-row", "Edit row 1");
    await change(input, "saved");
    await exec("INSERT INTO watch_other VALUES(3)");
    await click(".db-edit-bar button", "Review changes");
    await click(".db-change-review button", "Update row");
    await ready("saved");
  }
  await click(".db-edit-row", "Edit row 1");
  await change(input, "draft");
  assert.equal(
    await panel(`document.querySelector('${toggle}').disabled`),
    true,
  );
  await reads();
  await exec("UPDATE watch_notes SET title='external'");
  await waitLabel(
    "unsafe edit blocked",
    "[...document.querySelectorAll('.db-edit-bar button:disabled')].some(button => button.textContent.trim() === 'Review changes')",
  );
  assert.equal(
    await panel(`document.querySelector('${input}')?.value`),
    "draft",
  );
  assert.deepEqual(await reads(), []);
  assert.equal(
    await panel("document.querySelector('.db-notice')?.textContent ?? ''"),
    "",
    "a previous save notice must not appear over a conflicted draft",
  );
  await capture("refresh-editing");
  await click(".db-edit-bar button", "Cancel");
  await ready("external");
  await state(true);
  await page.evaluate(() => {
    window.stopWatching();
    delete window.gridReads;
    delete window.stopWatching;
  });

  await open("watch_view");
  await ready("external");
  await exec("UPDATE watch_notes SET title='through view'");
  await ready("through view");

  // FTS5 reads external content and can write its own shadow tables indirectly.
  await exec(`CREATE VIRTUAL TABLE watch_index USING fts5(title,content='watch_notes',content_rowid='id');
    CREATE VIRTUAL TABLE watch_fts USING fts5(title);
    INSERT INTO watch_fts VALUES('one');`);
  await open("watch_index");
  await ready("through view");
  await exec("UPDATE watch_notes SET title='indexed'");
  await ready("indexed");
  await open("watch_fts_content");
  await exec("INSERT INTO watch_fts VALUES('two')");
  await waitLabel(
    "shadow table and sidebar count",
    `document.querySelector('.db-scroll[aria-busy=false] [aria-label="Copy c0 cell, row 2"]')?.textContent === 'two' &&
      document.querySelector('aside [title=watch_fts_content] code')?.textContent === '2'`,
  );

  // Keep the reader on the same filtered and sorted page as it updates.
  await exec(
    "INSERT INTO watch_notes SELECT id+1, 'grid' FROM events WHERE id<=125",
  );
  await open();
  await ready("indexed");
  await change('.db-search input[aria-label="Filter rows"]', "grid");
  await click(".db-search button", "Apply filter");
  await ready("grid");
  await click(".db-data th button", "Sort by id");
  await waitLabel(
    "sorted grid",
    "document.querySelector('.db-scroll[aria-busy=false] th')?.ariaSort === 'ascending'",
  );
  await click(".db-pagination button", "Next page");
  await ready("grid", 61);
  const top = "document.querySelector('.db-data .db-scroll').scrollTop";
  await panel(top + " = 280");
  assert.equal(await panel(top), 280);
  await exec("UPDATE watch_notes SET title='grid updated' WHERE id=62");
  await ready("grid updated", 61);
  assert.equal(
    await panel(
      "document.querySelector('.db-pagination [role=status]').textContent",
    ),
    "51–100 of 125",
  );
  assert.equal(
    await panel("document.querySelector('.db-data th').ariaSort"),
    "ascending",
  );
  assert.equal(
    await panel(top),
    280,
    "live refresh reset the reader's scroll position",
  );
  await click(toggle);
  await state(false);
  await exec("INSERT INTO watch_notes(title) VALUES ('grid added')");
  await waitLabel("paused on page two", dirty);
  await click(".db-pagination button", "Next page");
  await ready("grid added", 126);
  assert.equal(
    await panel(
      "document.querySelector('.db-pagination [role=status]').textContent",
    ),
    "101–126 of 126",
  );
  await state(false);
  await click(toggle);
  await state(true);
  await exec(
    "DROP TABLE watch_index; DROP TABLE watch_fts; DROP VIEW watch_view; DROP TABLE watch_notes; DROP TABLE watch_other;",
  );
};
