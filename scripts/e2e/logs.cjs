const assert = require("node:assert/strict");
const fs = require("node:fs");
const { library } = require("./fixture.cjs");

module.exports = async ({
  page,
  panel,
  click,
  waitLabel,
  change,
  download,
  tab,
  editor,
  measure,
  shot,
  check,
}) => {
  const emit = (start, end) =>
    page.evaluate(
      async ([start, end]) => {
        const db = window.sqlite.bench;
        for (let i = start; i <= end; i++) {
          await db.query("SELECT " + i + " AS e2e_log_" + i);
        }
      },
      [start, end],
    );
  const count = (visible, total = 500) =>
    waitLabel(
      `Log ${visible} of ${total}`,
      `document.querySelector('.monitor-bar span')?.textContent === '${visible} of ${total} events'`,
    );
  const search = (value) => change(".monitor-search input", value);
  const button = (name) => click(".monitor-bar button", name);
  const exported = async () =>
    JSON.parse(
      fs.readFileSync(
        await download("connection-log.json", () => button("Export JSON")),
        "utf8",
      ),
    );
  const limit = (n) => change('select[aria-label="Log retention"]', String(n));
  const first = "document.querySelector('.monitor-summary code')?.textContent";
  const mounted = async () => {
    const rows = await panel(
      "document.querySelectorAll('.monitor-list .monitor-summary').length",
    );
    check(
      rows > 0 && rows <= 100,
      `Log mounted ${rows} rows for 500 events (budget 100)`,
    );
    return rows;
  };

  await tab("Log");
  await waitLabel(
    "Live log",
    "!!document.querySelector('.monitor-bar [data-live=true]')",
  );
  await measure("Log streaming", async () => {
    await emit(1001, 1640);
    await count(500);
    await waitLabel("Newest SQL", `${first} === 'SELECT 1640 AS e2e_log_1640'`);
    return { generated: 640, retained: 500, mounted: await mounted() };
  });
  await shot("logs-live");
  await measure("Log scroll to oldest", async () => {
    await panel(
      "(() => {const list = document.querySelector('.monitor-list'); list.scrollTop = list.scrollHeight; return true})()",
    );
    await waitLabel(
      "Oldest retained SQL in viewport",
      `(() => {
      const list = document.querySelector('.monitor-list');
      const row = Array.from(list.querySelectorAll('.monitor-summary code')).at(-1);
      if (row?.textContent !== 'SELECT 1141 AS e2e_log_1141') return false;
      const bounds = row.getBoundingClientRect(), viewport = list.getBoundingClientRect();
      return bounds.height > 0 && bounds.top < viewport.bottom && bounds.bottom > viewport.top;
    })()`,
    );
    return { mounted: await mounted() };
  });
  await shot("logs-oldest");

  await measure("Log expand and scroll back", async () => {
    const oldest = "SELECT 1141 AS e2e_log_1141";
    await click(".monitor-summary", oldest);
    await waitLabel(
      "Expanded SQL",
      `document.querySelector('.monitor-event:not([hidden]) pre')?.textContent === '${oldest}'`,
    );
    await panel("document.querySelector('.monitor-list').scrollTop = 0");
    await waitLabel(
      "Back to newest SQL",
      `${first} === 'SELECT 1640 AS e2e_log_1640'`,
    );
    assert.equal(
      await panel(
        "document.querySelector('.monitor-summary').getAttribute('aria-expanded')",
      ),
      "false",
    );
    return { mounted: await mounted() };
  });

  await measure("Log filters", async () => {
    await search("e2e_log_1140");
    await count(0);
    await search("e2e_log_13");
    await count(100);
    const source = '.monitor-filters select[aria-label="Log source"]';
    await change(source, "DevTools");
    await count(0);
    await change(source, "App");
    await count(100);
    await change(source, "");
    await search("");
    await count(500);
    return {};
  });

  await button("Pause");
  await waitLabel(
    "Paused",
    "!!document.querySelector('.monitor-bar [data-live=false]')",
  );
  await emit(1641, 1642);
  await search("e2e_log_164");
  await count(1);
  await shot("logs-paused");
  assert.equal(await panel(first), "SELECT 1640 AS e2e_log_1640");
  const paused = await exported();
  assert.equal(paused.length, 1);
  assert.equal(paused[0].message.sql, "SELECT 1640 AS e2e_log_1640");
  await button("Resume");
  await count(3);
  assert.equal(await panel(first), "SELECT 1642 AS e2e_log_1642");
  await search("");
  await count(500);
  await measure("Log capacity and export", async () => {
    await limit(1000);
    await emit(1643, 1762);
    await count(620, 620);
    await search("e2e_log_15");
    await count(100, 620);
    const filtered = await exported();
    assert.equal(filtered.length, 100);
    assert(
      filtered.every(
        ({ message }, i) =>
          message.sql === "SELECT " + (1599 - i) + " AS e2e_log_" + (1599 - i),
      ),
    );
    await search("");
    await limit(100);
    await count(100, 100);
    const reduced = await exported();
    assert.equal(reduced.length, 100);
    assert.equal(reduced.at(-1).message.sql, "SELECT 1663 AS e2e_log_1663");
    await limit(500);
    await count(100, 100);
    return { exported: filtered.length, retained: reduced.length };
  });
  await button("Clear");
  await count(0, 0);
  assert.equal(
    await panel("document.querySelectorAll('.monitor-summary').length"),
    0,
  );

  const sql = "SELECT sqlite_version() AS sqliteVersion";
  const supportsRole =
    library.localeCompare("3.0.1", "en", { numeric: true }) >= 0;
  await click("aside button", "Refresh structure and rows");
  await waitLabel(
    "Refreshed table counts",
    "Array.from(document.querySelectorAll('.monitor-summary code')).some(el => el.textContent.startsWith('SELECT count(*) AS n FROM main.'))",
  );
  const refresh = await exported();
  const catalog = refresh.filter(({ message }) =>
    message.sql?.includes("FROM main.sqlite_schema"),
  );
  assert.equal(catalog.length, 1, "Refresh should read the catalog once");
  assert.equal(catalog[0].message.role, supportsRole ? "devTool" : undefined);
  assert.equal(
    refresh.filter(({ message }) =>
      message.sql?.startsWith("SELECT count(*) AS n FROM main."),
    ).length,
    1,
    "Refresh should batch the table counts once",
  );
  await search(sql);
  await waitLabel("Automatic reads are visible", `${first} === '${sql}'`);
  await tab("Query");
  await editor(sql);
  await click(".sql-run", "Run SQL");
  await waitLabel(
    "Manual SQL",
    "!!document.querySelector('.sql-grid tbody td')",
  );
  await page.evaluate((sql) => window.sqlite.bench.query(sql), sql);
  await tab("Log");
  await search(sql);
  await waitLabel(
    "App, Query and panel reads",
    `${first} === '${sql}' && document.querySelectorAll('.monitor-summary').length >= 3`,
  );
  const events = await exported();
  const reads = events.filter(({ message }) => message.source === "internal");
  assert.equal(reads.length, 1, "Refresh should read the SQLite version once");
  assert.deepEqual(
    events
      .filter(({ message }) => message.source !== "internal")
      .map(({ message }) => message.source),
    ["app", "devtools"],
  );
  for (const { message } of events) {
    assert.equal(message.sql, sql);
    if (supportsRole && message.source === "internal") {
      assert.equal(message.role, "devTool");
    } else {
      assert(!("role" in message));
    }
  }
  assert.deepEqual(
    await panel(
      "Array.from(document.querySelectorAll('.monitor-role'), el => el.textContent)",
    ),
    supportsRole ? ["devTool"] : [],
  );
  await shot("logs-roles");
};
