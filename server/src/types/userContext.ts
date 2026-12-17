import type { Role } from "../enums/role.enum.js";

/** The authenticated caller, as loaded from the database on every request. */
export interface UserContext {
  id: string;
  username: string;
  role: Role;
}
