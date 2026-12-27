export function downloadBlob(file: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = filename;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}
