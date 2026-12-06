import { db } from "@/db";
import { sql } from "drizzle-orm";

/**
 * Idempotent schema guard.
 * Every statement is safe to run repeatedly (IF NOT EXISTS), so it can run on
 * every cold start and on-demand. It brings an older database (e.g. Render)
 * up to date with src/db/schema.ts without drizzle-kit.
 */
export const SCHEMA_SQL: string[] = [
  // ---------- plots ----------
  `CREATE TABLE IF NOT EXISTS "plots" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "name" text NOT NULL UNIQUE,
    "location" text DEFAULT 'Eldoret',
    "created_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "landlord_bank" text DEFAULT 'Equity Bank'`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "landlord_paybill" text DEFAULT '247247'`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "landlord_account" text DEFAULT '407352'`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "landlord_name" text DEFAULT 'Beavon Atambo'`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "management_fee_percent" integer DEFAULT 10`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "caretaker_pin" text DEFAULT '1234'`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "caretaker_room" boolean NOT NULL DEFAULT false`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "caretaker_name" text DEFAULT ''`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "caretaker_phone" text DEFAULT ''`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "caretaker_room_notes" text DEFAULT ''`,

  // ---------- tenants ----------
  `CREATE TABLE IF NOT EXISTS "tenants" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "plot_id" uuid REFERENCES "plots"("id") ON DELETE SET NULL,
    "plot_name" text NOT NULL,
    "house_no" text NOT NULL,
    "full_name" text NOT NULL,
    "phone" text NOT NULL DEFAULT '',
    "monthly_rent" integer NOT NULL DEFAULT 0,
    "security_deposit" integer NOT NULL DEFAULT 0,
    "move_in_date" text DEFAULT '',
    "status" text NOT NULL DEFAULT 'Active',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "notice_date" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "expected_move_out" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "notice_notes" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "rent_due_day" integer NOT NULL DEFAULT 5`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "electricity_bill" integer NOT NULL DEFAULT 0`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "water_bill" integer NOT NULL DEFAULT 0`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "penalty_amount" integer NOT NULL DEFAULT 0`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now()`,
  // Unit category + utilities + caretaker room — safe defaults for existing tenants
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "unit_type" text NOT NULL DEFAULT 'Bed Sitter'`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "caretaker_room" boolean NOT NULL DEFAULT false`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "caretaker_room_notes" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "caretaker_name" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "caretaker_phone" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "water_type" text NOT NULL DEFAULT 'Postpaid'`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "water_meter_no" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "power_type" text NOT NULL DEFAULT 'Prepaid'`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "power_meter_no" text DEFAULT ''`,
  `UPDATE "tenants" SET "unit_type" = 'Bed Sitter' WHERE "unit_type" IS NULL OR "unit_type" NOT IN ('One Bedroom','Bed Sitter','Single Room','Shop')`,
  `UPDATE "tenants" SET "water_type" = 'Postpaid' WHERE "water_type" IS NULL OR "water_type" NOT IN ('Prepaid','Postpaid')`,
  `UPDATE "tenants" SET "power_type" = 'Prepaid' WHERE "power_type" IS NULL OR "power_type" NOT IN ('Prepaid','Postpaid')`,
  // Caretaker onboarding + vacate-request workflow
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "onboarded_by" text NOT NULL DEFAULT 'admin'`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_request_status" text NOT NULL DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_request_date" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_request_notes" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_requested_by" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_requested_at" timestamptz`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_review_note" text DEFAULT ''`,

  // ---------- vacant_units ----------
  `CREATE TABLE IF NOT EXISTS "vacant_units" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "plot_name" text NOT NULL,
    "house_no" text NOT NULL,
    "unit_type" text NOT NULL DEFAULT 'House',
    "monthly_rent" integer NOT NULL DEFAULT 0,
    "status" text NOT NULL DEFAULT 'Ready to Let',
    "notes" text DEFAULT '',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE "vacant_units" ADD COLUMN IF NOT EXISTS "caretaker_room" boolean NOT NULL DEFAULT false`,
  `ALTER TABLE "vacant_units" ADD COLUMN IF NOT EXISTS "caretaker_room_notes" text DEFAULT ''`,
  `ALTER TABLE "vacant_units" ADD COLUMN IF NOT EXISTS "water_type" text NOT NULL DEFAULT 'Postpaid'`,
  `ALTER TABLE "vacant_units" ADD COLUMN IF NOT EXISTS "water_meter_no" text DEFAULT ''`,
  `ALTER TABLE "vacant_units" ADD COLUMN IF NOT EXISTS "power_type" text NOT NULL DEFAULT 'Prepaid'`,
  `ALTER TABLE "vacant_units" ADD COLUMN IF NOT EXISTS "power_meter_no" text DEFAULT ''`,
  `ALTER TABLE "vacant_units" ALTER COLUMN "unit_type" SET DEFAULT 'Bed Sitter'`,
  `UPDATE "vacant_units" SET "unit_type" = 'Bed Sitter' WHERE "unit_type" IS NULL OR "unit_type" NOT IN ('One Bedroom','Bed Sitter','Single Room','Shop')`,

  // ---------- payments ----------
  `CREATE TABLE IF NOT EXISTS "payments" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" uuid REFERENCES "tenants"("id") ON DELETE SET NULL,
    "plot_name" text NOT NULL DEFAULT '',
    "house_no" text NOT NULL DEFAULT '',
    "tenant_name" text NOT NULL DEFAULT '',
    "phone" text NOT NULL DEFAULT '',
    "amount" integer NOT NULL DEFAULT 0,
    "for_month" text NOT NULL,
    "channel" text NOT NULL DEFAULT 'M-Pesa Paybill',
    "txn_code" text DEFAULT '',
    "receipt_code" text NOT NULL UNIQUE,
    "payment_date" text NOT NULL,
    "notes" text DEFAULT '',
    "created_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "payment_date" text NOT NULL DEFAULT ''`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "notes" text DEFAULT ''`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "status" text NOT NULL DEFAULT 'Approved'`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "approved_at" timestamptz`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "review_note" text DEFAULT ''`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "payer_phone" text DEFAULT ''`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "paid_time" text DEFAULT ''`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "mpesa_message" text DEFAULT ''`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "submitted_by" text NOT NULL DEFAULT 'admin'`,
  // Existing rows were recorded by Admin → treat as Approved with a timestamp
  `UPDATE "payments" SET "approved_at" = COALESCE("approved_at", "created_at") WHERE "status" = 'Approved' AND "approved_at" IS NULL`,

  // ---------- notifications ----------
  `CREATE TABLE IF NOT EXISTS "notifications" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "type" text NOT NULL DEFAULT 'info',
    "title" text NOT NULL DEFAULT '',
    "message" text NOT NULL DEFAULT '',
    "recipient_role" text NOT NULL DEFAULT 'admin',
    "plot_name" text DEFAULT '',
    "house_no" text DEFAULT '',
    "tenant_name" text DEFAULT '',
    "phone" text DEFAULT '',
    "amount" integer DEFAULT 0,
    "payment_id" uuid REFERENCES "payments"("id") ON DELETE SET NULL,
    "tenant_id" uuid REFERENCES "tenants"("id") ON DELETE SET NULL,
    "status" text NOT NULL DEFAULT 'unread',
    "read_at" timestamptz,
    "created_at" timestamptz NOT NULL DEFAULT now()
  )`,

  // ---------- settings ----------
  `CREATE TABLE IF NOT EXISTS "settings" (
    "id" integer PRIMARY KEY DEFAULT 1,
    "agency_name" text NOT NULL DEFAULT 'Ambua Nest Realty Property Management',
    "manager_name" text NOT NULL DEFAULT 'Beavon Atambo',
    "phone" text NOT NULL DEFAULT '0722712935',
    "location" text NOT NULL DEFAULT 'Eldoret House Finder',
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "message_template" text DEFAULT ''`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "reminder_template" text DEFAULT ''`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "paybill_bank" text DEFAULT 'HFCB'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "paybill_number" text DEFAULT '100400'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "paybill_account" text DEFAULT 'Benom'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "paybill_name" text DEFAULT 'Benom Enterprises'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "landlord_bank" text DEFAULT 'Equity Bank'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "landlord_paybill" text DEFAULT '247247'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "landlord_account" text DEFAULT '407352'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "landlord_name" text DEFAULT 'Beavon Atambo'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "management_fee_percent" integer DEFAULT 10`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "caretaker_pin" text DEFAULT '1234'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "admin_pin" text DEFAULT '1234'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "landlord_pin" text DEFAULT '1234'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "logo_data" text DEFAULT ''`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "stamp_data" text DEFAULT ''`,
  `INSERT INTO "settings" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING`,
];

