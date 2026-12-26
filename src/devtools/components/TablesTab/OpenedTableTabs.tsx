import { FiX } from "react-icons/fi";
import { categories } from "../Sidebar/DatabaseList";
import { useExplorer } from "./ExplorerContext";
import { objectKey } from "./explorer";

export const OpenedTableTabs = () => {
  const { opened, selected, close, open } = useExplorer();
  return (
    <nav aria-label="Opened objects" className="db-open-tabs">
      {opened.map((item) => {
        const { icon: Icon } = categories.find((c) => c.type === item.type)!;
        return (
          <div
            key={objectKey(item)}
            className={item === selected ? "is-selected" : ""}
          >
            <button
              type="button"
              aria-current={item === selected ? "page" : undefined}
              title={item.name}
              onClick={() => open(item)}
            >
              <Icon />
              <span>{item.name || '""'}</span>
            </button>
            <button
              type="button"
              aria-label={"Close " + item.name}
              onClick={() => close(item)}
            >
              <FiX />
            </button>
          </div>
        );
      })}
    </nav>
  );
};
