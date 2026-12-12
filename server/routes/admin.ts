/**
 * Administrator API. Every route below (except /api/admin/login) calls requireAdmin(),
 * which verifies a signed admin token. Customer sessions cannot access these routes.
 */
import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import {
  db,
  customers,
  networks,
  packages,
  suppliers,
  transactions,
  supportTickets,
  expenses,
  settings,
  notifications,
} from "../../db/index.js";
import { adminLogin, requireAdmin } from "../auth.js";
import {
  CATEGORIES,
  HttpError,
  INCOME_MODELS,
  SUPPLIER_STATUSES,
  TICKET_STATUSES,
  TX_STATUSES,
  int,
  json,
  nairaToKobo,
  oneOf,
  percentToBp,
  readBody,
  str,
} from "../http.js";
import type { Router } from "../router.js";
import { notify } from "./customer.js";

const LAGOS = "Africa/Lagos";

/** Wrap a handler so it always requires an admin token first. */
const admin =
  (fn: (req: Request, params: Record<string, string>, url: URL) => Promise<Response>) =>
  async (req: Request, params: Record<string, string>, url: URL) => {
    requireAdmin(req);
    return fn(req, params, url);
  };

/* ---------------------------------------------------------------- finance */

async function financeSummary(isDemo: boolean) {
  const t = transactions;
  const [s] = await db
    .select({
      total: sql<number>`count(*)::int`,
      pending: sql<number>`count(*) filter (where ${t.status} = 'pending')::int`,
      successful: sql<number>`count(*) filter (where ${t.status} = 'successful')::int`,
      failed: sql<number>`count(*) filter (where ${t.status} = 'failed')::int`,
      cancelled: sql<number>`count(*) filter (where ${t.status} = 'cancelled')::int`,
      salesKobo: sql<number>`coalesce(sum(${t.amountKobo}) filter (where ${t.status} = 'successful'), 0)::bigint`,
      supplierCostKobo: sql<number>`coalesce(sum(${t.supplierCostKobo}) filter (where ${t.status} = 'successful'), 0)::bigint`,
      marginSalesKobo: sql<number>`coalesce(sum(${t.amountKobo}) filter (where ${t.status} = 'successful' and ${t.incomeModel} = 'margin'), 0)::bigint`,
      marginKobo: sql<number>`coalesce(sum(${t.marginKobo}) filter (where ${t.status} = 'successful'), 0)::bigint`,
      commissionEligibleKobo: sql<number>`coalesce(sum(${t.amountKobo}) filter (where ${t.status} = 'successful' and ${t.incomeModel} = 'commission'), 0)::bigint`,
      commissionKobo: sql<number>`coalesce(sum(${t.commissionKobo}) filter (where ${t.status} = 'successful'), 0)::bigint`,
      pendingValueKobo: sql<number>`coalesce(sum(${t.amountKobo}) filter (where ${t.status} = 'pending'), 0)::bigint`,
    })
    .from(t)
    .where(eq(t.isDemo, isDemo));

  const [e] = await db
    .select({
      count: sql<number>`count(*)::int`,
      paymentFeesKobo: sql<number>`coalesce(sum(${expenses.amountKobo}) filter (where ${expenses.kind} = 'payment_fee'), 0)::bigint`,
      operatingKobo: sql<number>`coalesce(sum(${expenses.amountKobo}) filter (where ${expenses.kind} = 'operating'), 0)::bigint`,
    })
    .from(expenses)
    .where(eq(expenses.isDemo, isDemo));

  const n = (v: unknown) => Number(v ?? 0);
  const out = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, n(v)])) as Record<string, number>;
  const grossEarningsKobo = out.marginKobo + out.commissionKobo;
  return {
    ...out,
    grossEarningsKobo,
    expensesRecorded: n(e.count) > 0,
    paymentFeesKobo: n(e.paymentFeesKobo),
    operatingKobo: n(e.operatingKobo),
    netProfitKobo: n(e.count) > 0 ? grossEarningsKobo - n(e.paymentFeesKobo) - n(e.operatingKobo) : null,
  };
}

