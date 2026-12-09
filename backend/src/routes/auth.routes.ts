import { Router } from "express";
import { login, logout, me, parseLoginBody } from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/authenticate.js";

export const authRouter = Router();

authRouter.post("/login", (req, res, next) => {
  try {
    parseLoginBody(req.body);
    login(req, res);
  } catch (error) {
    next(error);
  }
});

authRouter.get("/me", authenticate, me);
authRouter.post("/logout", authenticate, logout);