const assert = require("node:assert/strict");

// Read one committed frame. A page or sort control can change before its rows.
function snapshot(summary, page, order, first, count) {
  const grid = document.querySelector(
    '.db-scroll[aria-busy="false"] table[aria-label="Rows of events"]',
  );
  const bar = document.querySelector(".db-data .db-pagination");
  if (
    !grid
    || (count > 100
      ? Number(grid.getAttribute("aria-rowcount")) !== count + 1
      : grid.tBodies[0].rows.length !== count)
    || !bar
    || bar.querySelector('[role="status"]').textContent !== summary
    || bar.querySelector("input").value !== String(page)
    || grid.querySelector("th")?.getAttribute("aria-sort") !== order
    || (first && grid.querySelector(".db-cell")?.textContent !== String(first))
  ) {
    return false;
  }
  return {
    rows: Array.from(grid.querySelectorAll("tbody tr:has(td)"), (row) =>
      Array.from(row.cells, (cell) => cell.textContent),
    ),
    disabled: Array.from(
      bar.querySelectorAll("button[aria-label$=page]"),
      (b) => b.disabled,
    ),
    limit: Number(bar.querySelector("select").value),
    empty: grid.parentElement.querySelector(".db-empty-grid")?.textContent,
  };
}

// Inspect viewport rectangles after each scroll. Overscan and blank spacer
// rows cannot stand in for a row that the user never actually sees.
async function scrollPage(count) {
  const list = document.querySelector(".db-data .db-scroll");
  const header = list.querySelector("thead th");
  const rows = new Map();
  let maxMounted = 0;
  const frame = () => new Promise(requestAnimationFrame);
  for (;;) {
    await frame();
    await frame();
    const mounted = list.querySelectorAll("tbody tr[data-index]");
    maxMounted = Math.max(maxMounted, mounted.length);
    const top = header.getBoundingClientRect().bottom;
    const bottom = list.getBoundingClientRect().top + list.clientHeight;
    for (const row of mounted) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom <= top || rect.top >= bottom) {
        continue;
      }
      const index = Number(row.dataset.index);
      if (Number(row.getAttribute("aria-rowindex")) !== index + 2) {
        throw new Error("Incorrect row index");
      }
      rows.set(
        index,
        Array.from(row.cells, (cell) => cell.textContent),
      );
    }
    const previous = list.scrollTop;
    list.scrollTop += Math.max(1, bottom - top - 28);
    if (list.scrollTop === previous) {
      break;
    }
  }
  list.scrollTop = 0;
  await frame();
  await frame();
  return {
    rows: Array.from({ length: count }, (_, i) => rows.get(i)),
    maxMounted,
  };
}

