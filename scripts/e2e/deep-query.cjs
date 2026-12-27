const assert = require("node:assert/strict");

// Time a jump in the panel until the actual SQLite value is visible, not
// merely a placeholder or an overscan row with the right data-index.
async function jump(id, total) {
  const grid = document.querySelector(".sql-grid");
  const header = grid.querySelector("thead");
  const height = grid.clientHeight - header.offsetHeight;
  const range = grid.scrollHeight - grid.clientHeight;
  const started = performance.now();
  grid.scrollTop = Math.round(range * ((id - 1) / (total - 1)));
  do {
    await new Promise(requestAnimationFrame);
    const rows = grid.querySelectorAll("tr[data-index]");
    const row = grid.querySelector('tr[data-index="' + (id - 1) + '"]');
    if (!row || row.querySelector("td").textContent !== String(id)) {
      continue;
    }
    const rect = row.getBoundingClientRect();
    const top =
      grid.getBoundingClientRect().top + grid.clientTop + header.offsetHeight;
    if (rect.top < top - 1 || rect.bottom > top + height + 1) {
      continue;
    }
    return {
      id: Number(row.querySelector("th").textContent),
      rendered: rows.length,
      track: grid.scrollHeight - header.offsetHeight,
      ms: Math.round(performance.now() - started),
    };
  } while (performance.now() - started < 3000);
  throw new Error(
    "Row "
      + id
      + " missing or clipped. Scroll offset "
      + grid.scrollTop
      + ", height "
      + grid.scrollHeight
      + ", rendered "
      + grid.querySelector("tbody").innerText,
  );
}

module.exports = async ({
  panel,
  click,
  tab,
  editor,
  waitLabel,
  measure,
  shot,
}) => {
  await tab("Query");
  const loaded =
    "Number(document.querySelector('.sql-results[data-mode=cursor] [role=status]')?.textContent.split(' ')[0])";
  const heap = () =>
    panel("Math.round(performance.memory.usedJSHeapSize / 1048576)");
  for (const total of [1_000_000, 10_000_000]) {
    const label = total / 1_000_000 + "M IDs";
    await editor(
      "WITH RECURSIVE seq(id) AS (VALUES(1) UNION ALL SELECT id+1 FROM seq WHERE id<"
        + total
        + ") SELECT id FROM seq",
    );
    await measure("Stream " + label, async () => {
      const initialHeapMiB = await heap();
      const start = Date.now();
      await click(".sql-console > .sql-tools button", "Stream rows");
      await waitLabel(
        "first streamed ID",
        "document.querySelector('.sql-results[aria-busy=true] .sql-grid tbody td')?.textContent==='1'",
      );
      const firstBatchMs = Date.now() - start;
      let sampledPeakMiB = initialHeapMiB;
      for (let n = 250_000; n <= total; n += 250_000) {
        await waitLabel("read " + n + " IDs", loaded + ">=" + n);
        sampledPeakMiB = Math.max(sampledPeakMiB, await heap());
      }
      await waitLabel(
        "completed snapshot",
        "!!document.querySelector('.sql-results[data-mode=cursor][aria-busy=false]')",
      );
      assert.equal(await panel(loaded), total);
      assert(
        sampledPeakMiB - initialHeapMiB < 128,
        "Panel heap grew by " + (sampledPeakMiB - initialHeapMiB) + " MiB",
      );
      return { firstBatchMs, total, initialHeapMiB, sampledPeakMiB };
    });
    await measure("Scroll " + label, async () => {
      const times = [];
      let maxRows = 0;
      const ids = [1, total / 2, total];
      for (let n = 1; n <= 24; n++) {
        ids.push(Math.ceil((((n * 17) % 29) * total) / 29));
      }
      ids.push(total, 1);
      for (const id of ids) {
        const sample = await panel("(" + jump + ")(" + id + "," + total + ")");
        assert.equal(sample.id, id);
        assert.equal(sample.track, 16_000_000);
        maxRows = Math.max(maxRows, sample.rendered);
        assert(maxRows < 60, "Mounted " + maxRows + " rows");
        times.push(sample.ms);
        if (times.length === 3) {
          await shot("query-last-" + total);
        }
      }
      times.sort((a, b) => a - b);
      const percentile = (p) => times[Math.ceil(times.length * p) - 1];
      return {
        samples: times.length,
        maxRows,
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
        maxMs: times.at(-1),
      };
    });
  }
};
