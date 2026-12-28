import assert from "node:assert/strict";
import {
  copyFileSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { runInNewContext } from "node:vm";
import { pathToFileURL } from "node:url";

// Exercise the packaged plugin without depending on a previous panel build.
const root = mkdtempSync(join(tmpdir(), "web-sqlite-devtools-"));
after(() => rmSync(root, { recursive: true, force: true }));
const entry = join(root, "vite.mjs");
copyFileSync(new URL("./vite.js", import.meta.url), entry);
let webSqliteDevTools, plugin;
const files = [
  "panel.html",
  "offscreen.js",
  "devtools.js",
  "assets/img/icon.png",
];
mkdirSync(join(root, "dist/assets/img"), { recursive: true });
for (const file of files) {
  writeFileSync(join(root, "dist", file), file);
}

const offscreen = "src/offscreen/index.html";
const host =
  '<script type="module" crossorigin src="/assets/offscreen-123.js"></script>';
const manifest = {
  manifest_version: 3,
  permissions: ["offscreen"],
  content_scripts: [{ matches: ["https://*/*"], js: ["content.js"] }],
};
before(async () => {
  ({ webSqliteDevTools } = await import(pathToFileURL(entry).href));
  plugin = webSqliteDevTools({ offscreen });
});
const asset = (source) => ({ type: "asset", source });
const bundle = (extra = {}) => ({
  "manifest.json": asset(JSON.stringify({ ...manifest, ...extra })),
  [offscreen]: asset(new TextEncoder().encode("<body>" + host + "</body>")),
});
const apply = (output, tool = plugin) =>
  tool.generateBundle.handler.call(
    {
      emitFile: (file) => {
        output[file.fileName] = file;
      },
    },
    { dir: root },
    output,
  );

test("only development builds activate the post-CRXJS hook", () => {
  assert.equal(plugin.generateBundle.order, "post");
  for (const [command, mode, expected] of [
    ["build", "development", true],
    ["serve", "development", false],
    ["build", "production", false],
    ["build", "staging", false],
  ]) {
    assert.equal(plugin.apply({}, { command, mode }), expected);
  }
});

test("adds a private DevTools page and preserves the app entry and manifest", () => {
  const output = bundle();
  apply(output);
  assert.deepEqual(JSON.parse(output["manifest.json"].source), {
    ...manifest,
    devtools_page: "web-sqlite-devtools/devtools.html",
  });
  const page = output["web-sqlite-devtools/devtools.html"].source;
  assert(
    page.includes(
      'src="/web-sqlite-devtools/devtools.js" data-offscreen="'
        + offscreen
        + '"',
    ),
  );
  assert(output[offscreen].source.includes(host));
  assert(
    output[offscreen].source.includes(
      '<script type="module" src="/web-sqlite-devtools/offscreen.js"></script>',
    ),
  );
  for (const file of files) {
    assert.equal(output["web-sqlite-devtools/" + file].source.toString(), file);
  }
});

test("reuses an existing devtools_page without replacing its script", () => {
  const page = "src/devtools/host.html";
  const output = bundle({ devtools_page: "./" + page + "?debug#host" });
  const previous = output["manifest.json"].source;
  output[page] = asset('<script src="./host.js"></script>');
  apply(output);
  assert.equal(output["manifest.json"].source, previous);
  assert(output[page].source.includes('<script src="./host.js"></script>'));
  assert(
    output[page].source.includes('src="/web-sqlite-devtools/devtools.js"'),
  );
  assert.equal(output["web-sqlite-devtools/devtools.html"], undefined);
});

test("rejects conflicting host files, missing outputs and unsafe paths", () => {
  assert.throws(() => apply(bundle({ devtools_page: offscreen })), /distinct/);
  const output = bundle();
  output["web-sqlite-devtools/panel.html"] = asset("host");
  assert.throws(() => apply(output), /already in use/);
  assert.equal(output["web-sqlite-devtools/panel.html"].source, "host");
  assert.throws(
    () => apply(bundle({ devtools_page: "missing.html" })),
    /missing.html/,
  );
  for (const path of [
    "../other.html",
    "/outside.html",
    'a"b.html',
    "src/script.js",
  ]) {
    assert.throws(
      () => apply(bundle(), webSqliteDevTools({ offscreen: path })),
      /relative offscreen/,
    );
  }
  assert.throws(
    () => apply(bundle(), webSqliteDevTools({ offscreen: "unknown.html" })),
    /unknown.html/,
  );
});

test("does not overwrite public assets copied by Vite", () => {
  const folder = join(root, "web-sqlite-devtools");
  mkdirSync(folder);
  try {
    assert.throws(() => apply(bundle()), /already in use/);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("the registration script only opens SQLite for this host's offscreen inspector", () => {
  const script = readFileSync(
    new URL("../src/sdk/devtools.js", import.meta.url),
    "utf8",
  );
  const getURL = (file) => "chrome-extension://host/" + file;
  const created = [];
  function inspect(tabId, url, error) {
    const inspectedWindow = {
      tabId,
      eval(expression, reply) {
        assert.ok(!(tabId > 0), "never evaluate code on a regular tab");
        assert.equal(expression, "location.href");
        reply(url, error);
      },
    };
    const panels = { create: (...args) => created.push(args) };
    runInNewContext(script, {
      document: { currentScript: { dataset: { offscreen } } },
      chrome: { runtime: { getURL }, devtools: { inspectedWindow, panels } },
    });
  }
  inspect(4, "https://example.org");
  inspect(5, getURL(offscreen));
  inspect(null, getURL("other.html"));
  inspect(null, "chrome-extension://other/" + offscreen);
  inspect(null, getURL(offscreen), { isException: true });
  assert.deepEqual(created, []);
  inspect(null, getURL(offscreen));
  assert.deepEqual(created, [["SQLite", "", "web-sqlite-devtools/panel.html"]]);
});
