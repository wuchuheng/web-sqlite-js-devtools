import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

interface QueryCallbacks {
  onExecute: () => void;
  onClear: () => void;
  onToggleHistory: () => void;
}

export interface ShortcutCategory {
  name: string;
  shortcuts: Array<{ description: string; label: string }>;
}

const tabs = [
  ["tables", "Tables"],
  ["query", "Query"],
  ["logs", "Log"],
  ["migration", "Migrations"],
  ["opfs", "OPFS"],
] as const;

const shortcutCategories: ShortcutCategory[] = [
  {
    name: "Keyboard shortcuts",
    shortcuts: [
      { description: "Show shortcuts", label: "Ctrl + /" },
      { description: "Toggle sidebar", label: "Ctrl + B" },
      { description: "Run SQL", label: "Ctrl + Enter" },
      { description: "Open file preview", label: "Enter" },
      { description: "Expand or collapse folder", label: "← / →" },
      { description: "Close dialog", label: "Esc" },
    ],
  },
  {
    name: "Database navigation",
    shortcuts: tabs.map(([, description], index) => ({
      description,
      label: "Ctrl + " + (index + 1),
    })),
  },
  {
    name: "Query",
    shortcuts: [
      { description: "Clear SQL editor", label: "Ctrl + L" },
      { description: "Toggle query history", label: "Ctrl + H" },
    ],
  },
];

export const useKeyboardShortcuts = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [toggleSidebar, setSidebarToggle] = useState<(() => void) | null>(null);
  const [query, setQueryCallbacks] = useState<QueryCallbacks | null>(null);

  useEffect(() => {
    const route = pathname.match(/^\/openedDB\/([^/]+)\/([^/]+)/);
    const handleKeyDown = (event: KeyboardEvent) => {
      // Native dialogs own Escape and must not dispatch commands behind them.
      if (
        event.defaultPrevented
        || event.isComposing
        || event.repeat
        || document.querySelector("dialog[open]")
      ) {
        return;
      }
      const element = event.target;
      const editing =
        element instanceof HTMLElement
        && (element.isContentEditable || element.matches("input, textarea"));

      if (
        event.key === "Escape"
        && !editing
        && document.activeElement instanceof HTMLElement
      ) {
        document.activeElement.blur();
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "/") {
        event.preventDefault();
        setIsHelpOpen(true);
        return;
      }
      // CodeMirror handles its own Ctrl+Enter, including selection execution.
      if (editing) {
        return;
      }
      const tab = tabs[Number(key) - 1];
      if (
        key === "b"
        && toggleSidebar
        && window.matchMedia("(min-width: 741px)").matches
      ) {
        event.preventDefault();
        toggleSidebar();
      } else if (route && tab) {
        event.preventDefault();
        navigate("/openedDB/" + route[1] + "/" + tab[0]);
      } else if (route?.[2] === "query" && query) {
        const action = new Map([
          ["enter", query.onExecute],
          ["l", query.onClear],
          ["h", query.onToggleHistory],
        ]).get(key);
        if (action) {
          event.preventDefault();
          action();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [pathname, navigate, toggleSidebar, query]);

  return {
    isHelpOpen,
    openHelp: () => setIsHelpOpen(true),
    closeHelp: () => setIsHelpOpen(false),
    shortcutCategories,
    setSidebarToggle,
    setQueryCallbacks,
  };
};
