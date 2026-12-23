// User administration (admins only), as Hivora Panel auth/users.py. Never zero active admin.
import { db } from "./db";
import { clearTotp, getUser, hashPassword, passwordProblem, revokeSessions, type Role, type UserRow } from "./auth";

const USERNAME = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const ROLES: Role[] = ["viewer", "operator", "admin"];

export class UserError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

/** Listed to admins: never the hash, seed or recovery codes. */
export function userOut(u: UserRow) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    email: u.email,
    role: u.role,
    disabled: !!u.disabled,
    mustChangePassword: !!u.must_change_password,
    totpEnabled: !!u.totp_enabled,
    sso: !!u.oidc_subject,
    createdAt: u.created_at,
    lastLoginAt: u.last_login_at,
  };
}

export const listUsers = () => (db().prepare("SELECT * FROM user ORDER BY username").all() as unknown as UserRow[]).map(userOut);

function found(id: number): UserRow {
  const u = getUser(id);
  if (!u) throw new UserError(404, "user_not_found", "user not found");
  return u;
}

function ensureOtherAdmin(userId: number) {
  const { n } = db()
    .prepare("SELECT COUNT(*) AS n FROM user WHERE role = 'admin' AND disabled = 0 AND id != ?")
    .get(userId) as { n: number };
  if (!n) throw new UserError(409, "last_admin", "at least one active admin is required");
}

function checkPassword(password: string, username: string) {
  const problem = passwordProblem(password, username);
  if (problem) throw new UserError(400, problem, "password too weak");
}

/** The account must change `temporary` at first login. */
export async function createUser(usernameIn: string, role: string, temporary: string, email?: string) {
  const username = usernameIn.trim().toLowerCase();
  if (!USERNAME.test(username)) throw new UserError(400, "invalid_username", "invalid username");
  if (!ROLES.includes(role as Role)) throw new UserError(400, "invalid_role", "invalid role");
  checkPassword(temporary, username);
  if (db().prepare("SELECT 1 FROM user WHERE username = ?").get(username)) {
    throw new UserError(409, "username_taken", "username already taken");
  }
  const mail = email?.trim() || null;
  if (mail && db().prepare("SELECT 1 FROM user WHERE email = ?").get(mail)) throw new UserError(409, "email_taken", "email already used by an account");
  const info = db()
    .prepare("INSERT INTO user (username, email, password_hash, role, must_change_password, created_at) VALUES (?, ?, ?, ?, 1, ?)")
    .run(username, mail, hashPassword(temporary), role, Date.now());
  return userOut(found(Number(info.lastInsertRowid)));
}

export function updateUser(id: number, { role, disabled }: { role?: string; disabled?: boolean }) {
  const u = found(id);
  if (role !== undefined && !ROLES.includes(role as Role)) throw new UserError(400, "invalid_role", "invalid role");
  const newRole = (role ?? u.role) as Role;
  const newDisabled = disabled ?? !!u.disabled;
  if (u.role === "admin" && !u.disabled && (newRole !== "admin" || newDisabled)) ensureOtherAdmin(u.id);
  db().prepare("UPDATE user SET role = ?, disabled = ? WHERE id = ?").run(newRole, newDisabled ? 1 : 0, id);
  if (newDisabled) revokeSessions(id);
  return userOut(found(id));
}

export async function resetPassword(id: number, temporary: string) {
  const u = found(id);
  checkPassword(temporary, u.username);
  db().prepare("UPDATE user SET password_hash = ?, must_change_password = 1 WHERE id = ?").run(hashPassword(temporary), id);
  revokeSessions(id);
}

/** Lost phone: TOTP off; sessions end so a stolen one cannot enroll a new seed. */
export function resetTotp(id: number) {
  found(id);
  clearTotp(id);
  revokeSessions(id);
}

export function deleteUser(id: number, actingId: number) {
  if (id === actingId) throw new UserError(409, "self_delete", "you cannot delete your own account");
  const u = found(id);
  if (u.role === "admin" && !u.disabled) ensureOtherAdmin(u.id);
  db().prepare("DELETE FROM user WHERE id = ?").run(id);
}
