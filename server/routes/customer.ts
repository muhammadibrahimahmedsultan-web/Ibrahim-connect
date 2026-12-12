/** Public + customer API routes (no administrative capabilities here). */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  db,
  customers,
  networks,
  packages,
  transactions,
  notifications,
  supportTickets,
} from "../../db/index.js";
import {
  createSession,
  destroySession,
  hashPassword,
  optionalCustomer,
  publicCustomer,
  requireCustomer,
  verifyPassword,
  adminConfigured,
} from "../auth.js";
import { computeIncome, demoReference } from "../finance.js";
import { HttpError, email, int, json, nigerianPhone, readBody, str } from "../http.js";
import type { Router } from "../router.js";

/** Columns customers are allowed to see — never supplier cost or income data. */
const publicOrder = {
  reference: transactions.reference,
  networkCode: transactions.networkCode,
  networkName: transactions.networkName,
  category: transactions.category,
  dataAmount: transactions.dataAmount,
  validity: transactions.validity,
  phone: transactions.phone,
  amountKobo: transactions.amountKobo,
  status: transactions.status,
  statusNote: transactions.statusNote,
  isDemo: transactions.isDemo,
  createdAt: transactions.createdAt,
  updatedAt: transactions.updatedAt,
};

export async function notify(customerId: number, title: string, body: string, kind = "info") {
  await db.insert(notifications).values({ customerId, title, body, kind });
}

