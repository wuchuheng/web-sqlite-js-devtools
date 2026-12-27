import { SqlText } from "../../utils/sqlHighlighter";
import { FiX } from "react-icons/fi";
import {
  formatRelativeTime,
  type QueryHistoryEntry,
} from "../../hooks/useQueryHistory";

interface HistoryItemProps {
  entry: QueryHistoryEntry;
  isActive?: boolean;
  onClick: () => void;
  onDelete: () => void;
}
export const HistoryItem = ({
  entry,
  isActive,
  onClick,
  onDelete,
}: HistoryItemProps) => (
  <li>
    <button
      type="button"
      className="sql-history-row"
      onClick={onClick}
      title={entry.sql}
      aria-current={isActive}
    >
      <code>
        <SqlText sql={entry.sql} inline />
      </code>
      <small>
        {formatRelativeTime(entry.timestamp)}
        {entry.executionCount > 1 && " · " + entry.executionCount + " runs"}
      </small>
    </button>
    <button
      type="button"
      className="sql-btn"
      aria-label="Remove from history"
      onClick={onDelete}
    >
      <FiX />
    </button>
  </li>
);
