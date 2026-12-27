import { createReader } from "./snapshotReader";

let reader: Awaited<ReturnType<typeof createReader>>;

self.onmessage = async ({
  data,
}: MessageEvent<{ id: number; sql: string; base64?: string }>) => {
  const { id, sql, base64 } = data;
  try {
    if (base64 !== undefined) {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      reader = await createReader(bytes);
      self.postMessage({ id, result: reader.tables });
    } else {
      self.postMessage({ id, result: reader.query(sql) });
    }
  } catch (error) {
    const message = String(error);
    self.postMessage({
      id,
      error: /not authorized|readonly|SQLITE_AUTH/i.test(message)
        ? "Read only. Use a SELECT query to inspect this snapshot."
        : message,
    });
  }
};
