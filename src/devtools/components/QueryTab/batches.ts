import type { SqlValue } from "../../../types/DB";
import { delimitedRows, encodeValue } from "./values";

type Batch = { start: number; end: number; blob: Blob };

function decodeValue(_key: string, value: unknown) {
  if (value && typeof value === "object") {
    if ("$integer" in value && typeof value.$integer === "string") {
      return BigInt(value.$integer);
    }
    if ("$blob" in value && typeof value.$blob === "string") {
      const hex = value.$blob;
      const bytes = new Uint8Array(hex.length / 2);
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
      }
      return bytes;
    }
  }
  return value;
}

async function decode(batch: Batch): Promise<SqlValue[][]> {
  return JSON.parse(await batch.blob.text(), decodeValue);
}

/** Batch payloads live in immutable browser Blobs. Only a small window is decoded. */
export class RowBatches {
  private batches: Batch[] = [];
  private decoded = new Map<Batch, Promise<SqlValue[][]>>();
  get length() {
    return this.batches.at(-1)?.end ?? 0;
  }

  append(rows: SqlValue[][]) {
    if (!rows.length) {
      return;
    }
    const start = this.length;
    const blob = new Blob([JSON.stringify(rows, encodeValue)]);
    const batch = { start, end: start + rows.length, blob };
    this.batches.push(batch);
    if (this.batches.length === 1) {
      this.decoded.set(batch, Promise.resolve(rows));
    }
  }

  // A short batch is possible before the end of a query, so division by the
  // requested batch size cannot identify the block containing a particular row.
  async range(start: number, end: number, signal?: AbortSignal) {
    let lo = 0;
    let hi = this.batches.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (this.batches[mid].end <= start) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    const result: SqlValue[][] = [];
    for (
      let i = lo;
      i < this.batches.length && this.batches[i].start < end;
      i++
    ) {
      signal?.throwIfAborted();
      const batch = this.batches[i];
      let rows = this.decoded.get(batch);
      if (!rows) {
        if (this.decoded.size >= 3) {
          this.decoded.delete(this.decoded.keys().next().value!);
        }
        rows = decode(batch);
        this.decoded.set(batch, rows);
      }
      const values = await rows;
      result.push(
        ...values.slice(Math.max(0, start - batch.start), end - batch.start),
      );
    }
    return result;
  }

  async *readBatches(signal: AbortSignal) {
    for (const batch of this.batches) {
      signal.throwIfAborted();
      const rows = await decode(batch);
      signal.throwIfAborted();
      yield rows;
    }
  }

  async export(
    columns: string[],
    format: "csv" | "json",
    signal: AbortSignal,
    progress: (count: number) => void,
  ) {
    const csv = format === "csv";
    const parts: BlobPart[] = [
      csv
        ? delimitedRows([columns], ",")
        : '{"columns":' + JSON.stringify(columns) + ',"rows":[',
    ];
    let yieldAt = performance.now() + 16;
    for (const batch of this.batches) {
      signal.throwIfAborted();
      if (csv) {
        const rows = await decode(batch);
        signal.throwIfAborted();
        parts.push("\r\n", new Blob([delimitedRows(rows, ",")]));
      } else {
        if (batch.start) {
          parts.push(",");
        }
        // Strip the ASCII brackets of each row array without copying its bytes.
        parts.push(batch.blob.slice(1, -1));
      }
      progress(batch.end);
      // Blob slicing for JSON can otherwise monopolize the panel until download.
      if (performance.now() >= yieldAt) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        yieldAt = performance.now() + 16;
      }
    }
    signal.throwIfAborted();
    if (!csv) {
      parts.push("]}");
    }
    return new Blob(parts, {
      type: csv ? "text/csv;charset=utf-8" : "application/json",
    });
  }
}
