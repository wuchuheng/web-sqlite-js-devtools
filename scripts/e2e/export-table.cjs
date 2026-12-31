const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { unzipSync, strFromU8 } = require("fflate");
const fs = require("node:fs");
module.exports = async ({
  page,
  panel,
  click,
  change,
  waitLabel,
  download,
  tab,
}) => {
  await tab("Tables");
  await page.evaluate(async () => {
    const db = window.sqlite.bench;
    await db.exec(`CREATE TABLE "all rows"(id INTEGER PRIMARY KEY, name TEXT, payload BLOB, code INTEGER);
 CREATE TABLE empty_table(id INTEGER);
 CREATE TABLE "t""est" ("x""y" TEXT, n INTEGER AS (length("x""y")), extra TEXT);
 INSERT INTO "t""est" VALUES ('中文 O''Brien', 'a'||char(0)||'b');
 INSERT INTO "all rows" SELECT id,CASE WHEN id=1 THEN 'abc,def' WHEN id=2 THEN '=1+2' WHEN id=3 THEN '中文 <&>' ELSE NULL END,x'ff',9223372036854775807 FROM events WHERE id<=10001;
 CREATE VIEW export_view AS SELECT * FROM empty_table;`);
    const open = db.devTool.openCursor.bind(db.devTool);
    db.devTool.openCursor = async (...args) => {
      const cursor = await open(...args);
      if (window.writeDuringSnapshot) {
        window.writeDuringSnapshot = false;
        await db.exec('DELETE FROM "all rows" WHERE id=10001');
      }
      return cursor;
    };
  });
  const show = async (name) => {
    await click(".db-more", "More actions for " + name);
    await click(".object-actions button", "Export all rows…");
    await waitLabel(
      "export open",
      "!!document.querySelector('dialog.file-dialog[open]')",
    );
  };
  const save = async (name, format) => {
    await show(name);
    assert.deepEqual(
      await panel(
        "Array.from(document.querySelectorAll('.file-dialog button'), b=>b.textContent)",
      ),
      ["Cancel", "XLSX", "SQL", "JSON"],
    );
    const file = await download(name.replace(/[ "]/g, "_") + "." + format, () =>
      click(".file-dialog button", format.toUpperCase()),
    );
    if (format === "xlsx") {
      return strFromU8(
        unzipSync(fs.readFileSync(file))["xl/worksheets/sheet1.xml"],
      );
    }
    return fs.readFileSync(file, "utf8");
  };
  await click(".db-more", "More actions for export_view");
  assert(
    !(await panel(
      "document.querySelector('dialog').innerText.includes('Export all rows')",
    )),
  );
  await panel(
    "document.querySelector('dialog').dispatchEvent(new Event('cancel'));true",
  );
  assert.deepEqual(JSON.parse(await save("empty_table", "json")), {
    columns: ["id"],
    rows: [],
  });
  const empty = await save("empty_table", "xlsx");
  assert.match(empty, />id<\/t>/);
  assert.equal(empty.match(/<row>/g).length, 1);
  const restored = new DatabaseSync(":memory:");
  restored.exec(await save("empty_table", "sql"));
  assert.equal(
    restored.prepare("SELECT count(*) n FROM empty_table").get().n,
    0,
  );
  restored.exec(await save('t"est', "sql"));
  const unusual = restored
    .prepare('SELECT "x""y" AS txt,n,hex(extra) AS nul FROM "t""est"')
    .get();
  assert.equal(unusual.txt, "中文 O'Brien");
  assert.equal(unusual.n, unusual.txt.length);
  assert.equal(unusual.nul, "610062");
  await click('aside a[title="all rows"]');
  await waitLabel(
    "grid",
    "!!document.querySelector('.db-scroll[aria-busy=false] table[aria-label=\"Rows of all rows\"]')",
  );
  await change('.db-search input[aria-label="Filter rows"]', "abc,def");
  await click(".db-search button", "Apply filter");
  await waitLabel(
    "filtered",
    "document.querySelector('.db-pagination [role=status]')?.textContent.endsWith('of 1')",
  );
  restored.exec(await save("all rows", "sql"));
  const check = restored
    .prepare(
      'SELECT count(*) n,max(id) last,hex(payload) bytes,CAST(code AS TEXT) big,name FROM "all rows"',
    )
    .get();
  assert.deepEqual(
    { ...check },
    {
      n: 10001,
      last: 10001,
      bytes: "FF",
      big: "9223372036854775807",
      name: null,
    },
  );
  restored.close();
  const sheet = await save("all rows", "xlsx");
  assert.equal(sheet.match(/<row>/g).length, 10002);
  assert(sheet.includes("<v>10001</v>"));
  assert(sheet.includes("9223372036854775807"));
  assert(sheet.includes("X'ff'"));
  assert(sheet.includes("中文 &lt;&amp;&gt;"));
  assert(sheet.includes(">=1+2</t>"));
  assert(!sheet.includes("<f>"));
  await page.evaluate(() => {
    window.writeDuringSnapshot = true;
  });
  const { rows } = JSON.parse(await save("all rows", "json"));
  assert.equal(rows.length, 10001);
  assert.deepEqual(rows.at(-1), [
    10001,
    null,
    { $blob: "ff" },
    { $integer: "9223372036854775807" },
  ]);
  await show("events");
  await panel(
    "window.fileCount=0; window.originalClick=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){window.fileCount++};true",
  );
  await click(".file-dialog button", "XLSX");
  await click(".file-dialog button", "Cancel export");
  await page.waitForTimeout(300);
  await show("all rows");
  await panel(`window.readBlob = Blob.prototype.text; Blob.prototype.text = async function(){
  window.encoding = true;
  await new Promise(resolve=>window.resumeEncoding=resolve);
  return window.readBlob.call(this)
  }; true`);
  await click(".file-dialog button", "XLSX");
  await waitLabel("converting", "window.encoding");
  await click(".file-dialog button", "Cancel export");
  await panel(
    "Blob.prototype.text=window.readBlob;window.resumeEncoding();true",
  );
  await page.waitForTimeout(100);
  assert.equal(await panel("window.fileCount"), 0);

  await show("empty_table");
  await page.evaluate(() =>
    window.sqlite.bench.exec(
      "DROP TABLE empty_table; CREATE VIEW empty_table AS SELECT 99 AS id;",
    ),
  );
  await waitLabel(
    "stale table",
    "document.querySelector('.file-dialog [role=status]')?.textContent.includes('select it again')",
  );
  await click(".file-dialog button", "Cancel");
  await page.evaluate(async () => {
    const db = await window.openDB("swap");
    await db.exec("CREATE TABLE swapped(id); INSERT INTO swapped VALUES(1)");
  });
  for (const phase of ["read", "encode"]) {
    await click("aside a[title=swap]");
    await waitLabel(
      "swap loaded",
      "document.querySelector('aside [title=swapped] code')?.textContent==='1' && !document.querySelector('.db-row-motion[inert]')",
    );
    await page.waitForTimeout(300);
    await show("swapped");
    if (phase === "read") {
      await page.evaluate(() => {
        const api = window.sqlite.swap.devTool;
        const open = api.openCursor.bind(api);
        api.openCursor = async (...args) => {
          const cursor = await open(...args);
          const fetch = cursor.fetch.bind(cursor);
          cursor.fetch = async (...args) => {
            const batch = await fetch(...args);
            await new Promise((resolve) => (window.resumeRead = resolve));
            return batch;
          };
          return cursor;
        };
      });
    } else {
      await panel(`window.resumeEncoding=null; Blob.prototype.text=async function(){
        await new Promise(resolve=>window.resumeEncoding=resolve);
        return window.readBlob.call(this)
      };true`);
    }
    await click(".file-dialog button", "XLSX");
    if (phase === "read") {
      await page.waitForFunction(() => !!window.resumeRead);
    } else {
      await waitLabel("encoding before replacement", "!!window.resumeEncoding");
    }
    await page.evaluate(async () => {
      await window.sqlite.swap.close();
      await window.openDB("swap");
    });
    await waitLabel(
      "old export closed",
      "!document.querySelector('.file-dialog[open]')",
    );
    if (phase === "read") {
      await page.evaluate(() => window.resumeRead());
    } else {
      await panel(
        "Blob.prototype.text=window.readBlob;window.resumeEncoding();true",
      );
    }
    await page.waitForTimeout(200);
    assert.equal(await panel("window.fileCount"), 0);
  }
  await panel("HTMLAnchorElement.prototype.click=window.originalClick;true");
  await page.evaluate(() => window.sqlite.swap.close());
  await click("aside a[title=bench]");
};
