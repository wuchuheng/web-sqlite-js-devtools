import type {
  OpfsScope,
  ReleaseInfo,
} from "@/devtools/services/databaseService";

const VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export const validateVersion = (version: string, current: string) => {
  if (version === "0.0.0") {
    return "0.0.0 is reserved for the initial database. Choose a higher version.";
  }
  if (!VERSION_RE.test(version)) {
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

/** A legacy history may have both a "default" row and a user migration named 0.0.0. */
export function versionLabel(entry: ReleaseInfo, index: number) {
  if (entry.mode === "dev") {
    return "Dev";
  }
  if (
    index === 0
    && (entry.version === "default" || entry.version === "0.0.0")
  ) {
    return "Default";
  }
  return "Release";
}

export function versionFile(
  entry: ReleaseInfo,
  metadataFile: OpfsScope["metadataFile"],
): string | undefined {
  const modern = metadataFile === "metadata.sqlite3";
  if (entry.version === "default" && !modern && entry.mode === "release") {
    return "default.sqlite3";
  }
  if (!VERSION_RE.test(entry.version)) {
    return undefined;
  }
  return (
    (modern ? "versions/" : "")
    + entry.version
    + (entry.mode === "dev" ? ".dev.sqlite3" : ".sqlite3")
  );
}

/** Keep the recorded text intact. Mode is metadata, not a ReleaseConfig field. */
export function releaseConfig({ version, migrationSQL, seedSQL }: ReleaseInfo) {
  if (!migrationSQL) {
    return undefined;
  }
  return JSON.stringify(
    { version, migrationSQL, ...(seedSQL && { seedSQL }) },
    null,
    2,
  );
}
