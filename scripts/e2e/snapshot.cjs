const assert = require("node:assert/strict");
module.exports = async ({
  page,
  panel,
  click,
  tab,
  change,
  waitLabel,
  measure,
  check,
  shot,
}) => {
  await tab("OPFS");
  await waitLabel(
    "version file",
    "!!document.querySelector('.opfs-file[data-role=Current]')",
  );
  await measure("Snapshot open", async () => {
    await click(".opfs-file button", "Preview 0.0.0.sqlite3");
    await waitLabel(
      "first snapshot row",
      "document.querySelector('.snapshot-grid')?.textContent.includes('event-000001')",
    );
  });
  await click(".snapshot-tabs button", "Query");
  const run = () => click(".snapshot-run", "Run SQL");
  const edit = (sql) => change(".snapshot-editor", sql);
  const status =
    "document.querySelector('.snapshot-pane .snapshot-bar strong + small')?.textContent";
  const alert =
    "document.querySelector('.snapshot-pane [role=alert]')?.textContent";
  const scroll = "document.querySelector('.snapshot-pane .snapshot-scroll')";
  const grid = "document.querySelector('.snapshot-grid')";
  const rendered = async () => {
    const rows = await panel(
      grid + ".querySelectorAll('tbody tr:has(td[title])').length",
    );
    check(
      rows > 0 && rows <= 100,
      "Snapshot mounted " + rows + " rows for 1000 results (budget 100)",
    );
    return { rendered: rows };
  };
  await edit("SELECT * FROM wide ORDER BY id");
  await measure("Snapshot 100k x 96", async () => {
    await run();
    await waitLabel(
      "snapshot truncation",
      status + "?.startsWith('First 1000 rows')",
    );
    assert.equal(await panel(grid + ".getAttribute('aria-colcount')"), "96");
    const mounted = await panel(
      grid + ".querySelectorAll('thead th[aria-colindex]').length",
    );
    assert(mounted > 0 && mounted < 32, "Snapshot column window");
    assert.equal(
      await panel(grid + ".querySelector('td[title]')?.textContent"),
      "1",
    );
    return { returned: 1000, columns: 96, ...(await rendered()) };
  });
  await shot("snapshot-wide");
  await measure("Snapshot scroll", async () => {
    for (const id of [500, 1000, 1, 1000]) {
      await panel(
        `(()=>{const s=${scroll};s.scrollTop=${id === 1 ? 0 : id === 500 ? "s.scrollHeight/2-60" : "s.scrollHeight"};s.scrollLeft=${id === 1 ? 0 : "s.scrollWidth"};return true})()`,
      );
      await waitLabel(
        "visible snapshot ID " + id,
        `(()=>{
        const s=${scroll},b=s.getBoundingClientRect();
        const row=s.querySelector('tr[data-index="${id - 1}"]');
        const cell=row?.querySelector('td[aria-colindex="${id === 1 ? 1 : 96}"]');
        if(!cell||cell.title!=="${id === 1 ? 1 : id + 95}")return false;
        const r=cell.getBoundingClientRect();
        return r.bottom>b.top&&r.top<b.bottom&&r.left<b.right&&r.right>b.left;
      })()`,
      );
    }
    return rendered();
  });
  await shot("snapshot-last");
  await edit("SELECT zeroblob(1048576) FROM events LIMIT 9");
  await measure("Snapshot 8 MiB budget", async () => {
    await run();
    await waitLabel(
      "8 MiB truncation",
      status + "?.startsWith('First 8 rows')",
    );
    assert.equal(
      await panel(grid + ".querySelectorAll('td[title]').length"),
      8,
    );
  });
  await edit("DELETE FROM events");
  await run();
  await waitLabel(
    "read only rejection",
    alert + "?.toLowerCase().includes('read only')",
  );
  await edit("SELECT count(*) FROM events a CROSS JOIN events b");
  await measure("Snapshot deadline", async () => {
    await run();
    await waitLabel(
      "SQLite interrupted",
      alert + "?.toLowerCase().includes('interrupt')",
    );
  });
  await edit("SELECT count(*) FROM events");
  await run();
  await waitLabel(
    "snapshot recovery",
    grid + "?.querySelector('td[title]')?.title==='100000'",
  );
  for (let i = 1; i <= 50; i++) {
    await edit("SELECT " + i);
    await run();
    await waitLabel(
      "snapshot value " + i,
      grid + "?.querySelector('td[title]')?.title==='" + i + "'",
    );
  }
  await measure("Snapshot history", async () => {
    await click(".snapshot-tabs button", "Log");
    await waitLabel(
      "latest preview SQL",
      "document.querySelector('.snapshot-event pre')?.textContent==='SELECT 50'",
    );
    const mounted = await panel(
      "document.querySelectorAll('.snapshot-event').length",
    );
    check(
      mounted < 40,
      "Preview log mounted " + mounted + " rows (budget <40)",
    );
    await panel(
      "(()=>{const s=document.querySelector('dialog .snapshot-scroll');s.scrollTop=s.scrollHeight;return true})()",
    );
    await waitLabel(
      "oldest preview SQL",
      "Array.from(document.querySelectorAll('.snapshot-event pre')).at(-1)?.textContent==='SELECT * FROM wide ORDER BY id'",
    );
    await click(".snapshot-event:last-child button", "Open in editor");
    await waitLabel(
      "reopen oldest SQL",
      "document.querySelector('.snapshot-editor')?.value==='SELECT * FROM wide ORDER BY id'",
    );
    return { mounted };
  });
  await click("dialog button", "Close preview");
  assert.deepEqual(
    await page.evaluate(() =>
      window.sqlite.bench.query("SELECT count(*) AS n FROM events"),
    ),
    [{ n: 100000 }],
  );
};
