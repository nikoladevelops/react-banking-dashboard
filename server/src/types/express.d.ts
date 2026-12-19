import type { UserContext } from "./userContext.js";

declare global {
  namespace Express {
    interface Request {
      /** Set by the `protect` / `adminProtect` middleware. */
      user?: UserContext;
    }
  }
}

export {};
