import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { SqlValue } from "@/types/DB";
import { cellText } from "../components/TablesTab/explorer";

// Keep the scrollbar inside Chromium's layout limit. Scale the scroll offset,
// never the rows, so the first and last records remain fully accessible.
export function streamWindow(
  count: number,
  height: number,
  top: number,
  viewport: number,
) {
  const size = Math.min(count * height, 16_000_000);
  const range = Math.max(0, size - viewport);
  const offset = Math.max(0, Math.min(top, range));
  const logical = range ? (offset / range) * (count * height - viewport) : 0;
  const start = Math.max(0, Math.floor(logical / height) - 6);
  const end = Math.min(count, Math.ceil((logical + viewport) / height) + 6);
  const room = size - (end - start) * height;
  const before = Math.min(
    room,
    Math.max(0, Math.round(offset + start * height - logical)),
  );
  return {
    before,
    after: room - before,
    indices: Array.from({ length: end - start }, (_, i) => start + i),
  };
}

// Numeric input belongs to a fixed-height stream. Its owner resets on a new
// run. Ordinary page changes still return to the top of the current table.
export function useGridWindow(
  rows: (SqlValue[] | Record<string, SqlValue>)[] | number,
  columns: string[],
  height: number,
  types?: string[],
  horizontal = false,
  resetKey: unknown = rows,
) {
  const scroll = useRef<HTMLDivElement>(null);
  const stream = typeof rows === "number";
  const count = stream ? rows : rows.length;
  const enabled = stream || count > 100 || count * columns.length > 2000;
  const wide = horizontal && columns.length > 32;
  const virtual = useVirtualizer({
    enabled: enabled && !stream,
    count: stream ? 0 : count,
    getScrollElement: () => scroll.current,
    estimateSize: () => height,
    overscan: 6,
  });
  useLayoutEffect(() => {
    if (!stream && scroll.current) {
      scroll.current.scrollTop = 0;
    }
  }, [resetKey, stream]);
  const [viewport, setViewport] = useState({ top: 0, height: 360 });
  const streaming = stream && count > 0;
  useLayoutEffect(() => {
    const element = scroll.current;
    if (!streaming || !element) {
      return undefined;
    }
    const measure = () => {
      const top = element.scrollTop;
      const height = Math.max(
        1,
        element.clientHeight
          - (element.querySelector("thead")?.offsetHeight ?? 0),
      );
      setViewport((old) =>
        old.top === top && old.height === height ? old : { top, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener("scroll", measure);
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, [streaming]);
  const fixed = stream
    ? streamWindow(count, height, viewport.top, viewport.height)
    : undefined;

  // Size from headings and a bounded sample so labels don't shift during scroll.
  const sample = useMemo(
    () => (stream ? null : rows.slice(0, 50)),
    [rows, stream],
  );
  const widths = useMemo(
    () =>
      enabled || wide
        ? columns.map((name, i) => {
            const heading = name.length + (types?.[i]?.length ?? 0);
            const chars =
              sample?.reduce(
                (max, row) =>
                  Math.max(
                    max,
                    cellText(Array.isArray(row) ? row[i] : row[name], true)
                      .length,
                  ),
                heading,
              ) ?? Math.max(14, heading);
            return Math.min(390, Math.max(110, 50 + chars * 8));
          })
        : [],
    [enabled, wide, sample, columns, types],
  );
  const across = useVirtualizer({
    horizontal: true,
    enabled: wide,
    count: columns.length,
    getScrollElement: () => scroll.current,
    estimateSize: (index) => widths[index],
    getItemKey: (index) => index + ":" + widths[index],
    overscan: 3,
  });

  // Spacers keep sticky headers and native table semantics on both axes.
  const items = virtual.getVirtualItems();
  const cols = across.getVirtualItems();
  const left = cols[0]?.start ?? 0;
  const right = wide ? across.getTotalSize() - (cols.at(-1)?.end ?? 0) : 0;
  const spacer = (size: number) =>
    size > 0 && <tr aria-hidden="true" style={{ height: size }} />;
  const gap = (Cell: "td" | "th", width: number) =>
    width > 0 && (
      <Cell aria-hidden="true" style={{ width, padding: 0, border: 0 }} />
    );
  return {
    scroll,
    widths,
    table:
      enabled || wide
        ? {
            "aria-rowcount": count + 1,
            "aria-colcount": columns.length,
            style: {
              tableLayout: "fixed" as const,
              overflowAnchor: "none" as const,
              width: wide ? across.getTotalSize() : undefined,
            },
          }
        : {},
    headerBefore: gap("th", left),
    headerAfter: gap("th", right),
    cellBefore: gap("td", left),
    cellAfter: gap("td", right),
    columnIndices: wide
      ? cols.map((item) => item.index)
      : columns.map((_, i) => i),
    column: (index: number) => (wide ? { "aria-colindex": index + 1 } : {}),
    before: spacer(fixed?.before ?? items[0]?.start ?? 0),
    after:
      enabled
      && spacer(
        fixed?.after ?? virtual.getTotalSize() - (items.at(-1)?.end ?? 0),
      ),
    indices:
      fixed?.indices
      ?? (enabled
        ? items.map((item) => item.index)
        : Array.from({ length: count }, (_, i) => i)),
    row: (index: number) =>
      enabled
        ? {
            "aria-rowindex": index + 2,
            "data-index": index,
            ref: stream ? undefined : virtual.measureElement,
          }
        : {},
  };
}
