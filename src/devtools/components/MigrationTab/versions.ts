import type { ReleaseInfo } from "@/devtools/services/databaseService";

export const validateVersion = (version: string, current: string) => {
  if (version === "0.0.0") {
    return "0.0.0 is reserved for the initial database. Choose a higher version.";
  }
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    return "Enter a version like 1.2.3 without a suffix or leading zeros.";
  }
  if (
    current !== "default"
    && version.localeCompare(current, "en", { numeric: true }) <= 0
  ) {
    return "Choose a version greater than " + current + ".";
  }
  return undefined;
};

/** History arrives in creation order. Only newer development copies can be removed. */
export function planRollback(history: ReleaseInfo[], destination: string) {
  const lastRelease = history.map((entry) => entry.mode).lastIndexOf("release");
  const targets =
    lastRelease < 0 ? [] : history.slice(lastRelease, -1).reverse();
  const index = history.findIndex((entry) => entry.version === destination);
  const removed = targets.some((entry) => entry.version === destination)
    ? history.slice(index + 1).map((entry) => entry.version)
    : [];
  return { targets, removed };
}
