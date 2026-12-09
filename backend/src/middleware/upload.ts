import multer from "multer";
import { HttpError } from "../utils/errors.js";

// Handles multipart/form-data file uploads. The file is kept in memory (never written to disk),
// is limited in size, and only .pdf / .txt names are accepted.
// The parser later checks the real content too (e.g. that a ".pdf" really is a PDF).
//
// Order matters: this runs AFTER `authenticate`, so anonymous callers cannot upload anything.

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const uploadSingleDocument = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 10, fieldSize: 1024 },
  fileFilter: (_req, file, callback) => {
    const name = file.originalname.toLowerCase();
    if (name.endsWith(".pdf") || name.endsWith(".txt")) {
      callback(null, true);
    } else {
      callback(new HttpError(400, "Unsupported file type. Only PDF and TXT files are allowed."));
    }
  },
}).single("file");
