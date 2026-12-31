const assert = require("node:assert/strict");
const { attach } = require("./browser.cjs");

module.exports = async ({
  page,
  panel,
  tab,
  click,
  change,
  waitLabel,
  cdp,
}) => {
  await tab("Log");
  await waitLabel(
    "bench metadata loaded",
    `document.querySelector('aside [title=events] code')
      && document.querySelector('[data-version=sqlite]')?.textContent.includes('.')`,
  );
  const filter = ".monitor-search input";
  const rows =
    "Array.from(document.querySelectorAll('.monitor-summary code'), el => el.textContent)";
  const before = "SELECT 1 AS reconnect_before";
  const after = "SELECT 2 AS reconnect_after";
  const query = (sql) =>
    page.evaluate((sql) => window.sqlite.bench.query(sql), sql);
  await change(filter, "reconnect_");
  await query(before);
  await waitLabel("original app query", `${rows}[0] === '${before}'`);
  await click(".monitor-bar button", "Pause");
  await waitLabel("paused", "!!document.querySelector('[data-live=false]')");

  const url = await panel("chrome.runtime.getURL('service-worker-loader.js')");
  const { targetId } = (await cdp.send("Target.getTargets")).targetInfos.find(
    (target) => target.type === "service_worker" && target.url === url,
  );
  // Chromium can keep the same DevTools target across worker restarts.
  const workerStart = async () =>
    (await attach(cdp, url)).evaluate("performance.timeOrigin");
  const started = await workerStart();
  await panel(
    "window.originalMonitor = document.querySelector('.sql-monitor'); true",
  );
  const probe = await page.evaluateHandle(() => {
    const sql = [];
    const stop = window.sqlite.bench.onLog(({ data }) => {
      if (data?.sql) {
        sql.push(data.sql);
      }
    });
    const state = { sql, stop, requested: false };
    window.addEventListener(
      "web-sqlite-devtools:inspect",
      () => {
        state.requested = true;
      },
      { once: true },
    );
    return state;
  });
  try {
    await cdp.send("Target.closeTarget", { targetId });
    await page.waitForFunction((state) => state.requested, probe);
    assert((await workerStart()) > started, "Extension worker did not restart");
    await query(after);
    assert.equal(
      await panel("originalMonitor.isConnected"),
      true,
      "Log remounted",
    );
    assert.equal(
      await panel("!!document.querySelector('[data-live=false]')"),
      true,
    );
    assert.equal(
      await panel(`document.querySelector('${filter}').value`),
      "reconnect_",
    );
    assert.deepEqual(await panel(rows), [before]);
    await click(".monitor-bar button", "Resume");
    await waitLabel(
      "new app query after reconnect",
      `${rows}[0] === '${after}'`,
    );
    assert.deepEqual(await panel(rows), [after, before]);
    assert.deepEqual(await probe.evaluate((state) => state.sql), [after]);
  } finally {
    await panel("delete window.originalMonitor");
    await probe.evaluate((state) => state.stop());
    await probe.dispose();
  }

  // Drop a real commit notification between snapshots, as during a lost Port.
  await click("aside a.db-object", "events");
  const cell = `document.querySelector('.db-scroll[aria-busy=false] [aria-label="Copy label cell, row 1"]')?.textContent`;
  await waitLabel("initial row", `${cell} === 'event-000001'`);
  const missed = await page.evaluate(async () => {
    let dropped = false;
    const dispatch = window.dispatchEvent;
    window.dispatchEvent = function (event) {
      if (
        event.type === "web-sqlite-devtools:report"
        && JSON.parse(event.detail).type === "changed"
      ) {
        dropped = true;
        return true;
      }
      return dispatch.call(this, event);
    };
    try {
      await window.sqlite.bench.exec(
        "UPDATE events SET label='updated' WHERE id=1",
      );
      return dropped;
    } finally {
      window.dispatchEvent = dispatch;
    }
  });
  assert(missed, "Expected a commit notification");
  assert.equal(await panel(cell), "event-000001");
  await page.evaluate(() =>
    window.dispatchEvent(new Event("web-sqlite-devtools:inspect")),
  );
  await waitLabel(
    "missed change recovered from snapshot",
    `${cell} === 'updated'`,
  );
};
