export type UserRole = "viewer" | "operator" | "admin";

/** The signed-in account (GET /api/auth/me). */
export interface Me {
  id: number;
  username: string;
  /** Chosen by the account; null: show the username. */
  displayName: string | null;
  email: string | null;
  role: UserRole;
  mustChangePassword: boolean;
  totpEnabled: boolean;
  /** Public hub: TOTP mandatory for every account. */
  totpRequired: boolean;
  csrfToken: string;
}

/** An account, as listed to admins (GET /api/users). */
export interface HubUser {
  id: number;
  username: string;
  displayName: string | null;
  email: string | null;
  role: UserRole;
  disabled: boolean;
  mustChangePassword: boolean;
  totpEnabled: boolean;
  sso: boolean;
  createdAt: number;
  lastLoginAt: number | null;
}

export interface SessionInfo {
  id: number;
  userAgent: string | null;
  createdAt: number;
  lastSeenAt: number;
  current: boolean;
}
