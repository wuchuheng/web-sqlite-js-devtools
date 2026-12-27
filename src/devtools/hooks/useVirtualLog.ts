import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, type CSSProperties } from "react";

// New events prepend. Keep measurements attached to the same entry when it moves.
const keys = new WeakMap<object, number>();
let nextKey = 0;
function eventKey(entry: object) {
  let key = keys.get(entry);
  if (key === undefined) {
    key = ++nextKey;
    keys.set(entry, key);
  }
  return key;
}

export function useVirtualLog<T extends HTMLElement>(entries: object[]) {
  const ref = useRef<T>(null);
  const list = useVirtualizer({
    count: entries.length,
    getScrollElement: () => ref.current,
    getItemKey: (index) => eventKey(entries[index]),
    estimateSize: () => 45,
    initialRect: { width: 0, height: 360 },
    overscan: 6,
  });
  const items = list.getVirtualItems();
  const style = {
    "--log-before": (items[0]?.start ?? 0) + "px",
    "--log-after": list.getTotalSize() - (items.at(-1)?.end ?? 0) + "px",
  } as CSSProperties;
  return { scroll: { ref, style }, items, measure: list.measureElement };
}
