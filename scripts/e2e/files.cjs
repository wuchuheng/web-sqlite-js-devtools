const assert = require("node:assert/strict");
module.exports = async ({ page, panel, editor, tab, click, waitLabel }) => {
  const database = () =>
    click(".db-branch button", "Database actions for bench");
  await tab("Tables");
  await database();
  await click(".object-actions > button", "Open Query");
  await waitLabel("query editor", "!!document.querySelector('.cm-content')");
  await editor("SELECT 'saved draft';");
  await click(".sql-run", "Run SQL");
  const result =
    "document.querySelector('.sql-grid tbody td')?.textContent==='saved draft'";
  await waitLabel("saved result", result);
  await click(".db-more", "More actions for events");
  await click("dialog button", "Open SELECT in Query");
  await waitLabel(
    "select inserted",
    "document.querySelector('.cm-content').innerText.includes('FROM main.') && document.querySelector('.sql-run').textContent==='Run selection'",
  );
  const draft = await panel("document.querySelector('.cm-content').innerText");
  assert(draft.includes("saved draft"));
  assert(await panel(result));
  const choose = async (sql, padding = 0, from = ".sql-tools") => {
    await panel(
      `(()=>{const input=document.querySelector('${from} input[type=file]');input.click=()=>{}; input.previousElementSibling.click();const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(sql)},' '.repeat(${padding})],'seed.sql'));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`,
    );
  };
  const status = (text) =>
    waitLabel(
      text,
      `document.querySelector('.file-dialog [role=status]')?.textContent.includes(${JSON.stringify(text)})`,
    );
  const sql =
    "CREATE TABLE file_test(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO file_test VALUES (1,'a;b'),(2,'b');";
  const query = (sql) =>
    page.evaluate((s) => window.sqlite.bench.query(s), sql);
  await choose("   ");
  await waitLabel(
    "blank file",
    "document.querySelector('.sql-tools [role=alert]')?.textContent.includes('non-empty')",
  );
  await choose(sql, 1048577 - sql.length);
  await waitLabel(
    "limit",
    "document.querySelector('.sql-tools [role=alert]')?.innerText.includes('1 MiB')",
  );
  await database();
  await choose(sql, 1048576 - sql.length, ".object-actions");
  await click("dialog button", "Test on copy");
  await status("Test passed");
  assert.deepEqual(
    await query("SELECT name FROM sqlite_schema WHERE name='file_test'"),
    [],
  );
  await page.evaluate(() =>
    window.sqlite.bench.exec("UPDATE events SET label='changed' WHERE id=99"),
  );
  await waitLabel(
    "stale preview",
    "document.querySelector('dialog').innerText.includes('outdated')",
  );
  await click("dialog button", "Run on bench");
  await status("Execution complete");
  console.log(
    await panel("document.querySelector('dialog [role=status]').textContent"),
  );
  await click("dialog button", "Close");
  assert.deepEqual(await query("SELECT name FROM file_test ORDER BY id"), [
    { name: "a;b" },
    { name: "b" },
  ]);
  assert.equal(
    await panel("document.querySelector('.cm-content').innerText"),
    draft,
  );
  assert(await panel(result));
  assert(
    !(await panel(
      "chrome.storage.local.get('query_history').then(v=>JSON.stringify(v).includes('file_test'))",
    )),
  );
  const duplicate =
    "INSERT INTO file_test VALUES (3,'third'); INSERT INTO file_test VALUES(1,'duplicate');";
  await choose(duplicate);
  await click("dialog button", "Test on copy");
  await status("Copy test failed");
  assert.deepEqual(await query("SELECT count(*) n FROM file_test"), [{ n: 2 }]);
  await click("dialog button", "Close");
  await choose(duplicate);
  await click("dialog button", "Run on bench");
  await status("may have committed");
  await click("dialog button", "Close");
  assert.deepEqual(await query("SELECT count(*) n FROM file_test"), [{ n: 3 }]);
  await choose(
    "BEGIN; INSERT INTO file_test VALUES(4,'fourth'); INSERT INTO file_test VALUES(1,'duplicate'); COMMIT;",
  );
  await click("dialog button", "Run on bench");
  await status("may have committed");
  await click("dialog button", "Close");
  assert.deepEqual(await query("SELECT count(*) n FROM file_test"), [{ n: 3 }]);
  await choose("DROP TABLE file_test");
  await waitLabel("preview", "!!document.querySelector('.file-dialog[open]')");
  assert(
    await panel(
      `!document.querySelector('.file-dialog pre').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,cancelable:true,bubbles:true}))`,
    ),
  );
  await click("dialog button", "Cancel");
  await choose(
    "WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<1000000000) SELECT sum(i) FROM n;",
  );
  await click("dialog button", "Run on bench");
  await click("dialog button", "Stop");
  await status("may have committed");
  await click("dialog button", "Close");
  await choose("DROP TABLE file_test");
  await page.evaluate(() =>
    window.sqlite.bench.devTool.release({
      version: "1.0.0",
      migrationSQL: "CREATE TABLE version_marker(id)",
    }),
  );
  await waitLabel(
    "version invalidated",
    "document.querySelector('.file-dialog [role=alert]')?.innerText.includes('changed')",
  );
  assert(
    !(await panel(
      "document.querySelector('dialog').innerText.includes('Run on bench')",
    )),
  );
  await click("dialog footer button");
  assert.deepEqual(await query("SELECT count(*) n FROM file_test"), [{ n: 3 }]);
};
