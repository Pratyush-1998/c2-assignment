import { Router } from "express";
import { searchKnowledge, uploadDocument } from "../controllers/rag.controller.js";
import { uploadSingleDocument } from "../middleware/upload.js";

// Mounted behind the authenticate middleware (see routes/index.ts).

export const ragRouter = Router();

ragRouter.post("/documents", uploadSingleDocument, uploadDocument);
ragRouter.post("/search", searchKnowledge);
