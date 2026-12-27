import { useLayoutEffect, useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { SqlValue } from "@/types/DB";
import { cellText } from "../components/TablesTab/explorer";

// Small, paged results keep native selection and find-in-page. A 500-row page
// can still mount tens of thousands of cells when the table is wide.
export function useGridWindow(
  rows: (SqlValue[] | Record<string, SqlValue>)[],
  columns: string[],
  height: number,
  types?: string[],
) {
  const scroll = useRef<HTMLDivElement>(null);
  const enabled = rows.length > 500 || rows.length * columns.length > 2000;
  const virtual = useVirtualizer({
    enabled,
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => height,
    overscan: 6,
  });
  useLayoutEffect(() => {
    if (scroll.current) {
      scroll.current.scrollTop = 0;
    }
  }, [rows]);

  // Auto layout shifts horizontal scroll as wider values enter the window.
  const widths = useMemo(
    () =>
      enabled
        ? columns.map((name, i) => {
            const heading = name.length + (types?.[i]?.length ?? 0);
            const chars = rows.reduce(
              (max, row) =>
                Math.max(
                  max,
                  cellText(Array.isArray(row) ? row[i] : row[name], true)
                    .length,
                ),
              heading,
            );
            return Math.min(390, Math.max(100, 50 + chars * 8));
          })
        : [],
    [enabled, rows, columns, types],
  );

  // Spacer rows preserve native sticky headers and table semantics.
  const items = virtual.getVirtualItems();
  const spacer = (size: number) =>
    size > 0 && <tr aria-hidden="true" style={{ height: size }} />;
  return {
    scroll,
    widths,
    table: enabled
      ? {
          "aria-rowcount": rows.length + 1,
          style: { tableLayout: "fixed" as const },
        }
      : {},
    before: spacer(items[0]?.start ?? 0),
    after: enabled && spacer(virtual.getTotalSize() - (items.at(-1)?.end ?? 0)),
    indices: enabled ? items.map((item) => item.index) : rows.map((_, i) => i),
    row: (index: number) =>
      enabled
        ? {
            "aria-rowindex": index + 2,
            "data-index": index,
            ref: virtual.measureElement,
          }
        : {},
  };
}
