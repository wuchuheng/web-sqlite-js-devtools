import { FiFileText } from "react-icons/fi";

export const EmptyPreview = () => (
  <div className="opfs-note">
    <FiFileText size={24} />
    <span>Select a file to preview its contents.</span>
  </div>
);
