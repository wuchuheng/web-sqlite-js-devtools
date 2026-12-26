import { FiSearch } from "react-icons/fi";
import type { Filters } from "./activity";

const categories = ["All", "Slow", "Errors", "Transactions"] as const;
type Props = { filters: Filters; update: (patch: Partial<Filters>) => void };

export function LogFilter({ filters, update }: Props) {
  return (
    <div className="monitor-filters">
      <div
        className="monitor-options"
        role="group"
        aria-label="Filter activity"
      >
        {categories.map((category) => (
          <button
            type="button"
            key={category}
            aria-pressed={filters.category === category}
            onClick={() => update({ category })}
          >
            {category}
          </button>
        ))}
      </div>
      <label className="monitor-threshold">
        Slow ≥{" "}
        <input
          type="number"
          min="0"
          aria-label="Slow threshold in milliseconds"
          value={filters.threshold}
          onChange={(e) =>
            update({ threshold: Math.max(0, Number(e.target.value)) })
          }
        />{" "}
        ms
      </label>
      <select
        aria-label="Log source"
        value={filters.source}
        onChange={(e) => update({ source: e.target.value })}
      >
        <option value="">All sources</option>
        <option>App</option>
        <option>DevTools</option>
        <option>Internal</option>
        <option>Unknown</option>
      </select>
      <select
        aria-label="Log level"
        value={filters.level}
        onChange={(e) => update({ level: e.target.value })}
      >
        <option value="">All levels</option>
        {["info", "debug", "error", "warn"].map((level) => (
          <option key={level} value={level}>
            {level}
          </option>
        ))}
      </select>
      <label className="monitor-search">
        <FiSearch />
        <input
          type="search"
          placeholder="Filter SQL or values"
          aria-label="Filter SQL or values"
          value={filters.search}
          onChange={(e) => update({ search: e.target.value })}
        />
      </label>
    </div>
  );
}
