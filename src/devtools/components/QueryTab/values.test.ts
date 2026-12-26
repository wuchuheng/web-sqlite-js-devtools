import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { delimitedResults, displayValue, jsonResults } from "./values";

test("exports preserve duplicate aliases, null, large integers and binary data", () => {
  const result = {
    columns: ["name", "name", "value", "payload"],
    rows: [["", null, 9007199254740993n, new Uint8Array([0, 15, 255])]],
  };
  deepStrictEqual(JSON.parse(jsonResults(result)), {
    columns: result.columns,
    rows: [["", null, { $integer: "9007199254740993" }, { $blob: "000fff" }]],
  });
  equal(
    delimitedResults(result, ","),
    "name,name,value,payload\r\n\"\",,9007199254740993,X'000fff'",
  );
  equal(
    delimitedResults({ ...result, rows: [] }, ","),
    "name,name,value,payload",
  );
  equal(displayValue(new Uint8Array([255]).buffer), "X'ff'");
  equal(displayValue(null), "NULL");
});

test("CSV and clipboard protect formula-like text, retain numbers and escape fields", () => {
  const result = {
    columns: ["=header", "@alias", "a", "b"],
    rows: [
      [" =2+3", "+2", "-10", -10],
      ["a,b", 'a"b', "x\ny", "@name"],
    ],
  };
  equal(
    delimitedResults(result, ","),
    '\'=header,\'@alias,a,b\r\n\' =2+3,\'+2,\'-10,-10\r\n"a,b","a""b","x\ny",\'@name',
  );
  equal(
    delimitedResults({ columns: ["x"], rows: [["\t=1+2"]] }, "\t"),
    'x\r\n"\'\t=1+2"',
  );
});
