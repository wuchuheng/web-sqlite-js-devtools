import type { DatabaseTarget } from "@/shared/messages";
import { DatabaseRows } from "../Shared/DatabaseRows";
import { DatabaseCard } from "./DatabaseCard";

export const DatabaseList = ({
  databases,
}: {
  databases: DatabaseTarget[];
}) => (
  <nav aria-label="Open databases" className="db-choices">
    <DatabaseRows databases={databases}>
      {(database, _index, leaving) => (
        <DatabaseCard database={database} leaving={leaving} />
      )}
    </DatabaseRows>
  </nav>
);
