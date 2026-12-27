import type { OpfsFileEntry } from "@/devtools/services/databaseService";
import { FiHardDrive } from "react-icons/fi";

export const UnsupportedPreview = ({
  file,
  metadata,
}: {
  file: OpfsFileEntry;
  metadata: { lastModified: number };
}) => (
  <div className="opfs-note">
    <FiHardDrive size={24} />
    <strong>{file.purpose || file.fileType || "Binary file"}</strong>
    <code>{file.path}</code>
    <span>Modified {new Date(metadata.lastModified).toLocaleString()}</span>
    {file.purpose === "Version history" ? (
      <span>
        Web SQLite keeps migration records and locks here. Your tables are in
        the file marked Current data.
      </span>
    ) : file.purpose === "Current data" ? (
      <span>
        Open Tables to browse the rows. A download during a write may be
        incomplete.
      </span>
    ) : (
      <span>Use the download icon beside the file to save a copy.</span>
    )}
  </div>
);
