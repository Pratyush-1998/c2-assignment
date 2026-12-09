import { Router } from "express";
import { getDocument, listDocuments, searchDocuments } from "../controllers/document.controller.js";

// Mounted behind the authenticate middleware (see routes/index.ts).

export const documentRouter = Router();

documentRouter.get("/", listDocuments);
documentRouter.post("/search", searchDocuments);
documentRouter.get("/:id", getDocument);
