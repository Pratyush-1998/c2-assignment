import { describe, expect, it } from "vitest";
import {
  validateUploadForm,
  type UploadFormValues,
} from "../src/features/admin/validateUploadForm";

const validValues: UploadFormValues = {
  title: "Leave Policy",
  department: "Human Resources",
  version: "1.0",
  description: "",
  changeNotes: "",
  teamAccess: ["Engineering"],
};

const validFile = new File(["hello"], "policy.pdf", { type: "application/pdf" });

describe("validateUploadForm", () => {
  it("accepts a complete form", () => {
    expect(validateUploadForm(validValues, validFile)).toEqual({});
  });

  it("reports every missing required field", () => {
    const errors = validateUploadForm(
      { ...validValues, title: " ", department: "", version: "abc", teamAccess: [] },
      null,
    );

    expect(Object.keys(errors).sort()).toEqual(["department", "file", "teamAccess", "title", "version"]);
  });

  it("rejects unsupported file types", () => {
    const errors = validateUploadForm(validValues, new File(["x"], "malware.exe"));
    expect(errors.file).toContain("Unsupported file type");
  });

  it("rejects files larger than 10 MB", () => {
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf");
    expect(validateUploadForm(validValues, big).file).toContain("too large");
  });
});
