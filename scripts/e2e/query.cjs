const assert = require("node:assert/strict");
const fs = require("node:fs");
const { attach } = require("./browser.cjs");
const { library } = require("./fixture.cjs");
module.exports = async ({
  cdp,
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
  const supportsCursor = await page.evaluate(
    () => typeof window.sqlite.bench.devTool.openCursor === "function",
  );
  if (library === "2.4.0-beta.1") {
    assert.equal(supportsCursor, false);
  }
  if (library === "2.4.0-beta.2") {
    assert.equal(supportsCursor, true);
  }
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
        const cells = await panel(
          "document.querySelectorAll('.sql-grid thead th[title]').length",
        );
        check(
          cells > 0 && cells < 32,
          "Wide query mounted " + cells + " columns",
        );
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

  const dev = await attach(cdp, "devtools_app.html");
  const bottom = await dev.evaluate("innerHeight");
  const editorHeight = "document.querySelector('.sql-editor').offsetHeight";
  const initialHeight = await panel(editorHeight);
  const { x, y } = await panel(`(() => {
    const bar = document.querySelector('.sql-main [role=separator]').getBoundingClientRect();
    return { x: bar.left + bar.width / 4, y: ${bottom} - innerHeight + bar.top + bar.height / 2 };
  })()`);
  const drag = (type, y) =>
    dev.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
    });
  await drag("mousePressed", y);
  await drag("mouseMoved", y + 48);
  await waitLabel("editor expands", `${editorHeight} > ${initialHeight}`);
  await drag("mouseMoved", bottom - 8);
  await waitLabel(
    "first row and pagination stay visible at the lower limit",
    `(() => {
      const grid = document.querySelector('.sql-grid');
      return grid.offsetHeight === parseFloat(getComputedStyle(grid).minHeight)
        && grid.querySelector('tbody td').getBoundingClientRect().bottom <= grid.getBoundingClientRect().bottom
        && document.querySelector('.sql-pages').getBoundingClientRect().bottom <= innerHeight;
    })()`,
  );
  await drag("mouseMoved", y - 48);
  await drag("mouseReleased", y - 48);
  await waitLabel("editor minimum", `${editorHeight} === ${initialHeight}`);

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
  await run(
    "INSERT INTO events VALUES(100001,'qa','once',1) RETURNING id",
    1,
    "Live write with RETURNING",
  );
  assert.equal(await panel(cell), "100001");
  await page.evaluate(() =>
    window.sqlite.bench.exec("DELETE FROM events WHERE id=100001"),
  );
  await editor("SELECT id FROM events WHERE 0");
  await click(".sql-run", "Run SQL");
  await waitLabel(
    "empty result with headers",
    "document.querySelector('.sql-grid .sql-note')?.textContent==='No matching rows.'",
  );
  assert.deepEqual(await json(), { columns: ["id"], rows: [] });

  const action = (label) => click(".sql-console > .sql-tools button", label);
  if (!supportsCursor) {
    assert.equal(
      await panel(
        "Array.from(document.querySelectorAll('.sql-console > .sql-tools button:disabled'), b=>b.textContent.trim()).filter(name=>name==='Stream rows'||name==='Explain').length",
      ),
      2,
    );
    return;
  }
  await editor("SELECT label FROM events WHERE id=10");
  await action("Explain");
  await waitLabel(
    "explain without running",
    "document.querySelector('.sql-results[data-mode=explain] .sql-grid')?.textContent.includes('SEARCH events')",
  );
  for (const mode of ["Stream rows", "Explain"]) {
    await editor("SELECT 1; DELETE FROM events WHERE id=1");
    await action(mode);
    await waitLabel(
      "rejected second statement",
      "!!document.querySelector('.sql-failure')",
    );
    assert.deepEqual(
      await page.evaluate(() =>
        window.sqlite.bench.query("SELECT amount FROM events WHERE id=1"),
      ),
      [{ amount: 3 }],
    );
  }
  for (const mode of ["Run SQL", "Stream rows"]) {
    await editor(
      "SELECT sum(a.id+b.id) FROM events a CROSS JOIN events b WHERE a.id<=1000",
    );
    await action(mode);
    await waitLabel(
      "stop enabled",
      "!!document.querySelector('.sql-stop:enabled')",
    );
    await measure("Stop " + mode, async () => {
      await action("Stop");
      await waitLabel(
        "confirmed cancellation",
        "document.querySelector('.sql-console > .sql-tools [role=status]')?.textContent==='Stopped'",
      );
    });
    await run("SELECT 42", 1, "Recover after Stop");
    assert.equal(await panel(cell), "42");
  }
  const loaded =
    "Number(document.querySelector('.sql-results[data-mode=cursor] [role=status]')?.textContent.split(' ')[0])";
  const stream = async (sql, wide = false) => {
    await editor(sql);
    await measure(wide ? "Stream 100k x 96" : "Stream 100k rows", async () => {
      const start = Date.now();
      await action("Stream rows");
      await waitLabel("first batch", loaded + ">0 && " + cell + "==='1'");
      const firstBatchMs = Date.now() - start;
      for (let i = 20000; i <= 100000; i += 20000) {
        await waitLabel("streamed " + i, loaded + ">=" + i);
      }
      await waitLabel(
        "complete stream",
        "!!document.querySelector('.sql-results[data-mode=cursor][aria-busy=false]')",
      );
      const rendered = await panel(countDOM);
      check(
        rendered > 0 && rendered < 60,
        "Stream mounted " + rendered + " rows",
      );
      return { firstBatchMs, returned: await panel(loaded), rendered };
    });
    const scroll = async (row, right = false) => {
      await panel(
        "(()=>{const s=document.querySelector('.sql-grid');s.scrollTop="
          + (row - 1) * 28
          + ";s.scrollLeft="
          + (right ? "s.scrollWidth" : "0")
          + ";return true})()",
      );
      const selector =
        ".sql-grid tr[data-index='"
        + (row - 1)
        + "'] td[data-kind]"
        + (right ? "[aria-colindex='96']" : "");
      await waitLabel(
        "row " + row,
        "document.querySelector("
          + JSON.stringify(selector)
          + ")?.textContent==="
          + JSON.stringify(String(row + (right ? 95 : 0))),
      );
    };
    await scroll(50000);
    // Capture clipboard output inside the isolated panel without touching the host clipboard.
    const visible = await panel(`(() => {
      const grid = document.querySelector(".sql-grid");
      const bottom = grid.getBoundingClientRect().top + grid.clientTop + grid.clientHeight;
      const top = grid.getBoundingClientRect().top + grid.clientTop + grid.querySelector("thead").offsetHeight;
      const ids = Array.from(grid.querySelectorAll("tr[data-index]")).filter(row => {
        const rect = row.getBoundingClientRect();
        return rect.bottom > top && rect.top < bottom;
      }).map(row => Number(row.dataset.index) + 1);
      Object.defineProperty(navigator, "clipboard", {configurable: true, value: {
        writeText: async text => { window.copied = text; }
      }});
      return ids;
    })()`);
    try {
      await click(".sql-results button", "Copy visible");
      const text = await waitLabel("visible rows", "window.copied");
      const [header, ...rows] = text.split("\r\n");
      assert.equal(header.split("\t").length, wide ? 96 : 4);
      assert.deepEqual(
        rows.map((row) => Number(row.split("\t")[0])),
        visible,
      );
      assert(visible.includes(50000));
    } finally {
      await panel("delete navigator.clipboard; delete window.copied");
    }
    await scroll(100000, wide);
    await shot(wide ? "query-stream-wide" : "query-stream");
    await scroll(1);
  };
  await stream(all);
  // A live change made after streaming must never appear in this result's files.
  await page.evaluate(() =>
    window.sqlite.bench.exec("UPDATE events SET amount=-1 WHERE id=100000"),
  );
  try {
    const exported = await json();
    assert.deepEqual(exported.columns, data.columns);
    assert.equal(exported.rows.length, 100000);
    assert(
      exported.rows.every(
        ([id, category, label, amount], i) =>
          id === i + 1
          && category === "group-" + String(id % 100).padStart(2, "0")
          && label === "event-" + String(id).padStart(6, "0")
          && amount === id * 3,
      ),
    );
    const csv = await download("query-results.csv", () =>
      click(".sql-results button", "CSV"),
    );
    const lines = fs.readFileSync(csv, "utf8").split("\r\n");
    assert.equal(lines[0], exported.columns.join(","));
    assert.equal(lines.length, 100001);
    assert(
      exported.rows.every((row, index) => row.join(",") === lines[index + 1]),
    );
  } finally {
    await page.evaluate(() =>
      window.sqlite.bench.exec("UPDATE events SET amount=id*3 WHERE id=100000"),
    );
  }
  await stream("SELECT * FROM wide ORDER BY id", true);
};