module.exports = async ({
  page,
  panel,
  click,
  waitLabel,
  change,
  tab,
  check,
  measure,
  shot,
}) => {
  const pager = (label) => click(".db-pagination button", label);
  const size = '.db-pagination select[aria-label="Rows per page"]';
  const search = '.db-search input[aria-label="Filter rows"]';
  const sort = () => click(".db-data th button", "Sort by id");
  const filter = async (value) => {
    await change(search, value);
    await click(".db-search button", "Apply filter");
  };

  async function grid({
    label,
    action,
    page = 1,
    limit = 500,
    total = 100000,
    step = 1,
    order = step < 0 ? "descending" : "ascending",
    first = step < 0 ? 100000 : 1,
  } = {}) {
    const offset = (page - 1) * limit;
    const count = Math.min(limit, total - offset);
    const summary = total
      ? `${offset + 1}–${offset + count} of ${total}`
      : "0 rows";
    const start = total ? first + offset * step : null;
    const args = JSON.stringify([summary, page, order, start, count]);
    let data;
    const paint = async () => {
      await action?.();
      data = await waitLabel(
        `events: ${summary}, ID ${order}, first ${start}`,
        `(${snapshot})(...${args})`,
      );
      return {
        total,
        page,
        rendered: data.rows.length,
        firstId: start,
        lastId: count ? start + (count - 1) * step : null,
      };
    };
    if (label) {
      await measure(label, paint);
    } else {
      await paint();
    }
    assert.equal(data.limit, limit);
    if (count > 100) {
      assert.ok(
        data.rows.length > 0 && data.rows.length <= 100,
        "Too many rows on first paint",
      );
      const sweep = async () => {
        const all = await panel("(" + scrollPage + ")(" + count + ")");
        assert.ok(all.maxMounted <= 100, "Too many rows while scrolling");
        data.rows = all.rows;
        return {
          maxMounted: all.maxMounted,
          visited: all.rows.filter(Boolean).length,
        };
      };
      if (label === "Tables maximum page size") {
        await measure("Tables scroll through 500 rows", sweep);
      } else {
        await sweep();
      }
    }
    assert.equal(data.rows.length, count);
    const end = offset + count === total;
    assert.deepEqual(data.disabled, [!offset, !offset, end, end]);
    if (!total) {
      assert.equal(data.empty, "No matching rows");
    }
    for (const [index, row] of data.rows.entries()) {
      const id = start + index * step;
      assert.deepEqual(
        row,
        [
          String(id),
          "group-" + String(id % 100).padStart(2, "0"),
          "event-" + String(id).padStart(6, "0"),
          String(id * 3),
        ],
        `events row ${offset + index + 1} (${order})`,
      );
    }
  }

  await tab("Tables");
  await grid({
    label: "Tables open 100k rows",
    limit: 50,
    order: "none",
    action: () =>
      click(
        'aside .db-branch[aria-current="true"] + .db-children a.db-object',
        "events",
      ),
  });
  const layout = await panel(`(() => {
    const grid = document.querySelector('table[aria-label="Rows of events"]');
    const row = grid.tBodies[0].rows[0];
    const hit = selector => {
      const button = row.querySelector(selector);
      const {left, right, top, width, height} = button.getBoundingClientRect();
      const center = document.elementFromPoint(left + width / 2, top + height / 2);
      return {left, right, clickable: width > 0 && height > 0 && button.contains(center)};
    };
    const textLeft = button => {
      const range = document.createRange();
      range.selectNodeContents(button.firstChild);
      return range.getBoundingClientRect().left;
    };
    return {
      copy: hit('.db-copy-row'), edit: hit('.db-edit-row'), cell: hit('.db-cell'),
      id: textLeft(row.querySelector('.db-cell')),
      header: textLeft(grid.querySelector('th button[title="Sort by id"]')),
    };
  })()`);
  const { copy, edit, cell, id, header } = layout;
  const bounds = JSON.stringify(layout);
  assert.ok(copy.clickable && edit.clickable && cell.clickable, bounds);
  assert.ok(copy.right <= edit.left && edit.right <= cell.left, bounds);
  assert.ok(id - edit.right >= 4, bounds);
  assert.ok(Math.abs(header - id) <= 1, bounds);
  assert.equal(
    await panel(
      `Math.max(...Array.from(document.querySelectorAll('${size} option'), option => Number(option.value)))`,
    ),
    500,
  );
  await page.evaluate(() => {
    window.e2eCounts = 0;
    window.stopCounting = window.sqlite.bench.onLog(({ data }) => {
      if (
        /^SELECT COUNT\(\*\) as total FROM \(SELECT .* FROM main\."events"/i.test(
          data?.sql,
        )
      ) {
        window.e2eCounts++;
      }
    });
  });
  await sort();
  await grid({ limit: 50 });
  await grid({
    label: "Tables maximum page size",
    action: () => change(size, "500"),
  });
  await grid({
    label: "Tables last page ascending",
    action: () => pager("Last page"),
    page: 200,
  });
  await shot("tables-100k-last");
  await grid({ label: "Tables reverse ID order", action: sort, step: -1 });
  await pager("Last page");
  await grid({ page: 200, step: -1 });

  assert.equal(
    await page.evaluate(() => window.e2eCounts),
    0,
    "Paging and sorting unnecessarily recounted rows",
  );
  await pager("Refresh rows");
  await waitLabel(
    "manual count invalidation",
    "document.querySelector('.db-data .db-scroll')?.getAttribute('aria-busy')==='false'",
  );
  await page.waitForFunction(() => window.e2eCounts > 0);
  await page.evaluate(() => {
    window.stopCounting();
    delete window.stopCounting;
    delete window.e2eCounts;
  });

  // Submit successive scans without waiting for intermediate results. Distinct
  // groups have identical totals, so only checking the count would miss a race.
  const group = { first: 99942, step: -100, total: 1000 };
  await grid({
    ...group,
    label: "Tables rapid filters",
    action: async () => {
      for (const value of ["group-01", "event-000", "group-73", "GROUP-42"]) {
        await filter(value);
      }
    },
  });
  await pager("Next page");
  await grid({ ...group, page: 2 });
  await filter("%_");
  await grid({ total: 0, step: -1 });
  await grid({
    label: "Tables clear filter",
    action: () => change(search, ""),
    step: -1,
  });
  await sort();
  await change(size, "50");
  await grid({ limit: 50, order: "none" });
  await click("aside a.db-object", "wide");
  const wide = '.db-scroll[aria-busy=false] table[aria-label="Rows of wide"]';
  await waitLabel(
    "wide view",
    `document.querySelector('${wide} tbody td')?.textContent==='1'`,
  );
  await measure("Tables 500 x 96", async () => {
    await change(size, "500");
    await waitLabel(
      "wide page ready",
      `document.querySelector('${wide} tbody td') && (document.querySelector('${wide}').getAttribute('aria-rowcount')==='501'||document.querySelector('${wide}').tBodies[0].rows.length===500) && document.querySelector('.db-pagination [role=status]')?.textContent==='1–500 of 100000'`,
    );
    const mounted = await panel(
      `document.querySelectorAll('${wide} .db-cell').length`,
    );
    check(
      mounted > 0 && mounted <= 9600,
      "Wide view mounted " + mounted + " cells (budget 9600)",
    );
    return { mounted };
  });
  await panel(
    "(()=>{const s=document.querySelector('.db-data .db-scroll');s.scrollTop=s.scrollHeight;s.scrollLeft=s.scrollWidth;return true})()",
  );
  await waitLabel(
    "last wide cell",
    `(()=>{const cell=document.querySelector('${wide} [aria-label="Copy col95 cell, row 500"]'); if(cell?.textContent!=='595') return false; const b=cell.closest('.db-scroll').getBoundingClientRect(), r=cell.getBoundingClientRect();return r.top<b.bottom&&r.left<b.right})()`,
  );
  await shot("tables-wide-last");
  assert.equal(
    await panel(
      "document.querySelectorAll('.db-data .db-edit-row, .db-new-row').length",
    ),
    0,
  );
  assert.ok(
    await panel(
      "document.querySelectorAll('.db-data .db-grid th button').length < 32",
    ),
  );
  await panel("document.querySelector('.db-data .db-scroll').scrollLeft=0");
  await waitLabel(
    "first column returns",
    "!!document.querySelector('.db-data [aria-label=\"Copy id cell, row 500\"]')",
  );
  await measure("Review live row changes", async () => {
    await page.evaluate(() =>
      window.sqlite.bench
        .exec(`CREATE TABLE edit_parent(id INTEGER PRIMARY KEY);
      CREATE TABLE edit_rows (
        id INTEGER PRIMARY KEY, name TEXT UNIQUE ON CONFLICT REPLACE, parent INTEGER REFERENCES edit_parent(id),
        payload BLOB, n INTEGER DEFAULT 7 CHECK(n>0), display TEXT AS (upper(name))
      );
      CREATE INDEX edit_idx ON edit_rows (name DESC) WHERE name IS NOT NULL;
      CREATE TRIGGER edit_trigger AFTER INSERT ON edit_rows BEGIN SELECT 1; END;
      CREATE TABLE edit_nokey(a TEXT); INSERT INTO edit_nokey VALUES ('one');`),
    );
    const rows = (sql) =>
      page.evaluate((sql) => window.sqlite.bench.query(sql), sql);
    const tool = (name) => click(".db-edit-bar button", name);
    const confirm = async (name) => {
      await click(".db-change-review button", name + " row");
      await waitLabel(
        name + " applied",
        "!document.querySelector('.db-change-review,.db-edit-bar') && !!document.querySelector('.db-data .db-scroll[aria-busy=false]')",
      );
    };
    await click("aside a.db-object", "edit_nokey");
    await waitLabel(
      "missing PK",
      "document.querySelector('.db-edit-hint')?.textContent.includes('No primary key')",
    );
    assert.equal(
      await panel("!!document.querySelector('.db-edit-row')"),
      false,
    );
    await click("aside a.db-object", "edit_rows");
    await waitLabel(
      "editable table ready",
      "!!document.querySelector('.db-scroll[aria-busy=false] table[aria-label=\"Rows of edit_rows\"]')",
    );
    await click(".db-data-actions button", "Schema");
    await waitLabel(
      "index, trigger, foreign key",
      "['edit_idx','edit_parent','edit_trigger'].every(t=>document.querySelector('.db-schema-info')?.textContent.includes(t))",
    );
    await shot("tables-relationships");
    await click(".db-schema button", "Close details");
    await click(".db-data-actions button", "Add row");
    await change('[aria-label="Type of name"]', "Text");
    await change('[aria-label="Value of name"]', "雪 ' %_");
    await change('[aria-label="Type of payload"]', "Blob");
    await change('[aria-label="Value of payload"]', "00ff");
    await tool("Review changes");
    assert.deepEqual(await rows("SELECT * FROM edit_rows"), []);
    assert.ok(
      await panel(
        "document.querySelector('.db-change-review pre').textContent.includes('INSERT OR ABORT')",
      ),
    );
    await shot("tables-insert");
    await confirm("Insert");
    assert.deepEqual(
      await rows("SELECT name,hex(payload) AS bytes,n FROM edit_rows"),
      [{ name: "雪 ' %_", bytes: "00FF", n: 7 }],
    );
    await click(".db-edit-row", "Edit row 1");
    await change('[aria-label="Value of name"]', "new");
    await change('[aria-label="Value of n"]', "0");
    await tool("Review changes");
    await click(".db-change-review button", "Update row");
    await waitLabel(
      "constraint failure is visible",
      "document.querySelector('.db-change-review [role=alert]')?.textContent.includes('CHECK')",
    );
    assert.deepEqual(await rows("SELECT name,n FROM edit_rows"), [
      { name: "雪 ' %_", n: 7 },
    ]);
    await click(".db-change-review button", "Back");
    await change('[aria-label="Value of n"]', "9223372036854775807");
    await tool("Review changes");
    await confirm("Update");
    assert.deepEqual(
      await rows("SELECT display, CAST(n AS TEXT) AS n FROM edit_rows"),
      [{ display: "NEW", n: "9223372036854775807" }],
    );
    await change('select[aria-label="Filter column"]', "1");
    await filter("NEW");
    await waitLabel(
      "single column includes name",
      "document.querySelector('.db-pagination [role=status]')?.textContent==='1–1 of 1'",
    );
    await change('select[aria-label="Filter column"]', "0");
    await waitLabel(
      "single column excludes id",
      "document.querySelector('.db-pagination [role=status]')?.textContent==='0 rows'",
    );
    await click(".db-data-actions button", "Clear column filter");
    await click(".db-edit-row", "Edit row 1");
    await tool("Delete row");
    await page.evaluate(() =>
      window.sqlite.bench.exec("UPDATE edit_rows SET name='app'"),
    );
    await waitLabel(
      "stale review disabled",
      "!!document.querySelector('.db-change-review [data-operation=Delete]:disabled')",
    );
    await click(".db-change-review button", "Back");
    await tool("Cancel");
    assert.deepEqual(await rows("SELECT name FROM edit_rows"), [
      { name: "app" },
    ]);
    await click(".db-edit-row", "Edit row 1");
    await tool("Delete row");
    await confirm("Delete");
    assert.deepEqual(await rows("SELECT * FROM edit_rows"), []);
    await page.evaluate(() =>
      window.sqlite.bench.exec(
        "DROP TABLE edit_rows;DROP TABLE edit_parent;DROP TABLE edit_nokey;",
      ),
    );
    return { writes: 3 };
  });
};
