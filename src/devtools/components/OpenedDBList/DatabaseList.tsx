import type { DatabaseTarget } from "@/shared/messages";
import { databaseId } from "@/devtools/utils/databaseNames";
import { DatabaseCard } from "./DatabaseCard";

export const DatabaseList = ({
  databases,
}: {
  databases: DatabaseTarget[];
}) => (
  <nav aria-label="Database list" className="p-6 space-y-3">
    {databases.map((database) => (
      <DatabaseCard key={databaseId(database)} database={database} />
    ))}
  </nav>
);
