import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  FiDatabase,
  FiDownload,
  FiFileText,
  FiLock,
  FiX,
} from "react-icons/fi";
import {
  downloadOpfsFile,
  type OpfsScope,
} from "../../services/databaseService";
import "./preview.css";

export type PreviewProps = {
  scope: OpfsScope;
  path: string;
  onClose: () => void;
};

export function PreviewDialog({
  scope,
  path,
  onClose,
  children,
  sqlite,
}: PreviewProps & { children: ReactNode; sqlite?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const title = useId();
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const parts = path.split("/");
  const filename = parts.pop();
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    close.current?.focus({ preventScroll: true });
    return () => node.close();
  }, []);
  async function download() {
    setDownloading(true);
    setError("");
    try {
      const result = await downloadOpfsFile(scope, path);
      if (!result.success) {
        throw new Error(result.error || "Download failed.");
      }
    } catch (failure) {
      setError(String(failure));
    } finally {
      setDownloading(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="snapshot-dialog"
      aria-labelledby={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="snapshot-body">
        <header className="snapshot-title">
          {sqlite ? <FiDatabase /> : <FiFileText />}
          <span className="snapshot-path">{parts.join(" / ")} /</span>
          <strong id={title} title={path}>
            {filename}
          </strong>
          <span className="snapshot-lock">
            <FiLock />
            Read only
          </span>
          <button
            className="snapshot-download"
            disabled={downloading}
            onClick={download}
            aria-label={"Download " + filename}
            title={"Download " + filename}
          >
            <FiDownload />
            <span>{downloading ? "Downloading…" : "Download"}</span>
          </button>
          <button
            ref={close}
            aria-label="Close preview"
            title="Close preview (Esc)"
            onClick={onClose}
          >
            <FiX />
          </button>
        </header>
        {error && (
          <p className="snapshot-status" role="alert">
            {error}
          </p>
        )}
        {children}
      </div>
    </dialog>
  );
}
