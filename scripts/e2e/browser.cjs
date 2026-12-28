const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { setTimeout: wait } = require("node:timers/promises");
const deadline = 15000;
async function until(label, probe) {
  const end = Date.now() + deadline;
  while (Date.now() < end) {
    const value = await probe();
    if (value) {
      return value;
    }
    await wait(16);
  }
  throw new Error("Timed out waiting for " + label);
}

async function attach(cdp, pattern, report) {
  const info = await until(pattern, async () =>
    (await cdp.send("Target.getTargets")).targetInfos.find((t) =>
      t.url.includes(pattern),
    ),
  );
  const { sessionId } = await cdp.send("Target.attachToTarget", {
    targetId: info.targetId,
    flatten: false,
  });
  let id = 0;
  if (report) {
    cdp.on("Target.receivedMessageFromTarget", (message) => {
      if (message.sessionId !== sessionId) {
        return;
      }
      const { method, params } = JSON.parse(message.message);
      if (method === "Runtime.exceptionThrown") {
        report.errors.push(
          params.exceptionDetails.exception?.description
            ?? params.exceptionDetails.text,
        );
      }
      if (method === "Network.loadingFailed" && !params.canceled) {
        report.errors.push(params.errorText);
      }
      if (method === "Runtime.consoleAPICalled" && params.type === "error") {
        report.console.push(
          params.args
            .map((a) => a.value ?? a.description)
            .join(" ")
            .slice(0, 300),
        );
      }
    });
  }
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      const call = ++id;
      const timer = setTimeout(
        () => done(new Error("Timeout " + method)),
        deadline,
      );
      function done(error, value) {
        clearTimeout(timer);
        cdp.off("Target.receivedMessageFromTarget", onMessage);
        if (error) {
          reject(error);
        } else {
          resolve(value);
        }
      }
      function onMessage(message) {
        if (message.sessionId !== sessionId) {
          return;
        }
        const result = JSON.parse(message.message);
        if (result.id !== call) {
          return;
        }
        if (result.error || result.result.exceptionDetails) {
          done(new Error(JSON.stringify(result)));
          return;
        }
        done(null, result.result);
      }
      cdp.on("Target.receivedMessageFromTarget", onMessage);
      cdp
        .send("Target.sendMessageToTarget", {
          sessionId,
          message: JSON.stringify({ id: call, method, params }),
        })
        .catch(done);
    });
  const evaluate = async (expression) =>
    (
      await send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      })
    ).result.value;
  return { send, evaluate };
}

async function openPanel(ctx, url, out, report) {
  const worker =
    ctx.serviceWorkers()[0]
    ?? (await ctx.waitForEvent("serviceworker", { timeout: deadline }));
  const page = ctx.pages()[0];
  page.setDefaultTimeout(deadline);
  page.on("pageerror", (error) => report.errors.push(error.message));
  page.on("requestfailed", (r) =>
    report.errors.push(r.url() + " " + r.failure().errorText),
  );
  page.on("console", (m) => {
    if (m.type() === "error") {
      report.console.push(m.text().slice(0, 300));
    }
  });
  assert((await page.goto(url)).ok());
  assert(await page.evaluate(() => crossOriginIsolated));
  const cdp = await ctx.newCDPSession(page);
  const dev = await attach(cdp, "devtools_app.html");
  await until("SQLite registration", () =>
    dev.evaluate(
      'Object.keys(globalThis.UI?.panels || {}).some(k=>k.endsWith("SQLite"))',
    ),
  );
  await dev.evaluate(
    `import("./ui/legacy/legacy.js").then(ui=>ui.DockController.DockController.instance().setDockSide("bottom"))`,
  );
  await wait(450);
  await until("the SQLite tab in native DevTools", () =>
    dev.evaluate(`
      import("./ui/legacy/legacy.js").then(ui=>{
        const key=Object.keys(globalThis.UI?.panels || {}).find(k => k.endsWith("SQLite"));
        return key && ui.InspectorView.InspectorView.instance().tabbedPane.selectTab(key);
      })`),
  );
  const frame = await attach(
    cdp,
    new URL(worker.url()).host + "/panel.html",
    report,
  );
  const panel = frame.evaluate;
  const viewHeight = await dev.evaluate("innerHeight");
  const available = await panel("innerHeight");
  if (available < 590 && viewHeight > 740) {
    const top = viewHeight - available - 28;
    const drag = (type, y, buttons) =>
      dev.send("Input.dispatchMouseEvent", {
        type,
        x: 300,
        y,
        button: buttons || type === "mouseReleased" ? "left" : "none",
        buttons,
        clickCount: 1,
      });
    await drag("mouseMoved", top, 0);
    await drag("mousePressed", top, 1);
    for (let offset = 10; offset <= 450; offset += 10) {
      await drag("mouseMoved", top - offset, 1);
    }
    await drag("mouseReleased", top - 450, 0);
    await wait(420);
    console.log("Devtools height", available, "=>", await panel("innerHeight"));
  }
  const tab = await worker.evaluate(
    async (url) => (await chrome.tabs.query({})).find((t) => t.url === url)?.id,
    page.url(),
  );
  const inspected = await panel("chrome.devtools.inspectedWindow.tabId");
  assert.equal(inspected, tab);
  console.log(
    "Native SQLite DevTools inspecting tab",
    inspected,
    "extension",
    new URL(worker.url()).host,
  );
  return panelTools({ ctx, page, cdp, dev, frame, out, report });
}

