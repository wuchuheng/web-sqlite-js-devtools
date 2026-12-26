import { Link } from "react-router-dom";
import { FaDatabase } from "react-icons/fa";
import type { DatabaseTarget } from "@/shared/messages";
import { databaseId, databaseLabel } from "@/devtools/utils/databaseNames";

export const DatabaseCard = ({ database }: { database: DatabaseTarget }) => (
  <Link
    to={`/openedDB/${databaseId(database)}/tables`}
    aria-label={`Open database ${databaseLabel(database)}`}
    className="flex items-center gap-3 w-full px-4 py-3 rounded-lg border transition-all bg-white border-gray-200 hover:border-primary-300 hover:shadow-sm"
  >
    <FaDatabase className="text-gray-600" size={20} />
    <div className="font-medium text-gray-700">{databaseLabel(database)}</div>
  </Link>
);
