import { Link } from "react-router-dom";
import { FiChevronRight, FiDatabase } from "react-icons/fi";
import type { DatabaseTarget } from "@/shared/messages";
import { databaseId, databaseLabel } from "../../utils/databaseNames";
import { objectPath } from "../TablesTab/explorer";

export const DatabaseCard = ({ database }: { database: DatabaseTarget }) => (
  <Link
    className="db-choice"
    to={objectPath(databaseId(database))}
    aria-label={`Open database ${databaseLabel(database)}`}
  >
    <FiDatabase />
    <span>{databaseLabel(database)}</span>
    <FiChevronRight />
  </Link>
);
