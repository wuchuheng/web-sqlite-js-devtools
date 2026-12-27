import { useState } from "react";
import { FiHardDrive, FiLock, FiRefreshCw } from "react-icons/fi";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import { useDatabaseRevision } from "../../hooks/useDatabaseRevision";
import {
  deleteOpfsFile,
  downloadOpfsFile,
  getStorage,
  type OpfsFileEntry,
  type OpfsScope,
} from "../../services/databaseService";
import { DatabasePreview } from "./DatabasePreview";
import { PreviewDialog } from "./PreviewDialog";
import { DeleteConfirmModal } from "./DeleteConfirmModal";
import { FilePreview } from "./FilePreview";
import { FileTree } from "./FileTree";
import { canDelete, isSQLite } from "./files";
import "./opfs.css";

export const OPFSGallery = () => {
  const { target } = useDatabases();
  const revision = useDatabaseRevision(target);
  const { data, error, reload } = useInspectedWindowRequest(
    () => getStorage(target),
    [target?.instanceId, revision],
    null,
    { enabled: !!target },
  );
  if (error) {
    return (
      <div className="db-alert" role="alert">
        {error}
        <button onClick={reload}>Retry</button>
      </div>
    );
  }
  if (!target || !data) {
    return (
      <div className="opfs-note" role="status">
        Locating the active database…
      </div>
    );
  }
  return (
    <DatabaseFiles
      key={target.instanceId + "/" + data.activeFile}
      scope={{ ...data, target }}
      reload={reload}
    />
  );
};

function DatabaseFiles({
  scope,
  reload,
}: {
  scope: OpfsScope;
  reload: () => void;
}) {
  const [revision, setRevision] = useState(0);
  const [preview, setPreview] = useState<OpfsFileEntry>();
  const [removal, setRemoval] = useState<OpfsFileEntry>();
  const [deleting, setDeleting] = useState(false);
  const [downloading, setDownloading] = useState<string>();
  const [message, setMessage] = useState<{ error: boolean; text: string }>();

  function refresh() {
    setMessage(undefined);
    setRevision((value) => value + 1);
    reload();
  }
  async function download(entry: OpfsFileEntry) {
    setDownloading(entry.name);
    setMessage(undefined);
    try {
      const result = await downloadOpfsFile(scope, entry.path);
      if (!result.success) {
        throw new Error(result.error || "Download failed.");
      }
      setMessage({
        error: false,
        text: "Download started for " + entry.name + ".",
      });
    } catch (error) {
      setMessage({ error: true, text: String(error) });
    } finally {
      setDownloading(undefined);
    }
  }
  async function remove() {
    if (!removal || !canDelete(removal) || deleting) {
      return;
    }
    setDeleting(true);
    try {
      const result = await deleteOpfsFile(scope, removal.path);
      if (!result.success) {
        throw new Error(result.error || "Delete failed.");
      }
      refresh();
      setMessage({ error: false, text: "Deleted " + removal.name + "." });
    } catch (error) {
      setMessage({ error: true, text: String(error) });
    } finally {
      setDeleting(false);
      setRemoval(undefined);
    }
  }
  const close = () => setPreview(undefined);
  return (
    <section className="opfs-browser">
      <div className="opfs-heading">
        <FiHardDrive />
        <h2>Database files</h2>
        <button
          className="db-icon"
          onClick={refresh}
          aria-label="Refresh OPFS"
          title="Refresh OPFS"
        >
          <FiRefreshCw />
        </button>
        <small>Origin private file system</small>
      </div>
      <FileTree
        key={revision}
        scope={scope}
        onDownload={download}
        onPreview={setPreview}
        onDelete={setRemoval}
        downloading={downloading}
      />
      <p className="opfs-hint">
        <FiLock />
        Previews are read only. Download saves the selected file.
      </p>
      {downloading && <p role="status">Downloading {downloading}…</p>}
      {message && (
        <p role={message.error ? "alert" : "status"}>{message.text}</p>
      )}
      {preview
        && (isSQLite(preview.name) ? (
          <DatabasePreview scope={scope} path={preview.path} onClose={close} />
        ) : (
          <PreviewDialog scope={scope} path={preview.path} onClose={close}>
            <FilePreview scope={scope} file={preview} />
          </PreviewDialog>
        ))}
      {removal && (
        <DeleteConfirmModal
          isOpen
          entry={removal}
          isDeleting={deleting}
          onConfirm={remove}
          onCancel={() => setRemoval(undefined)}
        />
      )}
    </section>
  );
}
