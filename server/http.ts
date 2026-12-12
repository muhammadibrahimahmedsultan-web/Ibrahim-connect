/** Small HTTP helpers shared by every API route. */

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

export async function readBody<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    const body = await req.json();
    if (body && typeof body === "object") return body as T;
  } catch {
    /* fall through */
  }
  throw new HttpError(400, "Request body must be valid JSON.");
}

/* ------------------------------------------------------------- validation */

export function str(value: unknown, field: string, { min = 1, max = 200, optional = false } = {}): string {
  const v = typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
  if (!v && optional) return "";
  if (v.length < min) throw new HttpError(400, `${field} is required.`);
  if (v.length > max) throw new HttpError(400, `${field} must be at most ${max} characters.`);
  return v;
}

export function int(value: unknown, field: string, { min = 0, max = 1_000_000_000 } = {}): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) throw new HttpError(400, `${field} must be a number.`);
  const r = Math.round(n);
  if (r < min || r > max) throw new HttpError(400, `${field} must be between ${min} and ${max}.`);
  return r;
}

export function oneOf<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
  throw new HttpError(400, `${field} must be one of: ${allowed.join(", ")}.`);
}

/** Nigerian mobile number: 11 digits starting with 0, or +234 / 234 followed by 10 digits. */
export function nigerianPhone(value: unknown, field = "Phone number"): string {
  const raw = String(value ?? "").replace(/[\s-]/g, "");
  let local = raw;
  if (/^\+?234\d{10}$/.test(raw)) local = "0" + raw.replace(/^\+?234/, "");
  if (!/^0[789][01]\d{8}$/.test(local)) {
    throw new HttpError(400, `${field} must be a valid 11-digit Nigerian mobile number (e.g. 08031234567).`);
  }
  return local;
}

export function email(value: unknown): string {
  const v = str(value, "Email", { max: 160 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) throw new HttpError(400, "Please enter a valid email address.");
  return v;
}

/** Naira (may contain decimals) → integer kobo. */
export const nairaToKobo = (value: unknown, field: string) =>
  int(Number(value) * 100, field, { min: 0, max: 100_000_000_00 });

/** Percent (e.g. 2.5) → integer basis points (250). */
export const percentToBp = (value: unknown, field: string) => int(Number(value) * 100, field, { min: 0, max: 10_000 });

export const CATEGORIES = ["daily", "weekly", "monthly"] as const;
export const INCOME_MODELS = ["margin", "commission"] as const;
export const TX_STATUSES = ["pending", "successful", "failed", "cancelled"] as const;
export const SUPPLIER_STATUSES = ["prospect", "in_discussion", "agreement_signed", "paused", "ended"] as const;
export const TICKET_STATUSES = ["open", "in_progress", "resolved"] as const;
