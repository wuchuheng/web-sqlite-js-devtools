import {
  isDatabaseFile,
  type OpfsFileEntry,
  type OpfsScope,
} from "../../services/databaseService";
export { isSQLite } from "../../services/databaseService";

export function canDelete(entry: OpfsFileEntry) {
  return entry.type === "file" && !isDatabaseFile(entry.name);
}

export function fileRole(entry: OpfsFileEntry, scope: OpfsScope) {
  switch (entry.purpose) {
    case "Current data":
      return "Current";
    case "Version history":
      return "System";
    case "Development copy":
      return "Dev";
    case "Data file":
      if (
        entry.name
        === (scope.metadataFile === "metadata.sqlite3"
          ? "0.0.0.sqlite3"
          : "default.sqlite3")
      ) {
        return "Default";
      }
      if (/^\d+\.\d+\.\d+\.sqlite3$/.test(entry.name)) {
        return "Release";
      }
      return "Data";
    default:
      return undefined;
  }
}

export function sortedFiles(entries: OpfsFileEntry[], scope: OpfsScope) {
  const current = scope.directory + "/" + scope.activeFile;
  const rank = (file: OpfsFileEntry) => {
    if (file.path === current || current.startsWith(file.path + "/")) {
      return 0;
    }
    if (file.purpose === "Development copy" || file.purpose === "Data file") {
      return 1;
    }
    if (file.purpose === "Version history") {
      return 2;
    }
    return 3;
  };
  return [...entries].sort(
    (a, b) =>
      rank(a) - rank(b)
      || (rank(a) === 1
        ? b.name.localeCompare(a.name, "en", { numeric: true })
        : a.name.localeCompare(b.name)),
  );
}

export const fileCount = (count: number) =>
  count + (count === 1 ? " file" : " files");
