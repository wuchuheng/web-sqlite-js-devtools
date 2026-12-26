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
    <strong>{file.fileType || "Binary file"}</strong>
    <code>{file.path}</code>
    <span>Modified {new Date(metadata.lastModified).toLocaleString()}</span>
    <span>Use the download icon beside the file to save a copy.</span>
  </div>
);