/** Columns the code requires — used to report what is missing. */
export const REQUIRED_COLUMNS: Record<string, string[]> = {
  plots: ["id", "name", "location", "landlord_bank", "landlord_paybill", "landlord_account", "landlord_name", "management_fee_percent", "caretaker_pin", "caretaker_room", "caretaker_name", "caretaker_phone", "caretaker_room_notes", "created_at"],
  tenants: ["id", "plot_id", "plot_name", "house_no", "full_name", "phone", "monthly_rent", "security_deposit", "move_in_date", "status", "notice_date", "expected_move_out", "notice_notes", "rent_due_day", "electricity_bill", "water_bill", "penalty_amount", "unit_type", "caretaker_room", "caretaker_room_notes", "caretaker_name", "caretaker_phone", "water_type", "water_meter_no", "power_type", "power_meter_no", "onboarded_by", "vacate_request_status", "vacate_request_date", "vacate_request_notes", "vacate_requested_by", "vacate_requested_at", "vacate_review_note", "created_at", "updated_at"],
  vacant_units: ["id", "plot_name", "house_no", "unit_type", "monthly_rent", "status", "notes", "caretaker_room", "caretaker_room_notes", "water_type", "water_meter_no", "power_type", "power_meter_no", "created_at", "updated_at"],
  payments: ["id", "tenant_id", "plot_name", "house_no", "tenant_name", "phone", "amount", "for_month", "channel", "txn_code", "receipt_code", "payment_date", "notes", "status", "approved_at", "review_note", "payer_phone", "paid_time", "mpesa_message", "submitted_by", "created_at"],
  notifications: ["id", "type", "title", "message", "recipient_role", "plot_name", "house_no", "tenant_name", "phone", "amount", "payment_id", "tenant_id", "status", "read_at", "created_at"],
  settings: ["id", "agency_name", "manager_name", "phone", "location", "message_template", "reminder_template", "paybill_bank", "paybill_number", "paybill_account", "paybill_name", "landlord_bank", "landlord_paybill", "landlord_account", "landlord_name", "management_fee_percent", "caretaker_pin", "admin_pin", "landlord_pin", "logo_data", "stamp_data", "updated_at"],
};

