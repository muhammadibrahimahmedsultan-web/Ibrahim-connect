/**
 * Authentication for Ibrahim Connect (demo phase).
 *
 * Customers: email + password accounts stored in Netlify Database. Passwords are hashed
 * with scrypt and sessions use random bearer tokens (only a SHA-256 hash is stored).
 *
 * Administrators: protected server-side by the ADMIN_PASSWORD environment variable.
 * A successful admin login returns a short-lived HMAC-signed token. Every admin API
 * route verifies that token — customer sessions can never reach admin functions.
 *
 * Future: this module is the single place to swap in a managed identity provider
 * (e.g. Netlify Identity with an "admin" role) once real authentication is approved.
 */
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt } from "drizzle-orm";
import { db, customers, sessions } from "../db/index.js";
import { HttpError } from "./http.js";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const SESSION_DAYS = 30;
const ADMIN_SESSION_HOURS = 8;

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

/* ---------------------------------------------------------------- customers */

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [scheme, saltHex, keyHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(expected, actual);
}

export async function createSession(customerId: number) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    tokenHash: sha256(token),
    customerId,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
  });
  return token;
}

export async function destroySession(req: Request) {
  const token = bearer(req);
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
}

function bearer(req: Request) {
  const h = req.headers.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}

export type Customer = typeof customers.$inferSelect;

export async function optionalCustomer(req: Request): Promise<Customer | null> {
  const token = bearer(req);
  if (!token || token.startsWith("adm.")) return null;
  const rows = await db
    .select({ customer: customers })
    .from(sessions)
    .innerJoin(customers, eq(sessions.customerId, customers.id))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const c = rows[0]?.customer ?? null;
  if (c && c.status !== "active") throw new HttpError(403, "This account is suspended. Please contact support.");
  return c;
}

export async function requireCustomer(req: Request): Promise<Customer> {
  const c = await optionalCustomer(req);
  if (!c) throw new HttpError(401, "Please log in to continue.");
  return c;
}

export function publicCustomer(c: Customer) {
  return {
    id: c.id,
    fullName: c.fullName,
    email: c.email,
    phone: c.phone,
    location: c.location,
    status: c.status,
    createdAt: c.createdAt,
  };
}

/* ------------------------------------------------------------ administrators */

function adminKey() {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || pw.length < 8) return null;
  return createHash("sha256").update(`ibrahim-connect-admin-v1:${pw}`).digest();
}

export const adminConfigured = () => adminKey() !== null;

export function adminLogin(password: string) {
  const key = adminKey();
  if (!key) throw new HttpError(503, "Administrator access has not been configured for this site yet.");
  const expected = createHash("sha256").update(process.env.ADMIN_PASSWORD!).digest();
  const given = createHash("sha256").update(password).digest();
  if (!timingSafeEqual(expected, given)) throw new HttpError(401, "Incorrect administrator password.");
  const exp = Date.now() + ADMIN_SESSION_HOURS * 3_600_000;
  const payload = `admin.${exp}`;
  const sig = createHmac("sha256", key).update(payload).digest("base64url");
  return { token: `adm.${exp}.${sig}`, expiresAt: new Date(exp).toISOString() };
}

export function requireAdmin(req: Request) {
  const key = adminKey();
  if (!key) throw new HttpError(503, "Administrator access has not been configured for this site yet.");
  const token = bearer(req);
  const [prefix, expStr, sig] = token.split(".");
  const exp = Number(expStr);
  if (prefix !== "adm" || !sig || !Number.isFinite(exp)) throw new HttpError(401, "Administrator login required.");
  const expected = createHmac("sha256", key).update(`admin.${exp}`).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new HttpError(401, "Administrator login required.");
  }
  if (exp < Date.now()) throw new HttpError(401, "Administrator session expired. Please log in again.");
}
