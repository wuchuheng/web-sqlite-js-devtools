const assert = require("node:assert/strict");
const fs = require("node:fs");
module.exports = async ({
  page,
  panel,
  click,
  tab,
  waitLabel,
  editor,
  measure,
  download,
  shot,
  check,
}) => {
  await tab("Query");
  const all = "SELECT id, category, label, amount FROM events ORDER BY id";
  const countDOM =
    "document.querySelectorAll('.sql-grid tbody tr:has(td)').length";
  const cell = "document.querySelector('.sql-grid tbody td')?.textContent";
  await measure("Application query without LIMIT", async () => {
    const result = await page.evaluate(async (sql) => {
      const start = performance.now();
      const rows = await window.sqlite.bench.query(sql);
      return {
        dbToAppMs: Math.round(performance.now() - start),
        received: rows.length,
        correct: rows.every(
          ({ id, amount }, i) => id === i + 1 && amount === id * 3,
        ),
      };
    }, all);
    assert.equal(result.received, 100000);
    assert(result.correct);
    return result;
  });
  async function run(sql, total, label) {
    await editor(sql);
    await measure(label, async () => {
      await click(".sql-run", "Run SQL");
      const status = await waitLabel(
        "SQL status",
        `document.querySelector('.sql-results [role=status]')?.textContent`,
      );
      const returned = Math.min(10000, total);
      assert.equal(Number(status.split(" ")[0]), returned);
      assert.equal(status.includes("Truncated"), total > 10000);
      assert.equal(
        await panel("!!document.querySelector('.sql-results > .sql-note')"),
        total > 10000,
      );
      const rendered = await waitLabel("query data rows", countDOM);
      if (sql.includes("FROM wide")) {
        check(
          rendered < 50,
          "Wide query mounted " + rendered + " rows (budget <50)",
        );
      } else {
        assert.equal(rendered, Math.min(total, 100));
      }
      return {
        total,
        returned,
        rendered,
        sqlMs: Number(status.match(/([\d.]+) ms/)[1]),
      };
    });
  }
  for (const n of [9999, 10000, 10001]) {
    await run(all + " LIMIT " + n, n, "Query boundary " + n);
  }
  for (let i = 0; i < 3; i++) {
    await run(all, 100000, "Query without LIMIT");
  }
  assert.equal(await panel(cell), "1");
  await shot("query-100k");
  const json = async () =>
    JSON.parse(
      fs.readFileSync(
        await download("query-results.json", () =>
          click(".sql-results button", "JSON"),
        ),
        "utf8",
      ),
    );
  const data = await json();
  assert.deepEqual(data.columns, ["id", "category", "label", "amount"]);
  assert.equal(data.rows.length, 10000);
  assert(
    data.rows.every(
      ([id, category, label, amount], i) =>
        id === i + 1
        && category === "group-" + String(id % 100).padStart(2, "0")
        && label === "event-" + String(id).padStart(6, "0")
        && amount === 3 * id,
    ),
  );
  await click(".sql-pages button", "Next page");
  await waitLabel("second page", cell + "==='101'");
  assert.equal(await panel(countDOM), 100);
  await run(
    "SELECT NULL AS a, 9223372036854775807 AS a, x'00FF' AS b, '中文' AS c",
    1,
    "Query after page change",
  );
  assert.deepEqual(await json(), {
    columns: ["a", "a", "b", "c"],
    rows: [
      [null, { $integer: "9223372036854775807" }, { $blob: "00ff" }, "中文"],
    ],
  });
  assert.equal(await panel(cell), "NULL");
  await run("SELECT * FROM wide ORDER BY id", 100000, "Query 100k x 96");
  await panel(
    "(()=>{const s=document.querySelector('.sql-grid');s.scrollTop=s.scrollHeight;s.scrollLeft=s.scrollWidth;return true})()",
  );
  await waitLabel(
    "wide query row 100",
    "document.querySelector('.sql-grid tbody tr:last-child td:last-child')?.textContent==='195'",
  );
  await click(".sql-pages button", "Next page");
  await waitLabel("wide page starts at 101", cell + "==='101'");
  check(
    await panel("document.querySelector('.sql-grid').scrollTop===0"),
    "Wide query page 2 did not reset vertical scroll",
  );
};
