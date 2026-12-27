const assert = require("node:assert/strict");

module.exports = async ({
  page,
  panel,
  click,
  waitLabel,
  change,
  tab,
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
  await button("Resume");
  await count(3);
  assert.equal(await panel(first), "SELECT 1642 AS e2e_log_1642");
  await search("");
  await count(500);
  await button("Clear");
  await count(0, 0);
  assert.equal(
    await panel("document.querySelectorAll('.monitor-summary').length"),
    0,
  );
};
