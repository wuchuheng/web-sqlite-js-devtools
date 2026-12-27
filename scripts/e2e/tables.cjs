const assert = require("node:assert/strict");

// Read one committed frame. A page or sort control can change before its rows.
function snapshot(summary, page, order, first, count) {
  const grid = document.querySelector(
    '.db-scroll[aria-busy="false"] table[aria-label="Rows of events"]',
  );
  const bar = document.querySelector(".db-data .db-pagination");
  if (
    !grid
    || grid.tBodies[0].rows.length !== count
    || !bar
    || bar.querySelector('[role="status"]').textContent !== summary
    || bar.querySelector("input").value !== String(page)
    || grid.querySelector("th")?.getAttribute("aria-sort") !== order
    || (first && grid.querySelector(".db-cell")?.textContent !== String(first))
  ) {
    return false;
  }
  return {
    rows: Array.from(grid.tBodies[0].rows, (row) =>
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

module.exports = async ({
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
    const data = await waitLabel(
      `events: ${summary}, ID ${order}, first ${start}`,
      `(${snapshot})(...${args})`,
    );
    assert.equal(data.limit, limit);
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
    return {
      total,
      page,
      rendered: count,
      firstId: start,
      lastId: count ? start + (count - 1) * step : null,
    };
  }

  await tab("Tables");
  await measure("Tables open 100k rows", async () => {
    await click(
      'aside .db-branch[aria-current="true"] + .db-children a.db-object',
      "events",
    );
    return grid({ limit: 50, order: "none" });
  });
  assert.equal(
    await panel(
      `Math.max(...Array.from(document.querySelectorAll('${size} option'), option => Number(option.value)))`,
    ),
    500,
  );
  await sort();
  await grid({ limit: 50 });
  await measure("Tables maximum page size", async () => {
    await change(size, "500");
    return grid();
  });
  await measure("Tables last page ascending", async () => {
    await pager("Last page");
    return grid({ page: 200 });
  });
  await shot("tables-100k-last");
  await measure("Tables reverse ID order", async () => {
    await sort();
    return grid({ step: -1 });
  });
  await pager("Last page");
  await grid({ page: 200, step: -1 });

  // Submit successive scans without waiting for intermediate results. Distinct
  // groups have identical totals, so only checking the count would miss a race.
  const group = { first: 99942, step: -100, total: 1000 };
  await measure("Tables rapid filters", async () => {
    for (const value of ["group-01", "event-000", "group-73", "GROUP-42"]) {
      await filter(value);
    }
    return grid(group);
  });
  await pager("Next page");
  await grid({ ...group, page: 2 });
  await filter("%_");
  await grid({ total: 0, step: -1 });
  await measure("Tables clear filter", async () => {
    await change(search, "");
    return grid({ step: -1 });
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
};
