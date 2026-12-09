import { useState, type ChangeEvent, type DragEvent } from "react";
import { Button } from "../../components/ui/Button";
import { Icon } from "../../components/ui/Icon";
import { formatFileSize } from "../../utils/formatters";
import { ALLOWED_EXTENSIONS, MAX_FILE_SIZE_MB } from "./validateUploadForm";

// Click-or-drag file picker. It only reports the chosen file; validation is done by the form.

interface FileDropzoneProps {
  file: File | null;
  onChange: (file: File | null) => void;
  error?: string;
}

export function FileDropzone({ file, onChange, error }: FileDropzoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    onChange(event.dataTransfer.files[0] ?? null);
  };

  const handleSelect = (event: ChangeEvent<HTMLInputElement>) => {
    onChange(event.target.files?.[0] ?? null);
    event.target.value = ""; // allows choosing the same file again
  };

  const borderClass = error
    ? "border-red-400 bg-red-50"
    : isDragging
      ? "border-indigo-500 bg-indigo-50"
      : "border-slate-300 bg-white hover:border-indigo-400";

  return (
    <div>
      <label
        htmlFor="document-file"
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed px-6 py-8 text-center transition ${borderClass}`}
      >
        <Icon name="upload" className="h-8 w-8 text-slate-400" />
        <span className="mt-2 text-sm font-medium text-slate-700">Click to choose a file or drag it here</span>
        <span className="mt-1 text-xs text-slate-500">
          {ALLOWED_EXTENSIONS.join(", ")} · up to {MAX_FILE_SIZE_MB} MB
        </span>
        <input
          id="document-file"
          type="file"
          accept={ALLOWED_EXTENSIONS.join(",")}
          onChange={handleSelect}
          className="sr-only"
        />
      </label>

      {file && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <Icon name="document" className="h-5 w-5 shrink-0 text-slate-500" />
            <span className="truncate text-sm text-slate-800">{file.name}</span>
            <span className="shrink-0 text-xs text-slate-500">{formatFileSize(file.size)}</span>
          </div>
          <Button variant="ghost" onClick={() => onChange(null)}>
            Remove
          </Button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