export type SchemaReport = { ok: boolean; missingTables: string[]; missingColumns: Record<string, string[]> };

/** Compare live information_schema against REQUIRED_COLUMNS. */
export async function checkSchema(): Promise<SchemaReport> {
  const res: any = await db.execute(sql`
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name IN ('plots','tenants','vacant_units','payments','notifications','settings')
  `);
  const rows: { table_name: string; column_name: string }[] = res.rows ?? res;
  const have: Record<string, Set<string>> = {};
  rows.forEach(r => { (have[r.table_name] ||= new Set()).add(r.column_name); });
  const missingTables: string[] = [];
  const missingColumns: Record<string, string[]> = {};
  for (const [table, cols] of Object.entries(REQUIRED_COLUMNS)) {
    if (!have[table]) { missingTables.push(table); continue; }
    const miss = cols.filter(c => !have[table].has(c));
    if (miss.length) missingColumns[table] = miss;
  }
  return { ok: missingTables.length === 0 && Object.keys(missingColumns).length === 0, missingTables, missingColumns };
}

let ensured: Promise<{ ok: boolean; applied: number; error?: string }> | null = null;

/** Run all idempotent statements once per server process (memoized). Call with force=true to re-run. */
export function ensureSchema(force = false) {
  if (ensured && !force) return ensured;
  ensured = (async () => {
    let applied = 0;
    try {
      for (const stmt of SCHEMA_SQL) {
        await db.execute(sql.raw(stmt));
        applied++;
      }
      return { ok: true, applied };
    } catch (err: any) {
      console.error("[ensureSchema] failed at statement", applied + 1, err?.message);
      // allow a later retry
      const failed = { ok: false, applied, error: err?.message || String(err) };
      setTimeout(() => { ensured = null; }, 5000);
      return failed;
    }
  })();
  return ensured;
}