async function panelTools({ ctx, page, cdp, dev, frame, out, report }) {
  // The DevTools target handles input for its extension iframe.
  const panel = frame.evaluate;
  const top =
    (await dev.evaluate("innerHeight")) - (await panel("innerHeight"));
  function hit(selector, label) {
    const el = Array.from(document.querySelectorAll(selector)).find(
      (node) =>
        node.getClientRects().length
        && (!label
          || [
            node.textContent.trim(),
            node.title,
            node.getAttribute("aria-label"),
          ].includes(label)),
    );
    if (
      !el
      || el.disabled
      || el
        .closest("dialog")
        ?.getAnimations()
        .some((a) => a.playState === "running")
    ) {
      return false;
    }
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const rect = el.getBoundingClientRect();
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    return el.contains(document.elementFromPoint(x, y)) && { x, y };
  }
  async function click(selector, label) {
    const point = await until(label || selector, () =>
      panel("(" + hit + ")(..." + JSON.stringify([selector, label]) + ")"),
    );
    const params = {
      x: point.x,
      y: point.y + top,
      button: "left",
      clickCount: 1,
    };
    await dev.send("Input.dispatchMouseEvent", {
      ...params,
      type: "mousePressed",
      buttons: 1,
    });
    await dev.send("Input.dispatchMouseEvent", {
      ...params,
      type: "mouseReleased",
      buttons: 0,
    });
  }
  const waitLabel = (label, condition) => until(label, () => panel(condition));
  const capture = async (label) => {
    await wait(75);
    const bounds = await dev.evaluate(
      "({width:innerWidth,height:innerHeight})",
    );
    const panelHeight = await panel("innerHeight");
    const height = Math.min(bounds.height, panelHeight + 28);
    const { data } = await dev.send("Page.captureScreenshot", {
      format: "png",
      clip: {
        x: 0,
        y: bounds.height - height,
        width: bounds.width,
        height,
        scale: 1,
      },
    });
    const filename = path.join(out, label + ".png");
    const bytes = Buffer.from(data, "base64");
    assert(bytes.length > 1024, "Expected a non-empty screenshot");
    fs.writeFileSync(filename, bytes);
    console.log("Screenshot", filename);
  };
  const change = async (selector, value, index = 0) =>
    until("input " + selector, () =>
      panel(
        "("
          + String((selector, value, index) => {
            const node = document.querySelectorAll(selector)[index];
            if (!node || node.disabled) {
              return false;
            }
            const isSelect = node.tagName === "SELECT";
            Object.getOwnPropertyDescriptor(
              Object.getPrototypeOf(node),
              "value",
            ).set.call(node, value);
            node.dispatchEvent(
              new Event(isSelect ? "change" : "input", { bubbles: true }),
            );
            return node.value === value;
          })
          + ")("
          + [selector, value, index].map((x) => JSON.stringify(x)).join(",")
          + ")",
      ),
    );
  await frame.send("Runtime.enable");
  await frame.send("Network.enable");
  report.viewport = await panel("({width: innerWidth,height: innerHeight})");
  // Results download from the DevTools frame. SQLite exports originate in the inspected page.
  const browser = await ctx.browser().newBrowserCDPSession();
  await browser.send("Browser.setDownloadBehavior", {
    behavior: "allowAndName",
    downloadPath: out,
    eventsEnabled: true,
  });
  const download = async (name, action) => {
    let pending, finished;
    const start = (d) => {
      pending = d;
    };
    const end = (d) => {
      if (d.guid === pending?.guid && d.state !== "inProgress") {
        finished = d;
      }
    };
    browser.on("Browser.downloadWillBegin", start);
    browser.on("Browser.downloadProgress", end);
    try {
      await action();
      await until("download " + name, () => finished);
      assert.equal(pending.suggestedFilename, name);
      assert.equal(finished.state, "completed");
      const file = path.join(out, pending.guid);
      fs.renameSync(file, path.join(out, name));
      return path.join(out, name);
    } finally {
      browser.off("Browser.downloadWillBegin", start);
      browser.off("Browser.downloadProgress", end);
    }
  };
  async function editor(sql) {
    await click(".sql-console button", "Clear editor");
    await panel("document.querySelector('main .cm-content').focus()");
    await dev.send("Input.insertText", { text: sql });
    await waitLabel(
      "SQL input",
      "document.querySelector('main .cm-content').textContent==="
        + JSON.stringify(sql),
    );
  }
  return {
    page,
    panel,
    click,
    waitLabel,
    change,
    tab: (name) => click("main nav a", name),
    editor,
    shot: capture,
    download,
    cdp: browser,
    throttle: async (rate) => {
      for (const target of [cdp, frame]) {
        await target.send("Emulation.setCPUThrottlingRate", { rate });
      }
    },
  };
}
module.exports = openPanel;
module.exports.attach = attach;
module.exports.until = until;
module.exports.panelTools = panelTools;
