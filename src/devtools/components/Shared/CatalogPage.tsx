import { useEffect, useRef, useState, type ReactNode } from "react";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";

const pageSize = 100;

interface CatalogPageProps<T> {
  label: string;
  items: T[];
  selected?: T;
  children: (item: T) => ReactNode;
}

export function CatalogPage<T>({
  label,
  items,
  selected,
  children,
}: CatalogPageProps<T>) {
  const index = selected === undefined ? -1 : items.indexOf(selected);
  const last = Math.max(0, Math.ceil(items.length / pageSize) - 1);
  const [page, setPage] = useState(() =>
    Math.max(0, Math.floor(index / pageSize)),
  );
  const current = Math.min(page, last);
  const start = current * pageSize;
  const end = Math.min(start + pageSize, items.length);
  const controls = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (index >= 0) {
      setPage(Math.floor(index / pageSize));
    }
  }, [index]);

  useEffect(() => {
    // The button used to reach the first or last page just became disabled.
    if (restoreFocus.current) {
      controls.current
        ?.querySelector<HTMLButtonElement>("button:enabled")
        ?.focus({
          preventScroll: true,
        });
      restoreFocus.current = false;
    }
  }, [current]);

  const move = (next: number) => {
    restoreFocus.current = next === 0 || next === last;
    setPage(next);
  };

  return (
    <>
      {last > 0 && (
        <div
          className="db-catalog-page"
          role="group"
          aria-label={label + " pages"}
          ref={controls}
        >
          <button
            type="button"
            className="db-icon"
            aria-label={`Previous ${label} page`}
            disabled={current === 0}
            onClick={() => move(current - 1)}
          >
            <FiChevronLeft />
          </button>
          <span role="status">
            {start + 1}–{end}
          </span>
          <button
            type="button"
            className="db-icon"
            aria-label={`Next ${label} page`}
            disabled={current === last}
            onClick={() => move(current + 1)}
          >
            <FiChevronRight />
          </button>
        </div>
      )}
      {items.slice(start, end).map(children)}
    </>
  );
}