async function revenueSeries(unit: "day" | "week" | "month", periods: number) {
  const t = transactions;
  const bucket = sql`date_trunc(${sql.raw(`'${unit}'`)}, ${t.createdAt} at time zone ${sql.raw(`'${LAGOS}'`)})`;
  const rows = await db
    .select({
      bucket: sql<string>`to_char(${bucket}, 'YYYY-MM-DD')`,
      salesKobo: sql<number>`coalesce(sum(${t.amountKobo}), 0)::bigint`,
      earningsKobo: sql<number>`coalesce(sum(${t.marginKobo} + ${t.commissionKobo}), 0)::bigint`,
      count: sql<number>`count(*)::int`,
    })
    .from(t)
    .where(
      and(
        eq(t.isDemo, true),
        eq(t.status, "successful"),
        sql`${t.createdAt} >= now() - ${sql.raw(`interval '${periods + 1} ${unit}s'`)}`,
      ),
    )
    .groupBy(bucket);
  const map = new Map(rows.map((r) => [r.bucket, r]));

  // Build a continuous series ending at the current period (Lagos time).
  const nowLagos = new Date(new Date().toLocaleString("en-US", { timeZone: LAGOS }));
  const start = new Date(Date.UTC(nowLagos.getFullYear(), nowLagos.getMonth(), nowLagos.getDate()));
  if (unit === "week") start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7)); // ISO Monday
  if (unit === "month") start.setUTCDate(1);
  const out = [];
  for (let i = periods - 1; i >= 0; i--) {
    const d = new Date(start);
    if (unit === "day") d.setUTCDate(d.getUTCDate() - i);
    if (unit === "week") d.setUTCDate(d.getUTCDate() - i * 7);
    if (unit === "month") d.setUTCMonth(d.getUTCMonth() - i);
    const key = d.toISOString().slice(0, 10);
    const r = map.get(key);
    out.push({
      period: key,
      salesKobo: Number(r?.salesKobo ?? 0),
      earningsKobo: Number(r?.earningsKobo ?? 0),
      count: Number(r?.count ?? 0),
    });
  }
  return out;
}

async function networkBreakdown() {
  const t = transactions;
  return db
    .select({
      networkName: t.networkName,
      count: sql<number>`count(*)::int`,
      salesKobo: sql<number>`coalesce(sum(${t.amountKobo}), 0)::bigint`,
      earningsKobo: sql<number>`coalesce(sum(${t.marginKobo} + ${t.commissionKobo}), 0)::bigint`,
    })
    .from(t)
    .where(and(eq(t.isDemo, true), eq(t.status, "successful")))
    .groupBy(t.networkName)
    .orderBy(desc(sql`3`));
}

async function getSetting(key: string, fallback: string) {
  const [s] = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  return s?.value ?? fallback;
}

/* ----------------------------------------------------------------- routes */

