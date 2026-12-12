/**
 * Ibrahim Connect — database schema (Netlify Database / Postgres via Drizzle ORM).
 *
 * Conventions
 * - All money is stored as integer KOBO (₦1 = 100 kobo) to avoid rounding errors.
 * - All rates are stored as integer BASIS POINTS (1% = 100 bp).
 * - Every transaction carries `is_demo`. While the platform is in demo mode every
 *   order is a demonstration: no money is collected and no data is delivered.
 *   Real financial records (once payments and supplier APIs are activated) will use
 *   `is_demo = false` and are reported separately from demonstration figures.
 */
import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ customers */

export const customers = pgTable(
  "customers",
  {
    id: serial().primaryKey(),
    fullName: text("full_name").notNull(),
    email: text().notNull(),
    phone: text().notNull(),
    location: text().notNull().default("Jimeta–Yola, Adamawa"),
    passwordHash: text("password_hash").notNull(),
    status: text().notNull().default("active"), // active | suspended
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("customers_email_idx").on(t.email)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: serial().primaryKey(),
    tokenHash: text("token_hash").notNull(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("sessions_token_idx").on(t.tokenHash)],
);

/* ------------------------------------------------------------------ catalogue */

export const networks = pgTable(
  "networks",
  {
    id: serial().primaryKey(),
    code: text().notNull(), // mtn | airtel | glo | 9mobile
    name: text().notNull(),
    brandColor: text("brand_color").notNull().default("#d6a928"),
    active: boolean().notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [uniqueIndex("networks_code_idx").on(t.code)],
);

export const suppliers = pgTable("suppliers", {
  id: serial().primaryKey(),
  name: text().notNull(),
  supportedNetworks: text("supported_networks").array().notNull().default([]),
  // prospect | in_discussion | agreement_signed | paused | ended
  partnershipStatus: text("partnership_status").notNull().default("prospect"),
  commissionRateBp: integer("commission_rate_bp").notNull().default(0),
  wholesaleNotes: text("wholesale_notes").notNull().default(""),
  contactName: text("contact_name").notNull().default(""),
  contactPhone: text("contact_phone").notNull().default(""),
  contactEmail: text("contact_email").notNull().default(""),
  notes: text().notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const packages = pgTable(
  "packages",
  {
    id: serial().primaryKey(),
    networkId: integer("network_id")
      .notNull()
      .references(() => networks.id),
    supplierId: integer("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
    category: text().notNull(), // daily | weekly | monthly
    dataAmount: text("data_amount").notNull(), // e.g. "1.5 GB"
    validity: text().notNull(), // e.g. "7 days"
    sellingPriceKobo: integer("selling_price_kobo").notNull(),
    supplierCostKobo: integer("supplier_cost_kobo").notNull().default(0),
    incomeModel: text("income_model").notNull().default("margin"), // margin | commission
    commissionRateBp: integer("commission_rate_bp").notNull().default(0),
    available: boolean().notNull().default(true),
    isDemoPrice: boolean("is_demo_price").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("packages_network_idx").on(t.networkId)],
);

/* --------------------------------------------------------------- transactions */

export const transactions = pgTable(
  "transactions",
  {
    id: serial().primaryKey(),
    reference: text().notNull(),
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
    packageId: integer("package_id").references(() => packages.id, { onDelete: "set null" }),
    // Snapshot of the package at the time of the order, so later price edits never rewrite history.
    networkCode: text("network_code").notNull(),
    networkName: text("network_name").notNull(),
    category: text().notNull(),
    dataAmount: text("data_amount").notNull(),
    validity: text().notNull(),
    phone: text().notNull(),
    amountKobo: integer("amount_kobo").notNull(),
    supplierCostKobo: integer("supplier_cost_kobo").notNull().default(0),
    incomeModel: text("income_model").notNull(), // margin | commission (never both)
    commissionRateBp: integer("commission_rate_bp").notNull().default(0),
    marginKobo: integer("margin_kobo").notNull().default(0),
    commissionKobo: integer("commission_kobo").notNull().default(0),
    status: text().notNull().default("pending"), // pending | successful | failed | cancelled
    statusNote: text("status_note").notNull().default(""),
    isDemo: boolean("is_demo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("transactions_reference_idx").on(t.reference),
    index("transactions_customer_idx").on(t.customerId),
    index("transactions_created_idx").on(t.createdAt),
  ],
);

/* ------------------------------------------------------- customer engagement */

export const notifications = pgTable(
  "notifications",
  {
    id: serial().primaryKey(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    title: text().notNull(),
    body: text().notNull(),
    kind: text().notNull().default("info"), // info | order | support | account
    read: boolean().notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_customer_idx").on(t.customerId)],
);

export const supportTickets = pgTable("support_tickets", {
  id: serial().primaryKey(),
  customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
  name: text().notNull(),
  contact: text().notNull(),
  subject: text().notNull(),
  message: text().notNull(),
  orderReference: text("order_reference").notNull().default(""),
  status: text().notNull().default("open"), // open | in_progress | resolved
  adminReply: text("admin_reply").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* -------------------------------------------------------------- finance admin */

/** Payment fees and operating expenses, recorded by administrators when known. */
export const expenses = pgTable("expenses", {
  id: serial().primaryKey(),
  kind: text().notNull(), // payment_fee | operating
  label: text().notNull(),
  amountKobo: integer("amount_kobo").notNull(),
  incurredOn: timestamp("incurred_on", { withTimezone: true }).notNull().defaultNow(),
  isDemo: boolean("is_demo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Simple key/value platform settings (e.g. default commission rate). */
export const settings = pgTable("settings", {
  key: text().primaryKey(),
  value: text().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
