import { useState, useCallback } from "react";
import { FaExclamationTriangle } from "react-icons/fa";
import { FileTree } from "./FileTree";
import { DeleteConfirmModal } from "./DeleteConfirmModal";
import { Toast, type ToastProps } from "./Toast";
import { FilePreview } from "./FilePreview";
import { ResizeHandle } from "@/devtools/components/Shared/ResizeHandle";
import { FiFolder, FiRefreshCw } from "react-icons/fi";
import "./opfs.css";
import { useDatabases } from "../../contexts/DatabaseRefreshContext";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import { useDatabaseRevision } from "../../hooks/useDatabaseRevision";
import {
  databaseService,
  getStorage,
  type OpfsScope,
} from "@/devtools/services/databaseService";
import type { OpfsFileEntry } from "@/devtools/services/databaseService";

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
      key={data.activeFile}
      scope={{ ...data, target }}
      reload={reload}
    />
  );
};

const DatabaseFiles = ({
  scope,
  reload,
}: {
  scope: OpfsScope;
  reload: () => void;
}) => {
  // 8. Panel width state (TASK-318: Two-panel layout)
  const [leftPanelWidth, setLeftPanelWidth] = useState(320);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => {
    reload();
    setRevision((n) => n + 1);
    setSelectedFile(null);
  }, [reload]);

  // 9. Selected file state (TASK-318: File preview)
  const [selectedFile, setSelectedFile] = useState<OpfsFileEntry | null>(null);
  // Download state
  const [downloadStatus, setDownloadStatus] = useState<{
    isDownloading: boolean;
    filename: string | null;
    error: string | null;
  }>({
    isDownloading: false,
    filename: null,
    error: null,
  });

  // Modal state (TASK-313)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<OpfsFileEntry | null>(
    null,
  );
  const [isDeleting, setIsDeleting] = useState(false);

  // Toast state (TASK-313)
  const [toast, setToast] = useState<Omit<ToastProps, "onDismiss" | "onRetry">>(
    {
      isVisible: false,
      variant: "success",
      title: "",
      message: "",
      itemName: undefined,
    },
  );

  // 1. Handle download with error handling
  const handleDownload = useCallback(
    async (path: string, name: string) => {
      setDownloadStatus({ isDownloading: true, filename: name, error: null });

      try {
        const result = await databaseService.downloadOpfsFile(scope, path);

        if (result.success && result.data) {
          setDownloadStatus({
            isDownloading: false,
            filename: null,
            error: null,
          });
        } else {
          setDownloadStatus({
            isDownloading: false,
            filename: null,
            error: result.error ?? "Failed to download file",
          });
        }
      } catch (err) {
        setDownloadStatus({
          isDownloading: false,
          filename: null,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [scope],
  );

  // 2. Handle delete click - open modal (TASK-313)
  const handleDeleteClick = useCallback((entry: OpfsFileEntry) => {
    setSelectedEntry(entry);
    setIsModalOpen(true);
  }, []);

  // 3. Handle delete confirmation (TASK-313)
  const handleDeleteConfirm = useCallback(async () => {
    if (!selectedEntry) {
      return;
    }

    setIsDeleting(true);

    try {
      // Call appropriate delete function based on entry type
      if (selectedEntry.type === "file") {
        const result = await databaseService.deleteOpfsFile(
          scope,
          selectedEntry.path,
        );
        if (!result.success) {
          throw new Error(result.error ?? "Failed to delete file");
        }
      } else {
        const result = await databaseService.deleteOpfsDirectory(
          scope,
          selectedEntry.path,
        );
        if (!result.success) {
          throw new Error(result.error ?? "Failed to delete directory");
        }
      }

      refresh();
      // Show success toast
      setToast({
        isVisible: true,
        variant: "success",
        title: "Deleted successfully",
        message: `${selectedEntry.name} has been deleted.`,
        itemName: selectedEntry.name,
      });

      // Close modal
      setIsModalOpen(false);
      setSelectedEntry(null);
    } catch (err) {
      // Show error toast
      setToast({
        isVisible: true,
        variant: "error",
        title: "Delete failed",
        message: err instanceof Error ? err.message : "An error occurred",
        itemName: selectedEntry?.name,
      });
    } finally {
      setIsDeleting(false);
    }
  }, [selectedEntry, scope, refresh]);

  // 4. Handle modal close (TASK-313)
  const handleModalClose = useCallback(() => {
    if (!isDeleting) {
      setIsModalOpen(false);
      setSelectedEntry(null);
    }
  }, [isDeleting]);

  // 5. Handle toast dismiss (TASK-313)
  const handleToastDismiss = useCallback(() => {
    setToast({ ...toast, isVisible: false });
  }, [toast]);

  // 6. Handle toast retry (TASK-313)
  const handleToastRetry = useCallback(() => {
    if (toast.variant === "error") {
      handleDeleteConfirm();
    }
  }, [toast.variant, handleDeleteConfirm]);

  // 10. Handle panel drag (TASK-318: Two-panel layout)
  // 1. ResizeHandle provides delta X from drag operation
  // 2. Apply delta to current width and update state
  const handleDrag = useCallback((deltaX: number) => {
    setLeftPanelWidth((prevWidth) => prevWidth + deltaX);
  }, []);

  return (
    <div className="opfs-browser flex flex-col h-full">
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
        <header className="opfs-heading">
          <FiFolder />
          <code title={scope.directory}>/{scope.directory}/</code>
          <button
            type="button"
            className="db-icon"
            aria-label="Refresh OPFS"
            title="Refresh OPFS"
            onClick={refresh}
          >
            <FiRefreshCw />
          </button>
        </header>

        {/* Download Status */}
        {downloadStatus.isDownloading && (
          <div className="px-5 py-2 bg-emerald-50 border-b border-emerald-200 flex items-center gap-2">
            <div className="animate-spin h-4 w-4 border-2 border-emerald-600 border-t-transparent rounded-full" />
            <span className="text-sm text-emerald-700">
              Downloading {downloadStatus.filename}...
            </span>
          </div>
        )}

        {downloadStatus.error && (
          <div className="px-5 py-2 bg-rose-50 border-b border-rose-200 flex items-center gap-2">
            <FaExclamationTriangle className="text-rose-600" size={16} />
            <span className="text-sm text-rose-700">
              {downloadStatus.error}
            </span>
            <button
              onClick={() =>
                setDownloadStatus({
                  isDownloading: false,
                  filename: null,
                  error: null,
                })
              }
              className="ml-auto text-xs text-rose-600 hover:text-rose-800"
              type="button"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* File Tree (TASK-318: Two-panel layout) */}
        <div className="opfs-body flex flex-1 min-h-0 overflow-hidden relative">
          {/* Left Panel: File Tree */}
          <div
            style={{ width: `${leftPanelWidth}px` }}
            className="opfs-tree relative flex flex-col overflow-hidden border-r"
          >
            <div className="flex-1 overflow-auto py-2">
              <FileTree
                key={revision}
                scope={scope}
                onDownload={handleDownload}
                onDelete={handleDeleteClick}
                onFileSelect={setSelectedFile}
                selectedFile={selectedFile}
              />
            </div>
          </div>

          {/* Divider (TASK-318: ResizeHandle) */}
          <ResizeHandle
            position="right"
            onDrag={handleDrag}
            minWidth={200}
            maxWidth={600}
            currentWidth={leftPanelWidth}
          />

          {/* Right Panel: Preview (TASK-318: FilePreview) */}
          <div className="flex-1 flex flex-col overflow-hidden bg-white">
            <FilePreview
              scope={scope}
              key={selectedFile?.path}
              file={selectedFile}
            />
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal (TASK-313, TASK-324: footer removed) */}
      <DeleteConfirmModal
        isOpen={isModalOpen}
        entry={selectedEntry}
        onConfirm={handleDeleteConfirm}
        onCancel={handleModalClose}
        isDeleting={isDeleting}
      />

      {/* Toast Notification (TASK-313) */}
      <Toast
        isVisible={toast.isVisible}
        variant={toast.variant}
        title={toast.title}
        message={toast.message}
        itemName={toast.itemName}
        onDismiss={handleToastDismiss}
        onRetry={toast.variant === "error" ? handleToastRetry : undefined}
      />
    </div>
  );
};
