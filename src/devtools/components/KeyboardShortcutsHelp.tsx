import { useLayoutEffect, useRef, useState } from "react";
import { FiCommand, FiInfo, FiSettings, FiX } from "react-icons/fi";
import type { ShortcutCategory } from "@/devtools/hooks/useKeyboardShortcuts";
import { AboutTab } from "./AboutTab";
import { ThemeToggle, type ThemeControl } from "./Sidebar/ThemeToggle";
import "./AboutTab/Settings.css";

interface KeyboardShortcutsHelpProps extends ThemeControl {
  isOpen: boolean;
  onClose: () => void;
  categories: ShortcutCategory[];
}

function Shortcuts({ categories }: { categories: ShortcutCategory[] }) {
  return (
    <>
      {categories.map(({ name, shortcuts }, index) => (
        <section key={name}>
          <h3>{name}</h3>
          {index === 0 && <p>Use ⌘ in place of Ctrl on macOS.</p>}
          {shortcuts.map(({ description, label }) => (
            <div className="db-key" key={description}>
              <span>{description}</span>
              <kbd>{label}</kbd>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

export const KeyboardShortcutsHelp = ({
  isOpen,
  onClose,
  categories,
  dark,
  onThemeToggle,
}: KeyboardShortcutsHelpProps) => {
  const modal = useRef<HTMLDialogElement>(null);
  const shortcuts = useRef<HTMLButtonElement>(null);
  const [about, setAbout] = useState(false);

  useLayoutEffect(() => {
    const dialog = modal.current;
    if (!dialog) {
      return;
    }
    if (isOpen) {
      dialog.showModal();
      shortcuts.current?.focus({ preventScroll: true });
    } else {
      dialog.close();
      setAbout(false);
    }
  }, [isOpen]);

  return (
    <dialog
      ref={modal}
      aria-labelledby="db-settings-title"
      className="db-settings"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <header>
        <FiSettings />
        <h2 id="db-settings-title">Settings</h2>
        <ThemeToggle dark={dark} onThemeToggle={onThemeToggle} />
        <button
          type="button"
          className="db-icon"
          aria-label="Close settings"
          title="Close settings (Esc)"
          onClick={onClose}
        >
          <FiX />
        </button>
      </header>
      <div className="db-settings-body">
        <nav aria-label="Settings">
          <button
            ref={shortcuts}
            type="button"
            aria-current={!about}
            onClick={() => setAbout(false)}
          >
            <FiCommand /> Shortcuts
          </button>
          <button
            type="button"
            aria-current={about}
            onClick={() => setAbout(true)}
          >
            <FiInfo /> About
          </button>
        </nav>
        {isOpen && (
          <section
            key={about ? "about" : "shortcuts"}
            className="db-settings-page"
          >
            {about ? <AboutTab /> : <Shortcuts categories={categories} />}
          </section>
        )}
      </div>
    </dialog>
  );
};
