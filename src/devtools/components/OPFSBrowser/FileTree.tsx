import { useId, useState, type KeyboardEvent } from "react";
import {
  FiChevronDown,
  FiChevronRight,
  FiDatabase,
  FiDownload,
  FiEye,
  FiFileText,
  FiFolder,
  FiTrash2,
} from "react-icons/fi";
import { useInspectedWindowRequest } from "../../hooks/useInspectedWindowRequest";
import {
  getOpfsFiles,
  type OpfsFileEntry,
  type OpfsScope,
} from "../../services/databaseService";
import { canDelete, fileCount, fileRole, isSQLite, sortedFiles } from "./files";

type TreeProps = {
  scope: OpfsScope;
  onDownload: (entry: OpfsFileEntry) => void;
  onDelete: (entry: OpfsFileEntry) => void;
  onPreview: (entry: OpfsFileEntry) => void;
  downloading?: string;
};

function FileRow({
  entry,
  scope,
  onPreview,
  onDownload,
  onDelete,
  downloading,
}: TreeProps & { entry: OpfsFileEntry }) {
  const role = fileRole(entry, scope);
  const label = "Preview " + entry.name;
  const sqlite = isSQLite(entry.name);
  return (
    <div className="opfs-row opfs-file" data-role={role}>
      <button
        className="opfs-name"
        title={entry.path}
        onClick={() => onPreview(entry)}
      >
        {sqlite && role !== "System" ? <FiDatabase /> : <FiFileText />}
        <span>{entry.name}</span>
      </button>
      <span>{role && <span className="opfs-role">{role}</span>}</span>
      <span className="opfs-size">{entry.sizeFormatted}</span>
      <div className="opfs-actions">
        <button
          title={label}
          aria-label={label}
          onClick={() => onPreview(entry)}
        >
          <FiEye />
        </button>
        <button
          title={"Download " + entry.name}
          aria-label={"Download " + entry.name}
          disabled={!!downloading}
          onClick={() => onDownload(entry)}
        >
          <FiDownload />
        </button>
        {canDelete(entry) && (
          <button
            title={"Delete " + entry.name}
            aria-label={"Delete " + entry.name}
            onClick={() => onDelete(entry)}
          >
            <FiTrash2 />
          </button>
        )}
      </div>
    </div>
  );
}

function Folder(props: TreeProps & { directory?: OpfsFileEntry }) {
  const branchId = useId();
  const { scope, directory } = props;
  const path = directory?.path ?? scope.directory;
  const [expanded, setExpanded] = useState(
    !directory
      || (scope.directory + "/" + scope.activeFile).startsWith(path + "/"),
  );
  const { data, error, isLoading, reload } = useInspectedWindowRequest(
    () => getOpfsFiles(scope, path),
    [scope.target.instanceId, path],
    [] as OpfsFileEntry[],
    { enabled: expanded },
  );
  const count =
    expanded && !isLoading && !error
      ? data.reduce(
          (sum, entry) =>
            sum + (entry.type === "file" ? 1 : (entry.itemCount?.files ?? 0)),
          0,
        )
      : directory?.itemCount?.files;
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      setExpanded(event.key === "ArrowRight");
    }
  };
  return (
    <div className="opfs-folder">
      <button
        className="opfs-row opfs-name"
        aria-expanded={expanded}
        aria-controls={expanded ? branchId : undefined}
        title={path}
        onKeyDown={onKeyDown}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <FiChevronDown /> : <FiChevronRight />}
        <FiFolder />
        <span>{directory?.name ?? scope.directory}</span>
        {count !== undefined && <small>{fileCount(count)}</small>}
      </button>
      {expanded && (
        <div className="opfs-branch" id={branchId}>
          {error ? (
            <div role="alert" className="opfs-row">
              {error} <button onClick={reload}>Retry</button>
            </div>
          ) : isLoading ? (
            <div role="status" className="opfs-row">
              Reading files…
            </div>
          ) : !data.length ? (
            <div className="opfs-row">Empty folder</div>
          ) : (
            sortedFiles(data, scope).map((entry) =>
              entry.type === "directory" ? (
                <Folder {...props} key={entry.path} directory={entry} />
              ) : (
                <FileRow {...props} key={entry.path} entry={entry} />
              ),
            )
          )}
        </div>
      )}
    </div>
  );
}

export const FileTree = (props: TreeProps) => (
  <div className="opfs-tree">
    <div className="opfs-row opfs-columns" aria-hidden="true">
      <span>Name</span>
      <span>Role</span>
      <span className="opfs-size">Size</span>
      <span>Actions</span>
    </div>
    <Folder {...props} />
  </div>
);
