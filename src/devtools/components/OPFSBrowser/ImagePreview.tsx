import type { OpfsFileEntry } from "@/devtools/services/databaseService";

export const ImagePreview = ({
  file,
  content,
}: {
  file: OpfsFileEntry;
  content: string;
  metadata: { size: number };
}) => (
  <div className="flex flex-1 min-h-0 items-center justify-center p-4">
    {content.startsWith("data:") && (
      <img
        src={content}
        alt={file.name}
        className="max-w-full max-h-full object-contain"
      />
    )}
  </div>
);
