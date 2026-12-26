import { useState, useEffect } from "react";
import {
  FiChevronsLeft,
  FiChevronsRight,
  FiChevronLeft,
  FiChevronRight,
  FiRefreshCw,
} from "react-icons/fi";
import { pageSummary } from "../TablesTab/explorer";

interface PaginationBarProps {
  page: number;
  total: number;
  limit: number;
  loading?: boolean;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  onRefresh: () => void;
}

export const PaginationBar = ({
  page,
  total,
  limit,
  loading,
  onPageChange,
  onLimitChange,
  onRefresh,
}: PaginationBarProps) => {
  const last = Math.max(0, Math.ceil(total / limit) - 1);
  const [entry, setEntry] = useState(String(page + 1));
  useEffect(() => setEntry(String(page + 1)), [page]);
  const go = () => {
    const index = Number(entry) - 1;
    if (Number.isInteger(index) && index >= 0 && index <= last) {
      onPageChange(index);
    } else {
      setEntry(String(page + 1));
    }
  };
  const step = (
    label: string,
    Icon: typeof FiChevronRight,
    destination: number,
  ) => (
    <button
      type="button"
      className="db-icon"
      aria-label={label}
      title={label}
      onClick={() => onPageChange(destination)}
      disabled={
        loading || destination < 0 || destination > last || destination === page
      }
    >
      <Icon />
    </button>
  );

  return (
    <footer className="db-pagination">
      <button
        type="button"
        className="db-icon"
        onClick={onRefresh}
        disabled={loading}
        title="Refresh rows"
        aria-label="Refresh rows"
      >
        <FiRefreshCw />
      </button>
      <span role="status">{pageSummary(total, page, limit)}</span>
      <select
        aria-label="Rows per page"
        value={limit}
        onChange={(e) => onLimitChange(Number(e.target.value))}
      >
        {[10, 25, 50, 100, 500].map((n) => (
          <option key={n} value={n}>
            {n} / page
          </option>
        ))}
      </select>
      <div>
        {step("First page", FiChevronsLeft, 0)}
        {step("Previous page", FiChevronLeft, page - 1)}
        <input
          type="number"
          disabled={!total || loading}
          min={1}
          max={last + 1}
          value={entry}
          aria-label="Page number"
          onChange={(e) => setEntry(e.target.value)}
          onBlur={go}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.currentTarget.blur();
            }
          }}
        />
        {step("Next page", FiChevronRight, page + 1)}
        {step("Last page", FiChevronsRight, last)}
      </div>
    </footer>
  );
};
