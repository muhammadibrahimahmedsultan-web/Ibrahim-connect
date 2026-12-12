CREATE TABLE "customers" (
	"id" serial PRIMARY KEY,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"location" text DEFAULT 'Jimeta–Yola, Adamawa' NOT NULL,
	"password_hash" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" serial PRIMARY KEY,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"amount_kobo" integer NOT NULL,
	"incurred_on" timestamp with time zone DEFAULT now() NOT NULL,
	"is_demo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "networks" (
	"id" serial PRIMARY KEY,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"brand_color" text DEFAULT '#d6a928' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY,
	"customer_id" integer NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"kind" text DEFAULT 'info' NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "packages" (
	"id" serial PRIMARY KEY,
	"network_id" integer NOT NULL,
	"supplier_id" integer,
	"category" text NOT NULL,
	"data_amount" text NOT NULL,
	"validity" text NOT NULL,
	"selling_price_kobo" integer NOT NULL,
	"supplier_cost_kobo" integer DEFAULT 0 NOT NULL,
	"income_model" text DEFAULT 'margin' NOT NULL,
	"commission_rate_bp" integer DEFAULT 0 NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	"is_demo_price" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" serial PRIMARY KEY,
	"token_hash" text NOT NULL,
	"customer_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"supported_networks" text[] DEFAULT '{}'::text[] NOT NULL,
	"partnership_status" text DEFAULT 'prospect' NOT NULL,
	"commission_rate_bp" integer DEFAULT 0 NOT NULL,
	"wholesale_notes" text DEFAULT '' NOT NULL,
	"contact_name" text DEFAULT '' NOT NULL,
	"contact_phone" text DEFAULT '' NOT NULL,
	"contact_email" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_tickets" (
	"id" serial PRIMARY KEY,
	"customer_id" integer,
	"name" text NOT NULL,
	"contact" text NOT NULL,
	"subject" text NOT NULL,
	"message" text NOT NULL,
	"order_reference" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"admin_reply" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" serial PRIMARY KEY,
	"reference" text NOT NULL,
	"customer_id" integer,
	"package_id" integer,
	"network_code" text NOT NULL,
	"network_name" text NOT NULL,
	"category" text NOT NULL,
	"data_amount" text NOT NULL,
	"validity" text NOT NULL,
	"phone" text NOT NULL,
	"amount_kobo" integer NOT NULL,
	"supplier_cost_kobo" integer DEFAULT 0 NOT NULL,
	"income_model" text NOT NULL,
	"commission_rate_bp" integer DEFAULT 0 NOT NULL,
	"margin_kobo" integer DEFAULT 0 NOT NULL,
	"commission_kobo" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"status_note" text DEFAULT '' NOT NULL,
	"is_demo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "customers_email_idx" ON "customers" ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "networks_code_idx" ON "networks" ("code");--> statement-breakpoint
CREATE INDEX "notifications_customer_idx" ON "notifications" ("customer_id");--> statement-breakpoint
CREATE INDEX "packages_network_idx" ON "packages" ("network_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_idx" ON "sessions" ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_reference_idx" ON "transactions" ("reference");--> statement-breakpoint
CREATE INDEX "transactions_customer_idx" ON "transactions" ("customer_id");--> statement-breakpoint
CREATE INDEX "transactions_created_idx" ON "transactions" ("created_at");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "packages" ADD CONSTRAINT "packages_network_id_networks_id_fkey" FOREIGN KEY ("network_id") REFERENCES "networks"("id");--> statement-breakpoint
ALTER TABLE "packages" ADD CONSTRAINT "packages_supplier_id_suppliers_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_package_id_packages_id_fkey" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE SET NULL;