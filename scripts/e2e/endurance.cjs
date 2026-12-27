const assert = require("node:assert/strict");
const { setTimeout: wait } = require("node:timers/promises");

function distribution(times) {
  times.sort((a, b) => a - b);
  const p = (n) =>
    Math.round(times[Math.ceil((n / 100) * times.length) - 1] * 10) / 10;
  return {
    samples: times.length,
    p50: p(50),
    p95: p(95),
    p99: p(99),
    max: p(100),
  };
}

module.exports = async ({ page, waitLabel, panel, measure, click, tab }) => {
  const selected =
    "document.querySelector('.db-masthead strong')?.title==='bench'";
  const workers = () => page.workers().length;
  const baseline = workers();
  const reload = async () => {
    await page.reload();
    await page.waitForFunction(() => window.openDB);
    const total = await page.evaluate(async () => {
      const db = await window.openDB("bench", { debug: true });
      return (await db.query("SELECT sum(amount) AS n FROM events"))[0].n;
    });
    assert.equal(total, 15000150000);
    await waitLabel(
      "single reopened bench",
      "document.querySelectorAll('aside a[title=bench]').length===1",
    );
    if (!(await panel(selected))) {
      await click("aside a", "bench");
    }
    await waitLabel("bench selected", selected);
  };
  if (process.env.SOAK_ONLY !== "1") {
    await measure("100 reloads", async () => {
      const timings = [];
      for (let i = 0; i < 100; i++) {
        const start = performance.now();
        await reload();
        timings.push(performance.now() - start);
        if ((i + 1) % 20 === 0) {
          console.log("reloads", i + 1, "workers", workers());
        }
      }
      assert(workers() <= baseline + 2, "Worker leak after reload");
      return { ...distribution(timings), baseline, workers: workers() };
    });
    await tab("Log");
    await measure("100000 log queries", async () => {
      const times = [];
      for (let j = 0; j < 100; j++) {
        const start = performance.now();
        await page.evaluate(async (start) => {
          for (let i = 1; i <= 1000; i++) {
            const [row] = await window.sqlite.bench.query(
              "SELECT " + (start + i) + " AS endurance_id",
            );
            if (row.endurance_id !== start + i) {
              throw new Error("Wrong query response");
            }
          }
        }, 1000 * j);
        times.push(performance.now() - start);
        if ((j + 1) % 20 === 0) {
          console.log("queries", 1000 * (j + 1));
        }
      }
      await waitLabel(
        "latest event after burst",
        "document.querySelector('.monitor-summary code')?.textContent==='SELECT 100000 AS endurance_id'",
      );
      await waitLabel(
        "bounded events",
        "document.querySelector('.monitor-bar span')?.textContent==='500 of 500 events'",
      );
      const mounted = await panel(
        "document.querySelectorAll('.monitor-summary').length",
      );
      assert(mounted > 0 && mounted <= 100);
      return { msPer1000: distribution(times), mounted };
    });
    await measure("1000 isolated open and close cycles", async () => {
      const times = [];
      for (let i = 0; i < 100; i++) {
        const batch = await page.evaluate(async () => {
          const times = [];
          for (let i = 0; i < 10; i++) {
            const start = performance.now();
            const db = await window.openDB("cycle");
            await db.exec(
              "CREATE TABLE IF NOT EXISTS ticks(i);INSERT INTO ticks VALUES(1)",
            );
            await db.close();
            if (window.sqlite.cycle) {
              throw new Error("Connection left registered");
            }
            times.push(performance.now() - start);
          }
          return times;
        });
        times.push(...batch);
        if ((i + 1) % 10 === 0) {
          console.log("cycles", times.length, "workers", workers());
        }
      }
      const count = await page.evaluate(async () => {
        const db = await window.openDB("cycle");
        const [row] = await db.query("SELECT count(*) n FROM ticks");
        await db.close();
        return row.n;
      });
      assert.equal(count, 1000);
      await waitLabel(
        "no stale cycle",
        "!document.querySelector('aside a[title=cycle]')",
      );
      assert(workers() <= baseline + 2, "Worker leak after close");
      return { ...distribution(times), workers: workers() };
    });
  } else {
    await tab("Log");
    assert(
      Number(process.env.SOAK_MINUTES) > 0,
      "Specify SOAK_MINUTES for a standalone soak",
    );
  }
  const duration = Number(process.env.SOAK_MINUTES || 0) * 60000;
  if (duration > 0) {
    const end = Date.now() + duration;
    console.log("Soak until", new Date(end).toISOString());
    let i = 0;
    while (Date.now() < end) {
      await measure("soak " + ++i, async () => {
        await page.evaluate(async (i) => {
          const db = window.sqlite.bench;
          await db.transaction(async (tx) => {
            await tx.exec("UPDATE events SET amount=amount+1 WHERE id=1");
            await tx.exec("UPDATE events SET amount=amount-1 WHERE id=1");
          });
          const [r] = await db.query(
            "SELECT sum(amount) AS soak_sum FROM events /* check-" + i + " */",
          );
          if (r.soak_sum !== 15000150000) {
            throw new Error("Changed data");
          }
        }, i);
        await waitLabel(
          "updated log",
          "Array.from(document.querySelectorAll('.monitor-summary code')).some(el=>el.textContent.includes('/* check-"
            + i
            + " */'))",
        );
        assert(workers() <= baseline + 2);
        return { workers: workers() };
      });
      await wait(Math.min(Math.max(end - Date.now(), 0), 30000));
    }
    await reload();
  }
};