export function registerCustomerRoutes(r: Router) {
  r.add("GET", "/api/status", () =>
    json({ mode: "demo", adminConfigured: adminConfigured(), paymentsEnabled: false, supplierApisEnabled: false }),
  );

  /* ------------------------------------------------------------ catalogue */
  r.add("GET", "/api/catalog", async () => {
    const nets = await db.select().from(networks).where(eq(networks.active, true)).orderBy(asc(networks.sortOrder));
    const pkgs = await db
      .select({
        id: packages.id,
        networkId: packages.networkId,
        category: packages.category,
        dataAmount: packages.dataAmount,
        validity: packages.validity,
        sellingPriceKobo: packages.sellingPriceKobo,
        isDemoPrice: packages.isDemoPrice,
      })
      .from(packages)
      .innerJoin(networks, eq(packages.networkId, networks.id))
      .where(and(eq(packages.available, true), eq(networks.active, true)))
      .orderBy(asc(packages.sortOrder), asc(packages.sellingPriceKobo));
    return json({
      networks: nets.map((n) => ({ id: n.id, code: n.code, name: n.name, brandColor: n.brandColor })),
      packages: pkgs,
    });
  });

  /* ------------------------------------------------------------------ auth */
  r.add("POST", "/api/auth/register", async (req) => {
    const b = await readBody(req);
    const fullName = str(b.fullName, "Full name", { min: 2, max: 80 });
    const mail = email(b.email);
    const phone = nigerianPhone(b.phone);
    const password = str(b.password, "Password", { min: 8, max: 128 });
    const existing = await db.select({ id: customers.id }).from(customers).where(eq(customers.email, mail)).limit(1);
    if (existing.length) throw new HttpError(409, "An account with this email already exists. Please log in.");
    const [c] = await db
      .insert(customers)
      .values({
        fullName,
        email: mail,
        phone,
        passwordHash: await hashPassword(password),
        location: str(b.location, "Location", { optional: true, max: 80 }) || "Jimeta–Yola, Adamawa",
      })
      .returning();
    await notify(
      c.id,
      "Welcome to Ibrahim Connect",
      "Your demo account is ready. Explore MTN, Airtel, Glo and 9mobile data packages. All purchases are demonstrations — no money is charged and no data is delivered.",
      "account",
    );
    return json({ token: await createSession(c.id), customer: publicCustomer(c) }, 201);
  });

  r.add("POST", "/api/auth/login", async (req) => {
    const b = await readBody(req);
    const mail = email(b.email);
    const password = str(b.password, "Password", { max: 128 });
    const [c] = await db.select().from(customers).where(eq(customers.email, mail)).limit(1);
    if (!c || !(await verifyPassword(password, c.passwordHash))) {
      throw new HttpError(401, "Incorrect email or password.");
    }
    if (c.status !== "active") throw new HttpError(403, "This account is suspended. Please contact support.");
    return json({ token: await createSession(c.id), customer: publicCustomer(c) });
  });

  r.add("POST", "/api/auth/logout", async (req) => {
    await destroySession(req);
    return json({ ok: true });
  });

  /* --------------------------------------------------------------- profile */
  r.add("GET", "/api/me", async (req) => {
    const c = await requireCustomer(req);
    const [stats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        pending: sql<number>`count(*) filter (where ${transactions.status} = 'pending')::int`,
        successful: sql<number>`count(*) filter (where ${transactions.status} = 'successful')::int`,
      })
      .from(transactions)
      .where(eq(transactions.customerId, c.id));
    const [unread] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.customerId, c.id), eq(notifications.read, false)));
    return json({ customer: publicCustomer(c), stats, unreadNotifications: unread?.n ?? 0 });
  });

  r.add("PATCH", "/api/me", async (req) => {
    const c = await requireCustomer(req);
    const b = await readBody(req);
    const [u] = await db
      .update(customers)
      .set({
        fullName: str(b.fullName, "Full name", { min: 2, max: 80 }),
        phone: nigerianPhone(b.phone),
        location: str(b.location, "Location", { max: 80 }),
      })
      .where(eq(customers.id, c.id))
      .returning();
    return json({ customer: publicCustomer(u) });
  });

  r.add("POST", "/api/me/password", async (req) => {
    const c = await requireCustomer(req);
    const b = await readBody(req);
    if (!(await verifyPassword(str(b.currentPassword, "Current password"), c.passwordHash))) {
      throw new HttpError(400, "Your current password is incorrect.");
    }
    const next = str(b.newPassword, "New password", { min: 8, max: 128 });
    await db.update(customers).set({ passwordHash: await hashPassword(next) }).where(eq(customers.id, c.id));
    return json({ ok: true });
  });

  /* ---------------------------------------------------------------- orders */
  r.add("GET", "/api/orders", async (req) => {
    const c = await requireCustomer(req);
    const rows = await db
      .select(publicOrder)
      .from(transactions)
      .where(eq(transactions.customerId, c.id))
      .orderBy(desc(transactions.createdAt))
      .limit(200);
    return json({ orders: rows });
  });

  r.add("POST", "/api/orders", async (req) => {
    const c = await requireCustomer(req);
    const b = await readBody(req);
    const packageId = int(b.packageId, "Package", { min: 1 });
    const phone = nigerianPhone(b.phone, "Recipient phone number");
    if (b.demoAcknowledged !== true) {
      throw new HttpError(400, "Please confirm that you understand this is a demonstration purchase.");
    }
    const [row] = await db
      .select({ p: packages, n: networks })
      .from(packages)
      .innerJoin(networks, eq(packages.networkId, networks.id))
      .where(eq(packages.id, packageId))
      .limit(1);
    if (!row || !row.p.available || !row.n.active) {
      throw new HttpError(409, "This package is no longer available. Please choose another package.");
    }
    const { p, n } = row;
    const income = computeIncome(p);
    const [tx] = await db
      .insert(transactions)
      .values({
        reference: demoReference(),
        customerId: c.id,
        packageId: p.id,
        networkCode: n.code,
        networkName: n.name,
        category: p.category,
        dataAmount: p.dataAmount,
        validity: p.validity,
        phone,
        amountKobo: p.sellingPriceKobo,
        supplierCostKobo: p.supplierCostKobo,
        commissionRateBp: p.incomeModel === "commission" ? p.commissionRateBp : 0,
        ...income,
        status: "pending",
        statusNote: "Demo order received. No payment was collected and no data will be delivered.",
        isDemo: true,
      })
      .returning(publicOrder);
    await notify(
      c.id,
      `Demo order ${tx.reference} received`,
      `${n.name} ${p.dataAmount} (${p.validity}) for ${phone} is pending. This is a demonstration — no money was taken and no data will be sent.`,
      "order",
    );
    return json({ order: tx }, 201);
  });

  r.add("GET", "/api/orders/:ref", async (req, { ref }) => {
    const c = await requireCustomer(req);
    const [o] = await db
      .select(publicOrder)
      .from(transactions)
      .where(and(eq(transactions.reference, ref), eq(transactions.customerId, c.id)))
      .limit(1);
    if (!o) throw new HttpError(404, "Order not found.");
    return json({ order: o });
  });

  r.add("POST", "/api/orders/:ref/cancel", async (req, { ref }) => {
    const c = await requireCustomer(req);
    const [o] = await db
      .update(transactions)
      .set({ status: "cancelled", statusNote: "Cancelled by customer.", updatedAt: new Date() })
      .where(
        and(eq(transactions.reference, ref), eq(transactions.customerId, c.id), eq(transactions.status, "pending")),
      )
      .returning(publicOrder);
    if (!o) throw new HttpError(409, "Only pending orders can be cancelled.");
    await notify(c.id, `Demo order ${ref} cancelled`, "You cancelled this demonstration order.", "order");
    return json({ order: o });
  });

  /* --------------------------------------------------------- notifications */
  r.add("GET", "/api/notifications", async (req) => {
    const c = await requireCustomer(req);
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.customerId, c.id))
      .orderBy(desc(notifications.createdAt))
      .limit(100);
    return json({ notifications: rows });
  });

  r.add("POST", "/api/notifications/read-all", async (req) => {
    const c = await requireCustomer(req);
    await db.update(notifications).set({ read: true }).where(eq(notifications.customerId, c.id));
    return json({ ok: true });
  });

  r.add("POST", "/api/notifications/:id/read", async (req, { id }) => {
    const c = await requireCustomer(req);
    await db
      .update(notifications)
      .set({ read: true })
      .where(and(eq(notifications.id, int(id, "id")), eq(notifications.customerId, c.id)));
    return json({ ok: true });
  });

  /* --------------------------------------------------------------- support */
  r.add("GET", "/api/support", async (req) => {
    const c = await requireCustomer(req);
    const rows = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.customerId, c.id))
      .orderBy(desc(supportTickets.createdAt));
    return json({ tickets: rows });
  });

  r.add("POST", "/api/support", async (req) => {
    const c = await optionalCustomer(req);
    const b = await readBody(req);
    const [t] = await db
      .insert(supportTickets)
      .values({
        customerId: c?.id ?? null,
        name: c ? c.fullName : str(b.name, "Name", { min: 2, max: 80 }),
        contact: c ? c.email : str(b.contact, "Phone or email", { min: 5, max: 160 }),
        subject: str(b.subject, "Subject", { min: 3, max: 120 }),
        message: str(b.message, "Message", { min: 10, max: 2000 }),
        orderReference: str(b.orderReference, "Order reference", { optional: true, max: 40 }),
      })
      .returning();
    if (c) {
      await notify(c.id, "Support request received", `We received your request "${t.subject}" (ticket #${t.id}).`, "support");
    }
    return json({ ticket: t }, 201);
  });
}
