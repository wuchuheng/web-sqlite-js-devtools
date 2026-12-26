import type { DatabaseTarget } from "@/shared/messages";
import { databaseId } from "../../utils/databaseNames";
import { DatabaseCard } from "./DatabaseCard";

export const DatabaseList = ({
  databases,
}: {
  databases: DatabaseTarget[];
}) => (
  <nav aria-label="Open databases" className="db-choices">
    {databases.map((database) => (
      <DatabaseCard key={databaseId(database)} database={database} />
    ))}
  </nav>
);
