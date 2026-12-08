import { db } from "@/db";
import { sql } from "drizzle-orm";

/**
 * Idempotent schema guard.
 * Every statement is safe to run repeatedly (IF NOT EXISTS), so it can run on
 * every cold start and on-demand. It brings an older database (e.g. Render)
 * up to date with src/db/schema.ts without drizzle-kit.
 */
export const SCHEMA_SQL: string[] = [
  // ---------- agencies (multi-tenant SaaS) ----------
  `CREATE TABLE IF NOT EXISTS "agencies" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "slug" text NOT NULL UNIQUE,
    "name" text NOT NULL,
    "owner_name" text DEFAULT '',
    "email" text DEFAULT '',
    "phone" text DEFAULT '',
    "password_hash" text DEFAULT '',
    "plan" text NOT NULL DEFAULT 'starter',
    "status" text NOT NULL DEFAULT 'trial',
    "trial_ends_at" timestamptz,
    "current_period_end" timestamptz,
    "grace_days" integer NOT NULL DEFAULT 7,
    "monthly_fee_kes" integer NOT NULL DEFAULT 1500,
    "is_primary" boolean NOT NULL DEFAULT false,
    "notes" text DEFAULT '',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE "agencies" ADD COLUMN IF NOT EXISTS "till_number" text DEFAULT '9597373'`,
  `ALTER TABLE "agencies" ADD COLUMN IF NOT EXISTS "till_name" text DEFAULT 'Beavon Atambo'`,
  `ALTER TABLE "agencies" ADD COLUMN IF NOT EXISTS "platform_webhook_key" text DEFAULT ''`,
  `CREATE TABLE IF NOT EXISTS "till_receipts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "mpesa_code" text NOT NULL UNIQUE,
    "amount" integer NOT NULL DEFAULT 0,
    "payer_name" text DEFAULT '',
    "payer_phone" text DEFAULT '',
    "raw_sms" text DEFAULT '',
    "source" text NOT NULL DEFAULT 'webhook',
    "status" text NOT NULL DEFAULT 'unused',
    "claimed_by_agency_id" uuid REFERENCES "agencies"("id") ON DELETE SET NULL,
    "redeemed_by_agency_id" uuid REFERENCES "agencies"("id") ON DELETE SET NULL,
    "months_granted" integer NOT NULL DEFAULT 1,
    "received_at" timestamptz NOT NULL DEFAULT now(),
    "redeemed_at" timestamptz
  )`,
  `CREATE TABLE IF NOT EXISTS "renewal_claims" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "agency_id" uuid NOT NULL REFERENCES "agencies"("id") ON DELETE CASCADE,
    "mpesa_code" text NOT NULL,
    "amount" integer NOT NULL DEFAULT 0,
    "months" integer NOT NULL DEFAULT 1,
    "raw_sms" text DEFAULT '',
    "status" text NOT NULL DEFAULT 'pending',
    "note" text DEFAULT '',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "reviewed_at" timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS "till_receipts_code_idx" ON "till_receipts" ("mpesa_code")`,
  `CREATE INDEX IF NOT EXISTS "renewal_claims_agency_idx" ON "renewal_claims" ("agency_id", "status")`,
  `UPDATE "agencies" SET "platform_webhook_key" = 'ANR-TILL-' || upper(substr(md5(random()::text), 1, 12)) WHERE "is_primary" = true AND ("platform_webhook_key" IS NULL OR "platform_webhook_key" = '')`,
  `INSERT INTO "agencies" ("slug","name","owner_name","email","phone","plan","status","is_primary","current_period_end","monthly_fee_kes")
     VALUES ('ambua-nest','Ambua Nest Realty Property Management','Beavon Atambo','','0722712935','pro','active',true, now() + interval '10 years', 0)
     ON CONFLICT ("slug") DO NOTHING`,
  // Default agency id used to backfill legacy single-tenant rows
  `DO $$
   DECLARE def uuid;
   BEGIN
     SELECT id INTO def FROM "agencies" WHERE "is_primary" = true ORDER BY "created_at" LIMIT 1;
     IF def IS NULL THEN
       INSERT INTO "agencies" ("slug","name","is_primary") VALUES ('ambua-nest','Ambua Nest Realty Property Management',true) RETURNING id INTO def;
     END IF;
     -- plots
     ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "agency_id" uuid REFERENCES "agencies"("id") ON DELETE CASCADE;
     UPDATE "plots" SET "agency_id" = def WHERE "agency_id" IS NULL;
     -- tenants
     ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "agency_id" uuid REFERENCES "agencies"("id") ON DELETE CASCADE;
     UPDATE "tenants" SET "agency_id" = def WHERE "agency_id" IS NULL;
     -- vacant_units
     ALTER TABLE "vacant_units" ADD COLUMN IF NOT EXISTS "agency_id" uuid REFERENCES "agencies"("id") ON DELETE CASCADE;
     UPDATE "vacant_units" SET "agency_id" = def WHERE "agency_id" IS NULL;
     -- payments
     ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "agency_id" uuid REFERENCES "agencies"("id") ON DELETE CASCADE;
     UPDATE "payments" SET "agency_id" = def WHERE "agency_id" IS NULL;
     -- notifications
     ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "agency_id" uuid REFERENCES "agencies"("id") ON DELETE CASCADE;
     UPDATE "notifications" SET "agency_id" = def WHERE "agency_id" IS NULL;
     -- agreements
     ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "agency_id" uuid REFERENCES "agencies"("id") ON DELETE CASCADE;
     UPDATE "agreements" SET "agency_id" = def WHERE "agency_id" IS NULL;
     -- agreement_photos (derive from agreement)
     ALTER TABLE "agreement_photos" ADD COLUMN IF NOT EXISTS "agency_id" uuid REFERENCES "agencies"("id") ON DELETE CASCADE;
     UPDATE "agreement_photos" p SET "agency_id" = a."agency_id" FROM "agreements" a WHERE p."agreement_id" = a."id" AND p."agency_id" IS NULL;
     UPDATE "agreement_photos" SET "agency_id" = def WHERE "agency_id" IS NULL;
     -- settings (one row per agency)
     ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "agency_id" uuid REFERENCES "agencies"("id") ON DELETE CASCADE;
     UPDATE "settings" SET "agency_id" = def WHERE "agency_id" IS NULL;
   END $$`,
  `CREATE INDEX IF NOT EXISTS "plots_agency_idx" ON "plots" ("agency_id")`,
  `CREATE INDEX IF NOT EXISTS "tenants_agency_idx" ON "tenants" ("agency_id")`,
  `CREATE INDEX IF NOT EXISTS "payments_agency_idx" ON "payments" ("agency_id")`,
  `CREATE INDEX IF NOT EXISTS "agreements_agency_idx" ON "agreements" ("agency_id")`,
  `CREATE INDEX IF NOT EXISTS "notifications_agency_idx" ON "notifications" ("agency_id")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "plots_agency_name_uidx" ON "plots" ("agency_id", "name")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "settings_agency_uidx" ON "settings" ("agency_id")`,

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
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "landlord_name" text DEFAULT 'Benedict Nyatangi'`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "management_fee_percent" integer DEFAULT 10`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "caretaker_pin" text DEFAULT '1234'`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "caretaker_room" boolean NOT NULL DEFAULT false`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "caretaker_name" text DEFAULT ''`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "caretaker_phone" text DEFAULT ''`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "caretaker_room_notes" text DEFAULT ''`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "landlord_id_no" text DEFAULT ''`,
  `ALTER TABLE "plots" ADD COLUMN IF NOT EXISTS "landlord_phone" text DEFAULT ''`,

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
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_notice_date" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_notice_via" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_due_date" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_cutoff_time" text DEFAULT '14:00'`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_notice_notes" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_notice_logged_by" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_notice_logged_at" timestamptz`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_notice_ref" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_ack_message" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "vacate_ack_sent_at" timestamptz`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "landlord_notice_ack_at" timestamptz`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "landlord_notice_ack_by" text DEFAULT ''`,
  `ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "national_id" text DEFAULT ''`,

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

  `DROP INDEX IF EXISTS "tenants_active_unit_uidx"`,
  // ---------- tenants: safe dedupe (per agency/plot/unit, Active only) ----------
  // Keeps the record with the most linked payments (ties → earliest created_at), reassigns
  // orphaned payments/agreements/notifications to the survivor, then deletes the duplicates.
  `DO $$
   DECLARE r record; keep uuid; dup uuid;
   BEGIN
     FOR r IN
       SELECT agency_id, lower(trim(plot_name)) AS pn, lower(trim(house_no)) AS un
       FROM "tenants"
       WHERE status = 'Active'
       GROUP BY 1,2,3
       HAVING count(*) > 1
     LOOP
       SELECT t.id INTO keep
       FROM "tenants" t
       WHERE t.agency_id IS NOT DISTINCT FROM r.agency_id
         AND lower(trim(t.plot_name)) = r.pn
         AND lower(trim(t.house_no)) = r.un
         AND t.status = 'Active'
       ORDER BY (SELECT count(*) FROM "payments" p WHERE p.tenant_id = t.id) DESC, t.created_at ASC
       LIMIT 1;

       FOR dup IN
         SELECT t.id FROM "tenants" t
         WHERE t.agency_id IS NOT DISTINCT FROM r.agency_id
           AND lower(trim(t.plot_name)) = r.pn
           AND lower(trim(t.house_no)) = r.un
           AND t.status = 'Active' AND t.id <> keep
       LOOP
         UPDATE "payments" SET tenant_id = keep WHERE tenant_id = dup;
         UPDATE "agreements" SET tenant_id = keep WHERE tenant_id = dup;
         UPDATE "notifications" SET tenant_id = keep WHERE tenant_id = dup;
         DELETE FROM "tenants" WHERE id = dup;
       END LOOP;
     END LOOP;
   END $$`,
  // Enforce it: one ACTIVE tenant per unit per agency (case/space-insensitive).
  `CREATE UNIQUE INDEX "tenants_active_unit_uidx"
     ON "tenants" ("agency_id", lower(trim("plot_name")), lower(trim("house_no")))
     WHERE "status" = 'Active'`,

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
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "sms_verified_at" timestamptz`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "sms_verified_by" text DEFAULT ''`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "sms_verified_amount" integer DEFAULT 0`,
  `ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "sms_verified_snippet" text DEFAULT ''`,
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

  // ---------- agreements ----------
  `CREATE TABLE IF NOT EXISTS "agreements" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "ref_no" text NOT NULL UNIQUE,
    "status" text NOT NULL DEFAULT 'Draft',
    "tenant_id" uuid REFERENCES "tenants"("id") ON DELETE SET NULL,
    "plot_name" text NOT NULL DEFAULT '',
    "house_no" text NOT NULL DEFAULT '',
    "unit_type" text NOT NULL DEFAULT 'Bed Sitter',
    "building" text DEFAULT '',
    "town" text DEFAULT 'Eldoret',
    "agreement_date" text NOT NULL DEFAULT '',
    "start_date" text NOT NULL DEFAULT '',
    "monthly_rent" integer NOT NULL DEFAULT 0,
    "deposit" integer NOT NULL DEFAULT 0,
    "water_type" text NOT NULL DEFAULT 'Postpaid',
    "power_type" text NOT NULL DEFAULT 'Prepaid',
    "pay_account_name" text DEFAULT '',
    "pay_bank" text DEFAULT '',
    "pay_number" text DEFAULT '',
    "pay_account" text DEFAULT '',
    "landlord_name" text DEFAULT '',
    "landlord_id_no" text DEFAULT '',
    "landlord_phone" text DEFAULT '',
    "tenant_name" text NOT NULL DEFAULT '',
    "tenant_id_no" text DEFAULT '',
    "tenant_phone" text DEFAULT '',
    "tenant_signature" text DEFAULT '',
    "tenant_signed_at" timestamptz,
    "tenant_sign_mode" text DEFAULT '',
    "tenant_id_verified" boolean NOT NULL DEFAULT false,
    "tenant_token" text NOT NULL UNIQUE,
    "caretaker_name" text DEFAULT '',
    "caretaker_signature" text DEFAULT '',
    "caretaker_signed_at" timestamptz,
    "caretaker_not_present" boolean NOT NULL DEFAULT false,
    "landlord_signature" text DEFAULT '',
    "landlord_signed_at" timestamptz,
    "landlord_sign_mode" text DEFAULT '',
    "landlord_token" text NOT NULL UNIQUE,
    "agent_name" text DEFAULT '',
    "agent_signature" text DEFAULT '',
    "agent_stamped_at" timestamptz,
    "offline_scan_data" text DEFAULT '',
    "offline_scan_name" text DEFAULT '',
    "offline_scan_uploaded_by" text DEFAULT '',
    "offline_scan_uploaded_at" timestamptz,
    "notes" text DEFAULT '',
    "created_by" text NOT NULL DEFAULT 'admin',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,

  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "tenant_signed_via" text DEFAULT ''`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "caretaker_approved_at" timestamptz`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "landlord_approved_at" timestamptz`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "move_in_approved_at" timestamptz`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "move_in_approved_name" text DEFAULT ''`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "move_in_approved_id_no" text DEFAULT ''`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "move_in_approval_mode" text DEFAULT ''`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "move_in_manifest_hash" text DEFAULT ''`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "move_out_approved_at" timestamptz`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "move_out_approved_name" text DEFAULT ''`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "move_out_approved_id_no" text DEFAULT ''`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "move_out_approval_mode" text DEFAULT ''`,
  `ALTER TABLE "agreements" ADD COLUMN IF NOT EXISTS "move_out_manifest_hash" text DEFAULT ''`,

  // ---------- role-name repair: LANDLORD = Benedict Nyatangi, AGENT = Beavon Atambo ----------
  // Any agreement still carrying the agent's name (or a blank) in the LANDLORD block is corrected.
  // Block 4 (Agency / Agent) keeps "Beavon Atambo".
  `UPDATE "agreements" SET "landlord_name" = 'Benedict Nyatangi', "updated_at" = now()
     WHERE "landlord_name" IS NULL OR trim("landlord_name") = '' OR "landlord_name" ILIKE '%Beavon%'`,
  `UPDATE "agreements" SET "agent_name" = 'Beavon Atambo', "updated_at" = now()
     WHERE "agent_name" IS NULL OR trim("agent_name") = ''`,
  `UPDATE "plots" SET "landlord_name" = 'Benedict Nyatangi'
     WHERE "landlord_name" IS NULL OR trim("landlord_name") = '' OR "landlord_name" ILIKE '%Beavon%'`,
  `UPDATE "settings" SET "landlord_name" = 'Benedict Nyatangi'
     WHERE "landlord_name" IS NULL OR trim("landlord_name") = '' OR "landlord_name" ILIKE '%Beavon%'`,

  // ---------- agreement_photos (append-only evidence) ----------
  `CREATE TABLE IF NOT EXISTS "agreement_photos" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "agreement_id" uuid NOT NULL REFERENCES "agreements"("id") ON DELETE CASCADE,
    "stage" text NOT NULL DEFAULT 'move_in',
    "image_data" text NOT NULL,
    "sha256" text NOT NULL,
    "bytes" integer NOT NULL DEFAULT 0,
    "mime_type" text DEFAULT 'image/jpeg',
    "caption" text DEFAULT '',
    "plot_name" text NOT NULL DEFAULT '',
    "house_no" text NOT NULL DEFAULT '',
    "uploader_role" text NOT NULL DEFAULT 'admin',
    "uploader_name" text DEFAULT '',
    "original_file_date" timestamptz,
    "original_file_name" text DEFAULT '',
    "device_stamp_text" text DEFAULT '',
    "uploaded_at" timestamptz NOT NULL DEFAULT now(),
    "locked" boolean NOT NULL DEFAULT false,
    "locked_at" timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS "agreement_photos_agreement_idx" ON "agreement_photos" ("agreement_id", "stage")`,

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
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "landlord_name" text DEFAULT 'Benedict Nyatangi'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "management_fee_percent" integer DEFAULT 10`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "caretaker_pin" text DEFAULT '1234'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "admin_pin" text DEFAULT '1234'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "landlord_pin" text DEFAULT '1234'`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "logo_data" text DEFAULT ''`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "sms_webhook_key" text DEFAULT ''`,
  `ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "stamp_data" text DEFAULT ''`,
  `INSERT INTO "settings" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING`,
];

/** Columns the code requires — used to report what is missing. */
export const REQUIRED_COLUMNS: Record<string, string[]> = {
  plots: ["id", "name", "location", "landlord_bank", "landlord_paybill", "landlord_account", "landlord_name", "management_fee_percent", "caretaker_pin", "caretaker_room", "caretaker_name", "caretaker_phone", "caretaker_room_notes", "landlord_id_no", "landlord_phone", "created_at"],
  tenants: ["id", "agency_id", "plot_id", "plot_name", "house_no", "full_name", "phone", "monthly_rent", "security_deposit", "move_in_date", "status", "notice_date", "expected_move_out", "notice_notes", "rent_due_day", "electricity_bill", "water_bill", "penalty_amount", "unit_type", "caretaker_room", "caretaker_room_notes", "caretaker_name", "caretaker_phone", "water_type", "water_meter_no", "power_type", "power_meter_no", "onboarded_by", "vacate_request_status", "vacate_request_date", "vacate_request_notes", "vacate_requested_by", "vacate_requested_at", "vacate_review_note", "vacate_notice_date", "vacate_notice_via", "vacate_due_date", "vacate_cutoff_time", "vacate_notice_notes", "vacate_notice_logged_by", "vacate_notice_logged_at", "vacate_notice_ref", "vacate_ack_message", "vacate_ack_sent_at", "landlord_notice_ack_at", "landlord_notice_ack_by", "national_id", "created_at", "updated_at"],
  vacant_units: ["id", "agency_id", "plot_name", "house_no", "unit_type", "monthly_rent", "status", "notes", "caretaker_room", "caretaker_room_notes", "water_type", "water_meter_no", "power_type", "power_meter_no", "created_at", "updated_at"],
  payments: ["id", "agency_id", "tenant_id", "plot_name", "house_no", "tenant_name", "phone", "amount", "for_month", "channel", "txn_code", "receipt_code", "payment_date", "notes", "status", "approved_at", "review_note", "payer_phone", "paid_time", "mpesa_message", "submitted_by", "sms_verified_at", "sms_verified_by", "sms_verified_amount", "sms_verified_snippet", "created_at"],
  notifications: ["id", "agency_id", "type", "title", "message", "recipient_role", "plot_name", "house_no", "tenant_name", "phone", "amount", "payment_id", "tenant_id", "status", "read_at", "created_at"],
  agreements: ["id", "agency_id", "ref_no", "status", "tenant_id", "plot_name", "house_no", "unit_type", "agreement_date", "start_date", "monthly_rent", "deposit", "water_type", "power_type", "tenant_name", "tenant_token", "landlord_token", "tenant_signed_via", "caretaker_approved_at", "landlord_approved_at", "move_in_approved_at", "move_out_approved_at", "move_in_manifest_hash", "move_out_manifest_hash", "created_at"],
  agreement_photos: ["id", "agreement_id", "stage", "image_data", "sha256", "bytes", "uploader_role", "uploaded_at", "locked", "locked_at"],
  settings: ["id", "agency_id", "agency_name", "manager_name", "phone", "location", "message_template", "reminder_template", "paybill_bank", "paybill_number", "paybill_account", "paybill_name", "landlord_bank", "landlord_paybill", "landlord_account", "landlord_name", "management_fee_percent", "caretaker_pin", "admin_pin", "landlord_pin", "logo_data", "stamp_data", "sms_webhook_key", "updated_at"],
};

export type SchemaReport = { ok: boolean; missingTables: string[]; missingColumns: Record<string, string[]> };

/** Compare live information_schema against REQUIRED_COLUMNS. */
export async function checkSchema(): Promise<SchemaReport> {
  const res: any = await db.execute(sql`
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name IN ('plots','tenants','vacant_units','payments','notifications','settings','agreements','agreement_photos','agencies','till_receipts','renewal_claims')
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
