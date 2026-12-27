import { FiMoon, FiSun } from "react-icons/fi";

export interface ThemeControl {
  dark: boolean;
  onThemeToggle: () => void;
}

export function ThemeToggle({ dark, onThemeToggle }: ThemeControl) {
  const label = dark ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button
      type="button"
      className="db-icon"
      aria-label={label}
      title={label}
      onClick={onThemeToggle}
    >
      {dark ? <FiSun /> : <FiMoon />}
    </button>
  );
}
