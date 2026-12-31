const assert = require("node:assert/strict");
module.exports = async ({
  page,
  panel,
  click,
  waitLabel,
  change,
  tab,
  shot,
  download,
}) => {
  await tab("Tables");
  await page.evaluate(async () => {
    const db = window.sqlite.bench;
    await db.exec(
      "CREATE TABLE sample(id INTEGER PRIMARY KEY, name TEXT);INSERT INTO sample VALUES(1,'before');CREATE VIEW sample_view AS SELECT * FROM sample",
    );
    window.activity = [];
    db.onLog(({ data }) => {
      if (data?.sql) {
        window.activity.push(data.sql);
      }
    });
  });
  const reads = () => page.evaluate(() => window.activity.splice(0));
  const ready =
    "!!document.querySelector('.db-scroll[aria-busy=false] table[aria-label=\"Rows of sample\"]')";
  await waitLabel(
    "actions visible without hover",
    `(()=>{
    const button=document.querySelector('.db-more[aria-label="More actions for sample"]');
    return button && !button.closest('.db-object-row').matches(':hover') && button.offsetWidth>0 && getComputedStyle(button).opacity==='1';
  })()`,
  );
  const database = () =>
    click(".db-branch button", "Database actions for bench");
  const more = () => click(".db-more", "More actions for sample");
  const menu = (label) => click(".object-actions > button", label);
  const find = 'aside input[aria-label="Find objects"]';
  await change(find, "sample");
  await waitLabel(
    "filter objects",
    "!document.querySelector('aside a[title=events]')",
  );
  await panel(
    `document.querySelector('${find}').dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));true`,
  );
  await waitLabel(
    "search stays visible",
    `document.querySelector('${find}').offsetWidth>0 && !!document.querySelector('aside a[title=events]')`,
  );
  await database();
  await shot("database-menu");
  await menu("Export Database…");
  await download("bench-0.0.0.sqlite3", () =>
    click(".database-export button", "SQLite3"),
  );
  await database();
  await menu("Copy Database Name");
  await waitLabel(
    "name",
    "document.querySelector('dialog small')?.textContent==='Copied'",
  );
  await menu("Refresh Database");
  await waitLabel(
    "refresh done",
    "!!document.querySelector('aside a[title=sample] code')",
  );
  await more();
  await menu("Open Table");
  await waitLabel("sample", ready);
  await page.waitForTimeout(200);
  await reads();
  await more();
  await shot("table-menu");
  await menu("Copy SELECT");
  await waitLabel(
    "statement copied",
    "document.querySelector('dialog small')?.textContent==='Copied'",
  );
  await menu("View DDL");
  await waitLabel(
    "definition",
    "document.querySelector('dialog pre')?.textContent.includes('CREATE TABLE sample')",
  );
  await menu("Close");
  assert.deepEqual(await reads(), []);
  await more();
  await menu("Refresh rows");
  await page.waitForFunction(() =>
    window.activity.some((s) => s.includes("COUNT(*) as total")),
  );
  await waitLabel("rows", ready);
  const sql = await reads();
  assert(
    !sql.some((s) => /sqlite_version|tbl_name|events/i.test(s)),
    sql.join("\n"),
  );
  await more();
  await menu("View Schema");
  await waitLabel(
    "schema loaded",
    "document.querySelector('.db-schema')?.innerText.includes('Indexes and unique constraints')",
  );
  await click(".db-schema button", "Close details");
  await reads();
  await click(".db-edit-row", "Edit row 1");
  const input = '[aria-label="Value of name"]';
  await change(input, "draft");
  await click("aside a[title=events]");
  await click("dialog button", "Stay");
  await click(".db-open-tabs button", "Close sample");
  await click("dialog button", "Stay");
  assert(
    await panel(
      "!!document.querySelector('.db-open-tabs button[title=sample]')",
    ),
  );
  await waitLabel(
    "previous prompt closed",
    "!document.querySelector('dialog[open]')",
  );
  await panel("history.back()");
  await click("dialog button", "Stay");
  await panel(
    "document.querySelector('aside a[title=sample_view]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:innerWidth-1,clientY:innerHeight-1}))",
  );
  await click("dialog button", "Copy Name");
  await waitLabel(
    "name copied",
    "document.querySelector('dialog small')?.textContent==='Copied'",
  );
  await panel(
    "document.querySelector('dialog').dispatchEvent(new Event('cancel'));true",
  );
  await click(".db-more", "More actions for sample_view");
  await click("dialog button", "Copy DDL");
  await waitLabel(
    "clipboard",
    "document.querySelector('dialog small')?.textContent==='Copied'",
  );
  await panel(
    "document.querySelector('dialog').dispatchEvent(new Event('cancel'));true",
  );
  assert.equal(
    await panel(
      "document.querySelector('[aria-label=\"Value of name\"]').value",
    ),
    "draft",
  );
  assert.deepEqual(await reads(), []);
  await click("aside a[title=events]");
  await click("dialog button", "Discard changes");
  await waitLabel(
    "discard",
    "!!document.querySelector('table[aria-label=\"Rows of events\"]')",
  );
};
