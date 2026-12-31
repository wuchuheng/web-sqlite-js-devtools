import { Zip, ZipDeflate, strToU8 } from "fflate";
import type { SqlValue } from "../../../types/DB";
import type { RowBatches } from "../QueryTab/batches";
import { displayValue } from "../QueryTab/values";

const spreadsheet =
  "application/vnd.openxmlformats-officedocument.spreadsheetml";
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const relationships = (type: string, target: string) =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`;

function cell(value: SqlValue) {
  if (value === null) {
    return "<c/>";
  }
  if (
    typeof value === "number"
    && Number.isFinite(value)
    && Math.abs(value) < 1e15
  ) {
    return "<c><v>" + value + "</v></c>";
  }
  const text = displayValue(value);
  if (
    text.length > 32767
    || /[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(text)
  ) {
    throw new Error(
      "A cell exceeds Excel's text limit or contains unsupported characters. Use SQL or JSON.",
    );
  }
  // Inline strings preserve leading zeros and never execute as formulas.
  const xml = text
    .replace(/_x[0-9a-f]{4}_/gi, (s) => "_x005F_" + s.slice(1))
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\r", "&#13;");
  return (
    '<c t="inlineStr"><is><t xml:space="preserve">' + xml + "</t></is></c>"
  );
}

function row(values: SqlValue[]) {
  return "<row>" + values.map(cell).join("") + "</row>";
}

export function checkSheetSize(columns: number, dataRows: number) {
  if (columns > 16384 || dataRows >= 1048576) {
    throw new Error("The table exceeds one Excel worksheet. Use SQL or JSON.");
  }
}

export async function workbook(
  columns: string[],
  batches: RowBatches,
  signal: AbortSignal,
  progress: (count: number) => void,
) {
  const parts: BlobPart[] = [];
  const zip = new Zip((error, data) => {
    if (error) {
      throw error;
    }
    parts.push(new Uint8Array(data));
  });
  function entry(path: string, xml: string) {
    const file = new ZipDeflate(path, { level: 1 });
    zip.add(file);
    file.push(strToU8(xml), true);
  }
  entry(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="${spreadsheet}.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${spreadsheet}.worksheet+xml"/>
  </Types>`,
  );
  entry("_rels/.rels", relationships("officeDocument", "xl/workbook.xml"));
  entry(
    "xl/workbook.xml",
    `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  entry(
    "xl/_rels/workbook.xml.rels",
    relationships("worksheet", "worksheets/sheet1.xml"),
  );
  const sheet = new ZipDeflate("xl/worksheets/sheet1.xml", { level: 1 });
  zip.add(sheet);
  sheet.push(strToU8(`<worksheet xmlns="${main}"><sheetData>` + row(columns)));
  let count = 0;
  for await (const rows of batches.readBatches(signal)) {
    const bytes = strToU8(rows.map(row).join(""));
    if (sheet.size + bytes.length >= 0xffff0000) {
      throw new Error("Worksheet too large for XLSX export. Use SQL or JSON.");
    }
    sheet.push(bytes);
    count += rows.length;
    progress(count);
  }
  signal.throwIfAborted();
  sheet.push(strToU8("</sheetData></worksheet>"), true);
  zip.end();
  return new Blob(parts, { type: spreadsheet + ".sheet" });
}
