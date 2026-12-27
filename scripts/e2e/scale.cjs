const assert = require("node:assert/strict");

module.exports = async ({
  page,
  panel,
  tab,
  click,
  change,
  measure,
  waitLabel,
  editor,
  shot,
}) => {
  const choose = async (name) => {
    await click("aside a", name);
    await waitLabel(
      "selected " + name,
      "document.querySelector('.db-masthead strong')?.title==="
        + JSON.stringify(name),
    );
  };
  const baseline = page.workers().length;
  const branchCount = "document.querySelectorAll('aside .db-branch').length";
  const exec = (sql) =>
    page.evaluate((sql) => window.sqlite.bench.exec(sql), sql);
  const openTable = (name) =>
    click("aside .db-branch[aria-current] + .db-children .db-object", name);
  const row =
    "document.querySelector('.db-scroll[aria-busy=false] .db-grid tbody tr .db-cell')?.textContent";
  const closed = async (name) => {
    await choose("bench");
    await page.evaluate((name) => window.sqlite[name].close(), name);
    await waitLabel("closed " + name, branchCount + "===1");
  };
  await tab("Tables");
  for (const count of [10, 50]) {
    await measure("concurrent connections " + count, async () => {
      const size = await page.evaluate(async (count) => {
        for (let i = 1; i < count; i++) {
          if (window.sqlite["db" + i]) {
            continue;
          }
          const db = await window.openDB("db" + i);
          await db.exec(
            "CREATE TABLE property(v); INSERT INTO property VALUES(" + i + ")",
          );
        }
        const values = await Promise.all(
          Array.from({ length: count - 1 }, async (_, i) => {
            const [row] = await window.sqlite["db" + (i + 1)].query(
              "SELECT v FROM property",
            );
            return row.v;
          }),
        );
        if (!values.every((v, i) => v === i + 1)) {
          throw new Error("Wrong database returned");
        }
        return Object.keys(window.sqlite).length;
      }, count);
      assert.equal(size, count);
      await waitLabel("all connections", branchCount + "===" + count);
      await choose("db" + (count - 1));
      await openTable("property");
      await waitLabel("isolated data", row + "==='" + (count - 1) + "'");
      await choose("bench");
      return { connections: size, workers: page.workers().length };
    });
  }
  await page.evaluate(async () => {
    for (const [name, db] of Object.entries(window.sqlite)) {
      if (name !== "bench") {
        await db.close();
      }
    }
  });
  await waitLabel("no stale connections", branchCount + "===1");
  assert(page.workers().length <= baseline + 2);

  await measure("100 migrations", async () => {
    await page.evaluate(async () => {
      const db = await window.openDB("history", {
        releases: Array.from({ length: 100 }, (_, i) => ({
          version: "1.0." + i,
          migrationSQL:
            i === 0
              ? "CREATE TABLE migrations(id INTEGER PRIMARY KEY)"
              : "INSERT INTO migrations VALUES(" + i + ")",
          seedSQL: i === 0 ? "INSERT INTO migrations VALUES(0)" : null,
        })),
      });
      if ((await db.query("SELECT count(*) n FROM migrations"))[0].n !== 100) {
        throw new Error("Missing migration");
      }
    });
    await choose("history");
    await tab("Migrations");
    await waitLabel(
      "complete release timeline",
      "document.querySelectorAll('.migration-timeline button').length===101 && document.querySelector('.db-migration code')?.textContent==='1.0.99'",
    );
    await click(".migration-timeline button:nth-last-child(2)");
    await waitLabel(
      "first migration and seed",
      "document.querySelectorAll('.migration-code pre').length===2 && document.querySelector('.migration-code pre')?.textContent.includes('CREATE TABLE migrations')",
    );
    return { versions: 101 };
  });
  await closed("history");
  await measure("1000 tables", async () => {
    await page.evaluate(async () => {
      const db = await window.openDB("catalog");
      await db.exec(
        "BEGIN;"
          + Array.from(
            { length: 1000 },
            (_, i) =>
              "CREATE TABLE item_"
              + String(i).padStart(3, "0")
              + "(id INTEGER PRIMARY KEY);",
          ).join("")
          + "INSERT INTO item_999 VALUES(42);COMMIT",
      );
    });
    await choose("catalog");
    await tab("Tables");
    await waitLabel(
      "catalog count",
      "document.querySelector('.db-inventory h3 span')?.textContent==='1000'",
    );
    const objects = await panel(
      "document.querySelectorAll('.db-inventory section > button,aside .db-branch[aria-current] + .db-children a.db-object').length",
    );
    assert(objects > 0 && objects <= 200);
    await click("aside .db-catalog-page button", "Next Tables page");
    await click(".db-inventory .db-catalog-page button", "Next Tables page");
    await waitLabel(
      "second group in both lists",
      "!!document.querySelector('aside a[title=item_100]') && !!document.querySelector('.db-inventory button[title=item_100]')",
    );
    await click("aside button", "Find objects");
    await change("aside input[aria-label='Find objects']", "item_999");
    await openTable("item_999");
    await waitLabel("last table", row + "==='42'");
    await change("aside input[aria-label='Find objects']", "");
    return { objects };
  });
  await closed("catalog");

  await tab("Query");
  for (const width of [500, 1000]) {
    await exec(
      "CREATE VIEW v"
        + width
        + " AS SELECT "
        + Array.from({ length: width }, (_, i) => "id+" + i + " c" + i).join(
          ",",
        )
        + " FROM events",
    );
    await editor("SELECT * FROM v" + width + " LIMIT 100");
    await measure("100 rows by " + width + " columns", async () => {
      await click(".sql-run", "Run SQL");
      await waitLabel(
        "wide grid",
        "document.querySelector('.sql-grid table')?.getAttribute('aria-colcount')==='"
          + width
          + "'",
      );
      await panel(
        "(()=>{const s=document.querySelector('.sql-grid');s.scrollTop=s.scrollHeight;s.scrollLeft=s.scrollWidth;return true})()",
      );
      await waitLabel(
        "bottom right",
        "document.querySelector('.sql-grid tbody tr:last-child td:last-child')?.textContent==='"
          + (width + 99)
          + "'",
      );
      const cells = await panel(
        "document.querySelectorAll('.sql-grid td').length",
      );
      assert(cells > 0 && cells < 3000);
      return { cells };
    });
  }
  await tab("Tables");
  await exec("CREATE TABLE big(id INTEGER PRIMARY KEY)");
  for (const count of [1000000, 10000000]) {
    const start = count === 1000000 ? 0 : 1000000;
    await page.evaluate(
      async ({ start, count }) => {
        await window.sqlite.bench.transaction(async (tx) => {
          for (let n = start; n < count; n += 100000) {
            await tx.exec("INSERT INTO big SELECT id+" + n + " FROM events");
          }
        });
      },
      { start, count },
    );
    if (!start) {
      await openTable("big");
    }
    const status =
      "document.querySelector('.db-pagination [role=status]')?.textContent";
    await waitLabel("exact total", status + "?.endsWith(' of " + count + "')");
    await measure("deep page " + count, async () => {
      await click(".db-pagination button", "Last page");
      await waitLabel(
        "last id",
        status
          + "?.endsWith('–"
          + count
          + " of "
          + count
          + "') && document.querySelector('.db-scroll[aria-busy=false] tbody tr:last-child .db-cell')?.textContent==='"
          + count
          + "'",
      );
      return { rows: count };
    });
  }
  await shot("deep-table");
  assert(page.workers().length <= baseline + 2);
};
