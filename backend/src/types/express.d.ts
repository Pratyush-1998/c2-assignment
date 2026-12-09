import type { AuthContext } from "../middleware/authenticate.js";

// Teaches TypeScript that Express requests can have an `auth` property.
// It is set by the authenticate middleware, so it is optional (public routes don't have it).

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
