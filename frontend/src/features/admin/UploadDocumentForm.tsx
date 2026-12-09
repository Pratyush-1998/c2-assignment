import { useState, type FormEvent } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { FormField } from "../../components/ui/FormField";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Spinner } from "../../components/ui/Spinner";
import { Textarea } from "../../components/ui/Textarea";
import { uploadDocument } from "../../services/documentService";
import { DEPARTMENTS, type Department } from "../../types/document";
import { FileDropzone } from "./FileDropzone";
import {
  validateUploadForm,
  type UploadFormErrors,
  type UploadFormValues,
} from "./validateUploadForm";

const emptyValues: UploadFormValues = {
  title: "",
  department: "",
  version: "1.0",
  description: "",
  changeNotes: "",
  teamAccess: [],
};

export function UploadDocumentForm() {
  const [values, setValues] = useState<UploadFormValues>(emptyValues);
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<UploadFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Updates a single field and keeps the others unchanged.
  const setField = <K extends keyof UploadFormValues>(key: K, value: UploadFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const toggleTeam = (team: Department) => {
    setField(
      "teamAccess",
      values.teamAccess.includes(team)
        ? values.teamAccess.filter((item) => item !== team)
        : [...values.teamAccess, team],
    );
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSuccessMessage(null);
    setSubmitError(null);

    const validationErrors = validateUploadForm(values, file);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0 || !file || values.department === "") return;

    setIsSubmitting(true);
    try {
      const created = await uploadDocument({
        title: values.title.trim(),
        department: values.department,
        version: values.version.trim(),
        description: values.description.trim(),
        changeNotes: values.changeNotes.trim(),
        teamAccess: values.teamAccess,
        file,
      });
      setSuccessMessage(`"${created.name}" (v${created.version}) was uploaded. This is mock data for now.`);
      setValues(emptyValues);
      setFile(null);
    } catch {
      setSubmitError("Upload failed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {successMessage && <Alert variant="success">{successMessage}</Alert>}
      {submitError && <Alert variant="error">{submitError}</Alert>}

      <Card title="1. Upload document" description="PDF, Word, text or Markdown files">
        <FileDropzone file={file} onChange={setFile} error={errors.file} />
      </Card>

      <Card title="2. Document details">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FormField label="Document title" htmlFor="title" required error={errors.title}>
              <Input
                id="title"
                value={values.title}
                onChange={(e) => setField("title", e.target.value)}
                hasError={!!errors.title}
                placeholder="e.g. Employee Leave Policy"
              />
            </FormField>
          </div>

          <FormField label="Owning department" htmlFor="department" required error={errors.department}>
            <Select
              id="department"
              value={values.department}
              onChange={(e) => setField("department", e.target.value as Department | "")}
              hasError={!!errors.department}
            >
              <option value="">Select department...</option>
              {DEPARTMENTS.map((department) => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Version" htmlFor="version" required error={errors.version} hint="Example: 1.0 or 2.3.1">
            <Input
              id="version"
              value={values.version}
              onChange={(e) => setField("version", e.target.value)}
              hasError={!!errors.version}
            />
          </FormField>

          <div className="sm:col-span-2">
            <FormField label="Description" htmlFor="description">
              <Textarea
                id="description"
                rows={3}
                value={values.description}
                onChange={(e) => setField("description", e.target.value)}
                placeholder="What is this document about?"
              />
            </FormField>
          </div>

          <div className="sm:col-span-2">
            <FormField label="Change notes" htmlFor="changeNotes" hint="What changed since the previous version?">
              <Textarea
                id="changeNotes"
                rows={2}
                value={values.changeNotes}
                onChange={(e) => setField("changeNotes", e.target.value)}
              />
            </FormField>
          </div>
        </div>
      </Card>

      <Card title="3. Team access" description="Only these teams can search this document">
        <fieldset>
          <legend className="sr-only">Teams with access</legend>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {DEPARTMENTS.map((team) => (
              <label key={team} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={values.teamAccess.includes(team)}
                  onChange={() => toggleTeam(team)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                {team}
              </label>
            ))}
          </div>
          {errors.teamAccess && (
            <p role="alert" className="mt-2 text-xs text-red-600">
              {errors.teamAccess}
            </p>
          )}
        </fieldset>
      </Card>

      <div className="flex items-center justify-end gap-3">
        {isSubmitting && <Spinner label="Uploading..." />}
        <Button type="submit" disabled={isSubmitting}>
          Upload document
        </Button>
      </div>
    </form>
  );
}
