import { FiDatabase } from "react-icons/fi";
import type { OpfsScope } from "../../services/databaseService";

export const EmptyPreview = ({ scope }: { scope: OpfsScope }) => (
  <div className="opfs-note">
    <FiDatabase size={24} />
    <strong>Current data</strong>
    <code>{scope.activeFile}</code>
    <span>This file holds your tables and rows.</span>
    <span>
      <code>{scope.metadataFile}</code> tracks versions and migration locks.
    </span>
  </div>
);
