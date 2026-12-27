import type { LogEntry } from "../../hooks/useLogStreaming";

// Preserve the page's original structured event without exposing internal
// Chrome tab, document and instance identifiers in a shared download.
export function exportLogs(entries: LogEntry[]) {
  const parts: BlobPart[] = ["["];
  for (let start = 0; start < entries.length; start += 100) {
    const events = entries
      .slice(start, start + 100)
      .map(
        ({
          database,
          level,
          timestamp,
          migration,
          previousMigration,
          message,
        }) =>
          JSON.stringify({
            database,
            level,
            timestamp,
            migration,
            previousMigration,
            message,
          }),
      );
    if (start) {
      parts.push(",");
    }
    parts.push(new Blob([events.join(",")]));
  }
  parts.push("]");
  return new Blob(parts, { type: "application/json" });
}
