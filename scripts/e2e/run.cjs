const assert = require("node:assert/strict");
const fs = require("node:fs");
const { fixtureServer, createBench } = require("./fixture.cjs");
const path = require("node:path");
const { once } = require("node:events");
const { createHash } = require("node:crypto");
const { chromium } = require("playwright");
const openPanel = require("./browser.cjs");

const ext = path.resolve(process.env.EXT || "build");
const out = path.resolve(
  "package/e2e",
  new Date().toISOString().replaceAll(":", "-"),
);
const report = {
  version: require(path.join(ext, "manifest.json")).version_name,
  assets: createHash("sha256")
    .update(fs.readdirSync(path.join(ext, "assets")).sort().join("\n"))
    .digest("hex"),
  trace: process.env.TRACE === "1",
  heapLimit: Number(process.env.HEAP_MIB || 0),
  cpuRate: Number(process.env.CPU_RATE || 1),
  library: require("./fixture.cjs").library,
  measurements: [],
  errors: [],
  console: [],
  checks: [],
};

async function seed({ page, panel, click, waitLabel }) {
  const count = await createBench(page);
  const dbLink = "!!document.querySelector('aside a[title=bench]')";
  await waitLabel("discovery", dbLink);
  await page.reload();
  await page.waitForFunction(() => window.openDB);
  const reopened = await page.evaluate(async () => {
    const db = await window.openDB("bench", { debug: true });
    return db.query("SELECT count(*) AS n, sum(amount) AS total FROM events");
  });
  assert.deepEqual(reopened, count);
  report.persisted = count[0];
  await waitLabel("discovery after reload", dbLink);
  if (!(await panel("!!document.querySelector('.db-masthead strong')"))) {
    await click("aside a", "bench");
  }
  await waitLabel(
    "bench selected",
    "document.querySelector('.db-masthead strong')?.textContent==='bench'",
  );
}

// The extension panel runs in its own renderer. Observe that frame, not the fixture.
function begin(label) {
  const tasks = [];
  const observer = new PerformanceObserver((list) =>
    tasks.push(...list.getEntries()),
  );
  observer.observe({ type: "longtask" });
  performance.mark(label);
  let start = performance.now(),
    last = start,
    gap = 0,
    id;
  function tick() {
    const now = performance.now();
    gap = Math.max(gap, now - last);
    last = now;
    id = requestAnimationFrame(tick);
  }
  tick();
  window.finishMeasurement = async () => {
    for (let i = 0; i < 2; i++) {
      await new Promise(requestAnimationFrame);
    }
    cancelAnimationFrame(id);
    tasks.push(...observer.takeRecords());
    observer.disconnect();
    performance.measure(label, label);
    delete window.finishMeasurement;
    return {
      ms: Math.round(performance.now() - start),
      maxFrameGapMs: Math.round(gap),
      longTasks: tasks.length,
      longestMs: Math.max(0, ...tasks.map((t) => t.duration)),
      elements: document.getElementsByTagName("*").length,
      heapMiB: Math.round(performance.memory.usedJSHeapSize / 1048576),
    };
  };
}

async function saveTrace(cdp) {
  const ready = once(cdp, "Tracing.tracingComplete");
  await cdp.send("Tracing.end");
  const [{ stream: handle }] = await ready;
  for (;;) {
    const { data, base64Encoded, eof } = await cdp.send("IO.read", { handle });
    fs.appendFileSync(
      path.join(out, "trace.json.gz"),
      Buffer.from(data, base64Encoded ? "base64" : "utf8"),
    );
    if (eof) {
      break;
    }
  }
  await cdp.send("IO.close", { handle });
}

async function main() {
  fs.mkdirSync(out, { recursive: true });
  console.log("Results", out);
  const server = fixtureServer();
  let ctx, ui;
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    ctx = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      acceptDownloads: true,
      viewport: null,
      args: [
        "--window-size=1320,1030",
        ...(report.heapLimit
          ? ["--js-flags=--max-old-space-size=" + report.heapLimit]
          : []),
        "--enable-precise-memory-info",
        "--disable-extensions-except=" + ext,
        "--load-extension=" + ext,
        "--auto-open-devtools-for-tabs",
      ],
    });
    report.chromium = ctx.browser().version();
    ui = await openPanel(
      ctx,
      "http://127.0.0.1:" + server.address().port,
      out,
      report,
    );
    if (report.cpuRate > 1) {
      await ui.throttle(report.cpuRate);
    }
    ui.check = (ok, message) => {
      if (!ok) {
        report.errors.push(message);
        console.error(message);
      }
    };
    ui.measure = async (label, fn) => {
      await ui.panel("(" + begin + ")(" + JSON.stringify(label) + ")");
      let custom;
      try {
        custom = await fn();
      } finally {
        const sample = {
          label,
          ...(await ui.panel("finishMeasurement()")),
          ...custom,
        };
        report.measurements.push(sample);
        console.log(JSON.stringify(sample));
      }
    };
    await seed(ui);
    if (report.trace) {
      await ui.cdp.send("Tracing.start", {
        categories: "devtools.timeline,blink.user_timing,v8",
        transferMode: "ReturnAsStream",
        streamCompression: "gzip",
      });
    }
    const suites = [
      "tables",
      "refresh",
      "query",
      "snapshot",
      "logs",
      "storage",
    ];
    if (process.argv.length > 2) {
      suites.push(
        "binary",
        "actions",
        "delete-table",
        "files",
        "export-table",
        "scale",
        "endurance",
        "deep-query",
        "reconnect",
        "database-motion", // Leaves the panel on the database chooser.
      );
    }
    for (const name of suites) {
      if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) {
        continue;
      }
      console.log("Running", name);
      await require("./" + name + ".cjs")(ui);
      report.checks.push(name);
    }
    assert(report.checks.length, "No tests selected");
    if (report.trace) {
      await saveTrace(ui.cdp);
    }
    assert.deepEqual(report.console, [], "Unexpected console errors");
  } catch (error) {
    report.errors.push(error.stack);
    if (ui) {
      console.error(
        await ui.panel("document.body.innerText.slice(0,800)").catch(String),
      );
      await ui.shot("failure").catch(console.error);
    }
  } finally {
    await ctx?.close();
    server.close();
    fs.writeFileSync(
      path.join(out, "report.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
  }
  if (report.console.length) {
    console.log(report.console);
  }
  if (report.errors.length) {
    throw new Error(report.errors.join("\n"));
  }
  console.log("PASS", report.checks);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
