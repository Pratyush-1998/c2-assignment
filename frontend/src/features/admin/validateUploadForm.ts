import type { Department } from "../../types/document";

// Pure functions (no React) so they are easy to test.
// This is only for a good user experience. The backend must validate again.

export const MAX_FILE_SIZE_MB = 10;
export const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt", ".md"];

export interface UploadFormValues {
  title: string;
  department: Department | "";
  version: string;
  description: string;
  changeNotes: string;
  teamAccess: Department[];
}

export type UploadFormErrors = Partial<
  Record<"title" | "department" | "version" | "teamAccess" | "file", string>
>;

export function validateFile(file: File | null): string | undefined {
  if (!file) return "Please choose a file to upload.";

  const lowerName = file.name.toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((extension) => lowerName.endsWith(extension))) {
    return `Unsupported file type. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}`;
  }

  if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
    return `File is too large. Maximum size is ${MAX_FILE_SIZE_MB} MB.`;
  }

  return undefined;
}

export function validateUploadForm(values: UploadFormValues, file: File | null): UploadFormErrors {
  const errors: UploadFormErrors = {};

  if (values.title.trim() === "") errors.title = "Document title is required.";
  if (values.department === "") errors.department = "Please select the owning department.";
  if (!/^\d+\.\d+(\.\d+)?$/.test(values.version.trim())) {
    errors.version = "Use a version like 1.0 or 2.3.1.";
  }
  if (values.teamAccess.length === 0) errors.teamAccess = "Select at least one team.";

  const fileError = validateFile(file);
  if (fileError) errors.file = fileError;

  return errors;
}