export function registerAdminRoutes(r: Router) {
  r.add("POST", "/api/admin/login", async (req) => {
    const b = await readBody(req);
    // Small fixed delay slows down password guessing.
    await new Promise((res) => setTimeout(res, 400));
    return json(adminLogin(str(b.password, "Password", { max: 200 })));
  });

  r.add(
    "GET",
    "/api/admin/overview",
    admin(async () => {
      const [demo, real, daily, weekly, monthly, byNetwork, recent, openTickets, customerCount] = await Promise.all([
        financeSummary(true),
        financeSummary(false),
        revenueSeries("day", 14),
        revenueSeries("week", 12),
        revenueSeries("month", 12),
        networkBreakdown(),
        db.select().from(transactions).orderBy(desc(transactions.createdAt)).limit(8),
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(supportTickets)
          .where(sql`${supportTickets.status} <> 'resolved'`),
        db.select({ n: sql<number>`count(*)::int` }).from(customers),
      ]);
      return json({
        demo,
        real,
        series: { daily, weekly, monthly },
        byNetwork: byNetwork.map((b) => ({ ...b, salesKobo: Number(b.salesKobo), earningsKobo: Number(b.earningsKobo) })),
        recent,
        openTickets: openTickets[0]?.n ?? 0,
        customers: customerCount[0]?.n ?? 0,
        integrations: { payments: false, supplierApis: false, automatedDelivery: false, smsNotifications: false },
      });
    }),
  );

  /* ---------------------------------------------------------- transactions */
  r.add(
    "GET",
    "/api/admin/transactions",
    admin(async (_req, _p, url) => {
      const status = url.searchParams.get("status") || "";
      const q = (url.searchParams.get("q") || "").trim();
      const conds: SQL[] = [];
      if (status) conds.push(eq(transactions.status, oneOf(status, "Status", TX_STATUSES)));
      if (q) {
        const like = `%${q}%`;
        conds.push(or(ilike(transactions.reference, like), ilike(transactions.phone, like), ilike(customers.email, like))!);
      }
      const rows = await db
        .select({ t: transactions, customerName: customers.fullName, customerEmail: customers.email })
        .from(transactions)
        .leftJoin(customers, eq(transactions.customerId, customers.id))
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(transactions.createdAt))
        .limit(300);
      return json({ transactions: rows.map((r) => ({ ...r.t, customerName: r.customerName, customerEmail: r.customerEmail })) });
    }),
  );

  r.add(
    "PATCH",
    "/api/admin/transactions/:id",
    admin(async (req, { id }) => {
      const b = await readBody(req);
      const status = oneOf(b.status, "Status", TX_STATUSES);
      const note =
        str(b.note, "Note", { optional: true, max: 300 }) ||
        {
          pending: "Demo order pending.",
          successful: "Marked successful in demo mode. No real data was delivered.",
          failed: "Demo order marked as failed.",
          cancelled: "Demo order cancelled by administrator.",
        }[status];
      const [tx] = await db
        .update(transactions)
        .set({ status, statusNote: note, updatedAt: new Date() })
        .where(eq(transactions.id, int(id, "id")))
        .returning();
      if (!tx) throw new HttpError(404, "Transaction not found.");
      if (tx.customerId) {
        await notify(tx.customerId, `Demo order ${tx.reference}: ${status}`, note, "order");
      }
      return json({ transaction: tx });
    }),
  );

  /* -------------------------------------------------------------- networks */
  r.add(
    "GET",
    "/api/admin/networks",
    admin(async () => {
      const rows = await db
        .select({
          n: networks,
          packageCount: sql<number>`(select count(*)::int from ${packages} where ${packages.networkId} = ${networks.id})`,
        })
        .from(networks)
        .orderBy(asc(networks.sortOrder));
      return json({ networks: rows.map((r) => ({ ...r.n, packageCount: r.packageCount })) });
    }),
  );

  r.add(
    "PATCH",
    "/api/admin/networks/:id",
    admin(async (req, { id }) => {
      const b = await readBody(req);
      const patch: Partial<typeof networks.$inferInsert> = {};
      if (b.name !== undefined) patch.name = str(b.name, "Name", { max: 40 });
      if (b.active !== undefined) patch.active = Boolean(b.active);
      if (b.brandColor !== undefined) {
        const c = str(b.brandColor, "Brand colour", { max: 7 });
        if (!/^#[0-9a-fA-F]{6}$/.test(c)) throw new HttpError(400, "Brand colour must look like #d6a928.");
        patch.brandColor = c;
      }
      const [n] = await db.update(networks).set(patch).where(eq(networks.id, int(id, "id"))).returning();
      if (!n) throw new HttpError(404, "Network not found.");
      return json({ network: n });
    }),
  );

  /* -------------------------------------------------------------- packages */
  const packageInput = (b: Record<string, unknown>) => {
    const incomeModel = oneOf(b.incomeModel ?? "margin", "Income model", INCOME_MODELS);
    const sellingPriceKobo = nairaToKobo(b.sellingPrice, "Selling price");
    const supplierCostKobo = nairaToKobo(b.supplierCost ?? 0, "Supplier cost");
    if (sellingPriceKobo <= 0) throw new HttpError(400, "Selling price must be greater than zero.");
    return {
      networkId: int(b.networkId, "Network", { min: 1 }),
      supplierId: b.supplierId ? int(b.supplierId, "Supplier", { min: 1 }) : null,
      category: oneOf(b.category, "Category", CATEGORIES),
      dataAmount: str(b.dataAmount, "Data amount", { max: 30 }),
      validity: str(b.validity, "Validity", { max: 30 }),
      sellingPriceKobo,
      supplierCostKobo,
      incomeModel,
      commissionRateBp: incomeModel === "commission" ? percentToBp(b.commissionRate ?? 0, "Commission rate") : 0,
      available: b.available === undefined ? true : Boolean(b.available),
      isDemoPrice: b.isDemoPrice === undefined ? true : Boolean(b.isDemoPrice),
    };
  };

  r.add(
    "GET",
    "/api/admin/packages",
    admin(async () => {
      const rows = await db
        .select({ p: packages, networkName: networks.name, networkCode: networks.code, supplierName: suppliers.name })
        .from(packages)
        .innerJoin(networks, eq(packages.networkId, networks.id))
        .leftJoin(suppliers, eq(packages.supplierId, suppliers.id))
        .orderBy(asc(networks.sortOrder), asc(packages.sortOrder), asc(packages.sellingPriceKobo));
      return json({
        packages: rows.map((r) => ({ ...r.p, networkName: r.networkName, networkCode: r.networkCode, supplierName: r.supplierName })),
      });
    }),
  );

  r.add(
    "POST",
    "/api/admin/packages",
    admin(async (req) => {
      const [p] = await db.insert(packages).values(packageInput(await readBody(req))).returning();
      return json({ package: p }, 201);
    }),
  );

  r.add(
    "PATCH",
    "/api/admin/packages/:id",
    admin(async (req, { id }) => {
      const b = await readBody(req);
      const pid = int(id, "id");
      // Quick toggle of availability without re-sending every field.
      const patch =
        Object.keys(b).length === 1 && "available" in b
          ? { available: Boolean(b.available) }
          : packageInput(b);
      const [p] = await db
        .update(packages)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(packages.id, pid))
        .returning();
      if (!p) throw new HttpError(404, "Package not found.");
      return json({ package: p });
    }),
  );

  r.add(
    "DELETE",
    "/api/admin/packages/:id",
    admin(async (_req, { id }) => {
      // Past transactions keep their own snapshot of package details.
      await db.delete(packages).where(eq(packages.id, int(id, "id")));
      return json({ ok: true });
    }),
  );

  /* ------------------------------------------------------------- suppliers */
  const supplierInput = (b: Record<string, unknown>) => {
    const nets = Array.isArray(b.supportedNetworks) ? b.supportedNetworks.map(String).slice(0, 10) : [];
    return {
      name: str(b.name, "Supplier name", { min: 2, max: 100 }),
      supportedNetworks: nets,
      partnershipStatus: oneOf(b.partnershipStatus ?? "prospect", "Partnership status", SUPPLIER_STATUSES),
      commissionRateBp: percentToBp(b.commissionRate ?? 0, "Commission rate"),
      wholesaleNotes: str(b.wholesaleNotes, "Wholesale prices", { optional: true, max: 2000 }),
      contactName: str(b.contactName, "Contact name", { optional: true, max: 100 }),
      contactPhone: str(b.contactPhone, "Contact phone", { optional: true, max: 40 }),
      contactEmail: str(b.contactEmail, "Contact email", { optional: true, max: 160 }),
      notes: str(b.notes, "Notes", { optional: true, max: 2000 }),
      updatedAt: new Date(),
    };
  };

  r.add(
    "GET",
    "/api/admin/suppliers",
    admin(async () => json({ suppliers: await db.select().from(suppliers).orderBy(asc(suppliers.name)) })),
  );
  r.add(
    "POST",
    "/api/admin/suppliers",
    admin(async (req) => {
      const [s] = await db.insert(suppliers).values(supplierInput(await readBody(req))).returning();
      return json({ supplier: s }, 201);
    }),
  );
  r.add(
    "PATCH",
    "/api/admin/suppliers/:id",
    admin(async (req, { id }) => {
      const [s] = await db
        .update(suppliers)
        .set(supplierInput(await readBody(req)))
        .where(eq(suppliers.id, int(id, "id")))
        .returning();
      if (!s) throw new HttpError(404, "Supplier not found.");
      return json({ supplier: s });
    }),
  );
  r.add(
    "DELETE",
    "/api/admin/suppliers/:id",
    admin(async (_req, { id }) => {
      await db.delete(suppliers).where(eq(suppliers.id, int(id, "id")));
      return json({ ok: true });
    }),
  );

  /* --------------------------------------------------- commission settings */
  r.add(
    "GET",
    "/api/admin/settings",
    admin(async () =>
      json({ defaultCommissionRateBp: Number(await getSetting("default_commission_rate_bp", "300")), mode: "demo" }),
    ),
  );
  r.add(
    "PATCH",
    "/api/admin/settings",
    admin(async (req) => {
      const b = await readBody(req);
      const bp = percentToBp(b.defaultCommissionRate, "Default commission rate");
      await db
        .insert(settings)
        .values({ key: "default_commission_rate_bp", value: String(bp) })
        .onConflictDoUpdate({ target: settings.key, set: { value: String(bp), updatedAt: new Date() } });
      if (b.applyToCommissionPackages === true) {
        await db
          .update(packages)
          .set({ commissionRateBp: bp, updatedAt: new Date() })
          .where(eq(packages.incomeModel, "commission"));
      }
      return json({ defaultCommissionRateBp: bp });
    }),
  );

  /* ------------------------------------------------------------- customers */
  r.add(
    "GET",
    "/api/admin/customers",
    admin(async () => {
      const rows = await db
        .select({
          id: customers.id,
          fullName: customers.fullName,
          email: customers.email,
          phone: customers.phone,
          location: customers.location,
          status: customers.status,
          createdAt: customers.createdAt,
          orders: sql<number>`(select count(*)::int from ${transactions} where ${transactions.customerId} = ${customers.id})`,
        })
        .from(customers)
        .orderBy(desc(customers.createdAt))
        .limit(500);
      return json({ customers: rows });
    }),
  );
  r.add(
    "PATCH",
    "/api/admin/customers/:id",
    admin(async (req, { id }) => {
      const b = await readBody(req);
      const status = oneOf(b.status, "Status", ["active", "suspended"] as const);
      const [c] = await db
        .update(customers)
        .set({ status })
        .where(eq(customers.id, int(id, "id")))
        .returning({ id: customers.id, status: customers.status });
      if (!c) throw new HttpError(404, "Customer not found.");
      return json({ customer: c });
    }),
  );

  /* --------------------------------------------------------------- support */
  r.add(
    "GET",
    "/api/admin/support",
    admin(async () =>
      json({ tickets: await db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)).limit(300) }),
    ),
  );
  r.add(
    "PATCH",
    "/api/admin/support/:id",
    admin(async (req, { id }) => {
      const b = await readBody(req);
      const status = oneOf(b.status, "Status", TICKET_STATUSES);
      const adminReply = str(b.adminReply, "Reply", { optional: true, max: 2000 });
      const [t] = await db
        .update(supportTickets)
        .set({ status, adminReply, updatedAt: new Date() })
        .where(eq(supportTickets.id, int(id, "id")))
        .returning();
      if (!t) throw new HttpError(404, "Ticket not found.");
      if (t.customerId && adminReply) {
        await notify(t.customerId, `Support reply: ${t.subject}`, adminReply, "support");
      }
      return json({ ticket: t });
    }),
  );

  /* -------------------------------------------------------------- expenses */
  r.add(
    "GET",
    "/api/admin/expenses",
    admin(async () => json({ expenses: await db.select().from(expenses).orderBy(desc(expenses.incurredOn)).limit(300) })),
  );
  r.add(
    "POST",
    "/api/admin/expenses",
    admin(async (req) => {
      const b = await readBody(req);
      const incurredOn = b.incurredOn ? new Date(String(b.incurredOn)) : new Date();
      if (Number.isNaN(incurredOn.getTime())) throw new HttpError(400, "Date is invalid.");
      const [e] = await db
        .insert(expenses)
        .values({
          kind: oneOf(b.kind, "Type", ["payment_fee", "operating"] as const),
          label: str(b.label, "Description", { max: 120 }),
          amountKobo: nairaToKobo(b.amount, "Amount"),
          incurredOn,
          isDemo: b.isDemo !== false,
        })
        .returning();
      return json({ expense: e }, 201);
    }),
  );
  r.add(
    "DELETE",
    "/api/admin/expenses/:id",
    admin(async (_req, { id }) => {
      await db.delete(expenses).where(eq(expenses.id, int(id, "id")));
      return json({ ok: true });
    }),
  );

  /* ----------------------------------------------------- admin broadcast */
  r.add(
    "POST",
    "/api/admin/notifications/broadcast",
    admin(async (req) => {
      const b = await readBody(req);
      const title = str(b.title, "Title", { max: 120 });
      const body = str(b.body, "Message", { max: 1000 });
      const ids = await db.select({ id: customers.id }).from(customers).where(eq(customers.status, "active"));
      if (ids.length) await db.insert(notifications).values(ids.map((c) => ({ customerId: c.id, title, body, kind: "info" })));
      return json({ sent: ids.length });
    }),
  );
}
