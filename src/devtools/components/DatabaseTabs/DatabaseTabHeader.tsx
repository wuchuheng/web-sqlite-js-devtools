import { NavLink, Outlet, useParams, useMatch, Link } from "react-router-dom";
import { CiViewTable } from "react-icons/ci";
import { BsFiletypeSql } from "react-icons/bs";
import { IoTimeOutline } from "react-icons/io5";
import { MdOutlineQueryBuilder } from "react-icons/md";
import { FaSeedling } from "react-icons/fa6";
import { FaInfoCircle } from "react-icons/fa";
import { useDatabases } from "@/devtools/contexts/DatabaseRefreshContext";
import { PageHeader } from "../Shared";

/**
 * Database tab definition
 */
interface DatabaseTab {
  path: string;
  label: string;
  icon: React.ReactNode;
}

/**
 * Database tabs configuration
 */
const DATABASE_TABS: DatabaseTab[] = [
  { path: "tables", label: "Tables", icon: <CiViewTable size={18} /> },
  { path: "query", label: "Query", icon: <BsFiletypeSql size={16} /> },
  { path: "logs", label: "Log", icon: <IoTimeOutline size={18} /> },
  {
    path: "migration",
    label: "Migration",
    icon: <MdOutlineQueryBuilder size={18} />,
  },
  { path: "seed", label: "Seed", icon: <FaSeedling size={16} /> },
  { path: "about", label: "About", icon: <FaInfoCircle size={16} /> },
];

/**
 * DatabaseTabHeader Props
 */
interface DatabaseTabHeaderProps {
  targetId: string;
}

/**
 * Database tab header component
 *
 * @remarks
 * Renders 6 tabs: Tables, Query, Log, Migration, Seed, About
 * Uses NavLink for active state styling
 */
export const DatabaseTabHeader = ({ targetId }: DatabaseTabHeaderProps) => {
  return (
    <PageHeader className="flex bg-white">
      {DATABASE_TABS.map((tab) => (
        <NavLink
          key={tab.path}
          to={`/openedDB/${targetId}/${tab.path}`}
          end={tab.path === "tables" ? false : undefined}
          className={({ isActive }) =>
            `flex items-center gap-2 px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
              isActive
                ? "border-primary-600 text-primary-600"
                : "border-transparent text-secondary-500 hover:text-secondary-700 hover:border-secondary-300"
            }`
          }
        >
          {tab.icon}
          {tab.label}
        </NavLink>
      ))}
    </PageHeader>
  );
};

/**
 * DatabaseTabs component
 *
 * @remarks
 * - Renders tab header with 6 tabs
 * - Uses Outlet for nested route rendering
 * - Redirects /openedDB/:targetId to /openedDB/:targetId/tables
 *
 * @returns JSX.Element - Database tabs layout
 */
export const DatabaseTabs = () => {
  const { targetId } = useParams();
  const { target, unavailable, error, retry, state } = useDatabases();
  const editing = useMatch("/openedDB/:targetId/query");

  return (
    <div className="flex flex-col h-full">
      {target && targetId && <DatabaseTabHeader targetId={targetId} />}
      {!target && (
        <div
          role="status"
          className="px-4 py-3 bg-amber-50 text-amber-900 text-sm"
        >
          {error || unavailable || "Connecting to the inspected page…"}
          {state && (
            <Link className="ml-2 underline" to="/openedDB">
              Open databases
            </Link>
          )}
          {(error || state?.status === "detached") && (
            <button type="button" className="ml-2 underline" onClick={retry}>
              Retry
            </button>
          )}
        </div>
      )}
      <div className="flex-1 overflow-auto">
        {(target || editing) && <Outlet key={targetId} />}
      </div>
    </div>
  );
};
