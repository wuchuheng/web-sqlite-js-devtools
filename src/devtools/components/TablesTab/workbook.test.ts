import { throws, rejects } from "node:assert/strict";
import { test } from "node:test";
import { RowBatches } from "../QueryTab/batches";
import { checkSheetSize, workbook } from "./workbook";

test("Excel limits include the header and never silently truncate cells", async () => {
  checkSheetSize(16384, 1048575);
  throws(() => checkSheetSize(1, 1048576), /one Excel worksheet/);
  throws(() => checkSheetSize(16385, 0), /one Excel worksheet/);
  for (const value of ["x".repeat(32768), "a\0b"]) {
    const rows = new RowBatches();
    rows.append([[value]]);
    await rejects(
      workbook(["v"], rows, new AbortController().signal, () => {}),
      /Use SQL or JSON/,
    );
  }
});
