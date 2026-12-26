import { useLocation } from "react-router-dom";
import { FaDatabase } from "react-icons/fa";
import { useDatabases } from "@/devtools/contexts/DatabaseRefreshContext";
import { databaseId, databaseLabel } from "@/devtools/utils/databaseNames";
import { SidebarLink } from "./SidebarLink";

export const DatabaseList = ({ isCollapsed }: { isCollapsed: boolean }) => {
  const { state, target } = useDatabases();
  const { pathname } = useLocation();
  return (
    <div className="flex flex-col">
      <SidebarLink
        to="/openedDB"
        label="Opened DB"
        icon={FaDatabase}
        isActive={pathname === "/openedDB" || pathname.startsWith("/openedDB/")}
        isCollapsed={isCollapsed}
        className="px-4 py-2"
        isTopLevel
      />
      {!isCollapsed && (
        <div className="pb-2">
          {state?.status === "ready" && (
            <div className="px-8 py-2 text-xs text-secondary-500">
              No open databases
            </div>
          )}
          {state?.databases.map((database) => (
            <SidebarLink
              key={databaseId(database)}
              to={`/openedDB/${databaseId(database)}/tables`}
              label={databaseLabel(database)}
              isActive={database === target}
              className="px-6 py-2 text-xs"
            />
          ))}
        </div>
      )}
    </div>
  );
};
