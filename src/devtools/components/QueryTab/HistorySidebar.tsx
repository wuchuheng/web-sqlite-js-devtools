import { useState } from "react";
import { FiTrash2 } from "react-icons/fi";
import { HistoryItem } from "./HistoryItem";
import type { QueryHistoryEntry } from "../../hooks/useQueryHistory";

interface HistorySidebarProps {
  history: QueryHistoryEntry[];
  isLoading: boolean;
  error: string | null;
  currentSql: string;
  onLoadQuery: (sql: string) => void;
  onDeleteQuery: (timestamp: string) => void;
  onClearHistory: () => void;
}

export const HistorySidebar = ({
  history,
  isLoading,
  error,
  currentSql,
  onLoadQuery,
  onDeleteQuery,
  onClearHistory,
}: HistorySidebarProps) => {
  const [search, setSearch] = useState("");
  const matches = history.filter((item) =>
    item.sql.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <aside className="sql-history" aria-label="Query history">
      <div className="sql-tools">
        <input
          type="search"
          aria-label="Search history"
          placeholder="Search history"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          type="button"
          className="sql-btn"
          title="Clear history"
          aria-label="Clear history"
          disabled={!history.length}
          onClick={() => {
            if (window.confirm("Remove all saved queries for this database?")) {
              onClearHistory();
            }
          }}
        >
          <FiTrash2 />
        </button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : matches.length ? (
        <ol>
          {matches.map((entry) => (
            <HistoryItem
              key={entry.timestamp}
              entry={entry}
              isActive={currentSql.trim() === entry.sql}
              onClick={() => onLoadQuery(entry.sql)}
              onDelete={() => onDeleteQuery(entry.timestamp)}
            />
          ))}
        </ol>
      ) : (
        <p>
          {isLoading
            ? "Loading history…"
            : history.length
              ? "No matching queries"
              : "Successful queries will appear here."}
        </p>
      )}
    </aside>
  );
};
