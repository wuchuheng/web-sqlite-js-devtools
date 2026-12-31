const assert = require("node:assert/strict");
module.exports = async ({ page, panel, click, waitLabel, tab, shot }) => {
  await tab("Tables");
  const exec = (sql) =>
    page.evaluate((sql) => window.sqlite.bench.exec(sql), sql);
  const query = (sql) =>
    page.evaluate((sql) => window.sqlite.bench.query(sql), sql);
  await exec(`CREATE TABLE "a""b"(id INTEGER PRIMARY KEY);
    INSERT INTO "a""b" VALUES(7);
    CREATE TABLE parent(id INTEGER PRIMARY KEY);
    CREATE TABLE child(parent_id REFERENCES parent(id) ON DELETE CASCADE);
    INSERT INTO parent VALUES(1); INSERT INTO child VALUES(1);
    CREATE VIEW readonly_view AS SELECT * FROM parent`);
  const start = async (name) => {
    await click(".db-more", "More actions for " + name);
    await click(".object-actions button", "Delete Table…");
    await waitLabel(
      "verified",
      "!!document.querySelector('.delete-confirm button.delete-table:enabled')",
    );
    assert.equal(await panel("document.activeElement.textContent"), "Cancel");
  };
  await click(".db-more", "More actions for readonly_view");
  assert(
    !(await panel("!!document.querySelector('dialog button.delete-table')")),
  );
  await panel(
    "document.querySelector('dialog').dispatchEvent(new Event('cancel'));true",
  );
  await start("parent");
  await click(".delete-confirm button", "Delete Table");
  await waitLabel(
    "reference",
    "document.querySelector('.delete-confirm [role=alert]')?.textContent.includes('child')",
  );
  await click(".delete-confirm button", "Cancel");
  assert.deepEqual(await query("SELECT * FROM child"), [{ parent_id: 1 }]);
  await start('a"b');
  await shot("confirm-delete");
  await click(".delete-confirm button", "Cancel");
  assert.deepEqual(await query('SELECT * FROM "a""b"'), [{ id: 7 }]);
  await start('a"b');
  await exec(
    'DROP TABLE "a""b"; CREATE TABLE "a""b"(id INTEGER PRIMARY KEY);INSERT INTO "a""b" VALUES(8)',
  );
  await waitLabel(
    "stale prompt",
    "!!document.querySelector('.delete-confirm button.delete-table:disabled')",
  );
  await click(".delete-confirm button", "Cancel");
  assert.deepEqual(await query('SELECT * FROM "a""b"'), [{ id: 8 }]);
  await click("aside a", 'a"b');
  await waitLabel(
    "replacement table loaded",
    "document.querySelector('.db-scroll[aria-busy=false] .db-grid tbody tr')?.innerText.includes('8')",
  );
  await start('a"b');
  await click(".delete-confirm button", "Delete Table");
  await waitLabel(
    "deleted",
    "!document.querySelector('.delete-confirm') && !Array.from(document.querySelectorAll('aside a')).some(a=>a.title==='a\"b') && !!document.querySelector('.db-inventory')",
  );
  assert.deepEqual(
    await query(`SELECT name FROM sqlite_schema WHERE name='a"b'`),
    [],
  );
  assert.deepEqual(await query("SELECT * FROM parent"), [{ id: 1 }]);
};
