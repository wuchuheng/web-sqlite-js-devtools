// node scripts/e2e/embedded.cjs [host debug build] [optional standalone DevTools build]
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");
const { attach, panelTools, until } = require("./browser.cjs");

// SECOND_DB=1 runs on a disposable copy with the host's openDB available for a second connection.
const secondDB = process.env.SECOND_DB === "1";
const evidence = process.env.EVIDENCE && path.resolve(process.env.EVIDENCE);

async function verify(ctx, out, libraryVersion) {
  const page = ctx.pages()[0];
  const cdp = await ctx.newCDPSession(page);
  const target = await until("host offscreen document", async () =>
    (await cdp.send("Target.getTargets")).targetInfos.find((t) =>
      t.url.endsWith("/src/offscreen/index.html"),
    ),
  );
  const id = new URL(target.url).host;
  const off = (await attach(cdp, target.url)).evaluate;
  const info = await until("host db", () =>
    off("window.sqlite?.db?.devTool.getInfo()"),
  );
  const query = (sql) =>
    off("window.sqlite.db.query(" + JSON.stringify(sql) + ")");
  const [{ file }] = await query(
    "SELECT file FROM pragma_database_list WHERE name='main'",
  );
  assert.equal(
    info.libraryVersion,
    libraryVersion,
    "Rebuild the template with its installed web-sqlite-js version",
  );
  assert.equal(info.version, "0.0.1");
  assert.equal(
    file.replace(/^\//, ""),
    "db/versions/" + info.version + ".sqlite3",
  );
  console.log("Offscreen", target.url, info.libraryVersion, file);

  await page.goto("chrome://extensions/?id=" + id);
  await page
    .locator("extensions-detail-view a")
    .filter({ hasText: /src\/offscreen\/index\.html/i })
    .click({ timeout: 10000 });
  const dev = await attach(cdp, "devtools_app.html");
  // Only the host should register SQLite, even alongside the standalone extension.
  const key = JSON.stringify("chrome-extension://" + id + "SQLite");
  await until("host SQLite panel registration", () =>
    dev.evaluate("!!globalThis.UI?.panels?.[" + key + "]"),
  );
  const select = (name) =>
    dev.evaluate(`import("./ui/legacy/legacy.js").then(
    ui => ui.InspectorView.InspectorView.instance().tabbedPane.selectTab(${name})
  )`);
  assert(await select(key));
  const frame = await attach(cdp, id + "/web-sqlite-devtools/panel.html");
  const { panel, click, waitLabel, tab, editor, shot, download } =
    await panelTools({
      ctx,
      page,
      cdp,
      dev,
      frame,
      out: evidence || out,
      report: {},
    });
  const capture = async (name) => {
    if (evidence) {
      fs.mkdirSync(evidence, { recursive: true });
      await shot(name);
    }
  };
  try {
    await waitLabel(
      "the only database opens automatically",
      `document.querySelector('.db-masthead code[data-version=library]')?.textContent===${JSON.stringify(libraryVersion)}`,
    );
    await tab("Log");
    const sql =
      "Array.from(document.querySelectorAll('.monitor-summary code'), el => el.textContent)";
    await waitLabel(
      "initial table counts",
      `${sql}.some(s => s.startsWith('SELECT count(*) AS n FROM main.'))`,
    );
    const initial = await panel(sql);
    assert.equal(
      initial.filter((s) => s.includes("FROM main.sqlite_schema")).length,
      1,
    );
    assert.equal(
      initial.filter((s) => s.includes("sqlite_version()")).length,
      1,
    );
    await click("aside a.db-object", "logs");
    await waitLabel(
      "logs table",
      `!!document.querySelector('.db-scroll[aria-busy=false] table[aria-label="Rows of logs"]')`,
    );
    const token = "panel-" + Date.now();
    const insert =
      "INSERT INTO logs(level,message) VALUES ('info','" + token + "')";
    const read = "SELECT message FROM logs WHERE message='" + token + "'";
    const run = async (sql) => {
      await editor(sql);
      await click(".sql-run", "Run SQL");
    };
    await tab("Query");
    await run(insert);
    const rows = await until("offscreen sees INSERT", async () => {
      const result = await query(read);
      return result.length && result;
    });
    assert.deepEqual(rows, [{ message: token }]);
    await run(read);
    await waitLabel(
      "SELECT in panel",
      `document.querySelector('.sql-grid tbody td')?.textContent==='${token}'`,
    );
    await capture("query");
    await tab("Log");
    await waitLabel(
      "live INSERT log",
      `Array.from(document.querySelectorAll('.monitor-summary code')).some(n=>n.textContent.includes("${insert}"))`,
    );
    await capture("log");
    await tab("Migrations");
    await waitLabel(
      "current migration",
      `document.querySelector('.migration-timeline button[aria-current=true] code')?.textContent==='${info.version}'`,
    );
    await capture("migrations");
    await tab("OPFS");
    await waitLabel(
      "current OPFS file",
      `document.querySelector('.opfs-file[data-role=Current] .opfs-name')?.title===${JSON.stringify(file.replace(/^\//, ""))}`,
    );
    await waitLabel(
      "metadata.sqlite3",
      "document.querySelector('.opfs-file[data-role=System] .opfs-name')?.textContent==='metadata.sqlite3'",
    );
    await capture("opfs");
    await click(".opfs-file button", "Preview " + info.version + ".sqlite3");
    await waitLabel(
      "packaged SQLite snapshot",
      `document.querySelector('.snapshot-grid')?.textContent.includes('${token}')`,
    );
    await capture("snapshot");
    await click(".snapshot-dialog button", "Close preview");
    assert(await select('"elements"'));
    assert(await select(key));
    await panel(
      "new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))",
    );
    await tab("Tables");
    await waitLabel(
      "stored row after switching native tabs",
      `document.querySelector('.db-scroll tbody')?.textContent.includes('${token}')`,
    );
    const external = "offscreen-" + Date.now();
    await off(
      `window.sqlite.db.exec("INSERT INTO logs(level,message) VALUES ('info','${external}')")`,
    );
    await waitLabel(
      "live update from offscreen",
      `document.querySelector('.db-scroll tbody')?.textContent.includes('${external}')`,
    );
    await capture("tables");
    assert.deepEqual(
      await dev.evaluate(
        'Object.keys(globalThis.UI.panels).filter(k => k.endsWith("SQLite"))',
      ),
      [JSON.parse(key)],
    );
    const fileName = "db-" + info.version + ".sqlite3";
    const exported = await download(fileName, async () => {
      await click(".db-masthead button", "Export");
      await click(".database-export button", "SQLite3");
    });
    const copy = new DatabaseSync(exported, { readOnly: true });
    try {
      const rows = copy.prepare("SELECT message FROM logs ORDER BY id").all();
      assert.deepEqual(
        rows.map((row) => row.message),
        [token, external],
      );
      assert.equal(
        copy.prepare("PRAGMA integrity_check").get().integrity_check,
        "ok",
      );
      console.log("PASS exported", fileName, "with both committed rows");
    } finally {
      copy.close();
    }
    if (
      info.libraryVersion
      && (await off("typeof window.sqlite.db.export==='function'"))
    ) {
      await click(".db-masthead button", "Export");
      const sql = await download("db-" + info.version + ".sql", () =>
        click(".database-export button", "SQL"),
      );
      const restored = new DatabaseSync(":memory:");
      try {
        restored.exec(fs.readFileSync(sql, "utf8"));
        assert.deepEqual(
          restored
            .prepare("SELECT message FROM logs ORDER BY id")
            .all()
            .map((row) => row.message),
          [token, external],
        );
      } finally {
        restored.close();
      }
      console.log("PASS restored database SQL");
    }
    if (secondDB) {
      const sibling = "document.querySelector('.db-branch a[title=second]')";
      await off(
        `import(chrome.runtime.getURL("e2e-open.js")).then(async ({openDB}) => { await openDB("second"); })`,
      );
      await waitLabel("second database opened", "!!" + sibling);
      await capture("second");
      await off("window.sqlite.second.close()");
      await waitLabel("second database closed", "!" + sibling);
      assert.equal(
        await panel("document.querySelector('.db-masthead strong')?.title"),
        "db",
      );
      console.log("PASS secondary database open/close on temporary host copy");
    }
    console.log(
      "PASS native SQLite panel, db.logs, INSERT, SELECT, Log, Migrations, OPFS snapshot, live updates",
    );
  } catch (error) {
    await capture("failure");
    console.error(await panel("document.body.innerText.slice(0, 900)"));
    throw error;
  }
}

async function main() {
  const host = path.resolve(
    process.argv[2]
      || path.resolve(
        __dirname,
        "../../../../nodeProjects/lazy-chrome-extension-template/dist",
      ),
  );
  assert(
    JSON.parse(fs.readFileSync(path.join(host, "manifest.json"), "utf8"))
      .devtools_page,
    "Expected a debug host with devtools_page",
  );
  const libraryDir = path.resolve(host, "../node_modules/web-sqlite-js");
  const libraryVersion = require(path.join(libraryDir, "package.json")).version;
  assert(
    libraryVersion,
    "Expected the template's installed web-sqlite-js version",
  );
  const extra = process.argv[3] || process.env.EXTRA_EXTENSION;
  const bin =
    process.env.CHROMIUM
    || (fs.existsSync("/snap/bin/chromium")
      ? "/snap/bin/chromium"
      : "playwright");
  const base = bin.startsWith("/snap/")
    ? path.join(os.homedir(), "snap/chromium/common")
    : os.tmpdir();
  const profile = fs.mkdtempSync(path.join(base, "ws-embedded-"));
  let child, browser, exited;
  try {
    let fixture = host;
    if (secondDB) {
      fixture = path.join(profile, "host");
      fs.cpSync(host, fixture, { recursive: true });
      fs.copyFileSync(
        require.resolve(libraryDir),
        path.join(fixture, "e2e-open.js"),
      );
    }
    const extensions = extra ? fixture + "," + path.resolve(extra) : fixture;
    fs.mkdirSync(path.join(profile, "Default"));
    fs.writeFileSync(
      path.join(profile, "Default", "Preferences"),
      JSON.stringify({ extensions: { ui: { developer_mode: true } } }),
    );
    child = spawn(
      bin === "playwright" ? chromium.executablePath() : bin,
      [
        "--headless=new",
        "--remote-debugging-port=0",
        "--user-data-dir=" + profile,
        "--no-first-run",
        "--no-default-browser-check",
        "--window-size=1420,960",
        "--lang=en-US",
        "--disable-extensions-except=" + extensions,
        "--load-extension=" + extensions,
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    exited = new Promise((resolve) => child.once("close", resolve));
    let failure;
    child.on("error", (error) => {
      failure = error;
    });
    const active = path.join(profile, "DevToolsActivePort");
    const ws = await until("isolated Chromium debugger", () => {
      if (failure) {
        throw failure;
      }
      assert.equal(child.exitCode, null, "Chromium exited before startup");
      if (!fs.existsSync(active)) {
        return false;
      }
      const [port, endpoint] = fs
        .readFileSync(active, "utf8")
        .trim()
        .split("\n");
      return endpoint && "ws://127.0.0.1:" + port + endpoint;
    });
    browser = await chromium.connectOverCDP(ws);
    console.log("Chromium", browser.version());
    await verify(browser.contexts()[0], profile, libraryVersion);
  } finally {
    if (browser?.isConnected()) {
      await browser
        .newBrowserCDPSession()
        .then((cdp) => cdp.send("Browser.close"))
        .catch(() => child.kill());
      await browser.close();
    } else if (child?.exitCode === null) {
      child.kill();
    }
    await exited;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
