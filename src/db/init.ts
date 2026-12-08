import { pool } from "@/db";

/**
 * Idempotent startup initializer. Guarantees every table in schema.ts exists, even when
 * `drizzle-kit push` has not been run (fresh Render deploys).
 *
 * Safety rules (live data is never touched):
 *  - CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS only.
 *  - ADD COLUMN IF NOT EXISTS (additive, always with a DEFAULT or nullable) so older live tables
 *    gain any missing column. No DROP, no type changes, no renames, no data rewrites.
 *  - Every statement is isolated: a failure (e.g. duplicate rows blocking a unique index) is logged
 *    and skipped; it never blocks boot.
 */
type Spec = { table: string; columns: string[]; indexes?: string[] };

const T = "timestamptz NOT NULL DEFAULT now()";
const M = "numeric(12,2) NOT NULL DEFAULT 0";
const TXT = "text NOT NULL DEFAULT ''";

const SPECS: Spec[] = [
  {
    table: "agencies",
    columns: [
      "id serial PRIMARY KEY",
      "name text NOT NULL DEFAULT ''",
      "code text NOT NULL DEFAULT ''",
      `billing_phone ${TXT}`,
      `billing_email ${TXT}`,
      "suspended integer NOT NULL DEFAULT 0",
      "trial_ends_at timestamptz NOT NULL DEFAULT now()",
      "paid_until timestamptz",
      `created_at ${T}`,
    ],
    indexes: ["CREATE UNIQUE INDEX IF NOT EXISTS agencies_code_unique ON agencies (code)"],
  },
  {
    table: "users",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer",
      `name ${TXT}`,
      "email text NOT NULL DEFAULT ''",
      `password_hash ${TXT}`,
      "role text NOT NULL DEFAULT 'owner'",
      `created_at ${T}`,
    ],
    indexes: ["CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (email)"],
  },
  {
    table: "sessions",
    columns: ["token text PRIMARY KEY", "user_id integer NOT NULL DEFAULT 0", "expires_at timestamptz NOT NULL DEFAULT now()"],
  },
  {
    table: "plots",
    columns: ["id serial PRIMARY KEY", "agency_id integer NOT NULL DEFAULT 0", `name ${TXT}`, `location ${TXT}`, `created_at ${T}`],
    indexes: ["CREATE UNIQUE INDEX IF NOT EXISTS plots_agency_name_uq ON plots (agency_id, name)"],
  },
  {
    table: "units",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer NOT NULL DEFAULT 0",
      "plot_id integer NOT NULL DEFAULT 0",
      `unit_number ${TXT}`,
      `rent ${M}`,
      `created_at ${T}`,
    ],
    indexes: ["CREATE UNIQUE INDEX IF NOT EXISTS units_agency_plot_unit_uq ON units (agency_id, plot_id, unit_number)"],
  },
  {
    table: "tenants",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer NOT NULL DEFAULT 0",
      "plot_id integer NOT NULL DEFAULT 0",
      "unit_id integer NOT NULL DEFAULT 0",
      `name ${TXT}`,
      `phone ${TXT}`,
      `id_number ${TXT}`,
      `rent ${M}`,
      "move_in_date text NOT NULL DEFAULT ''",
      "status text NOT NULL DEFAULT 'active'",
      `created_at ${T}`,
    ],
    indexes: [
      "CREATE UNIQUE INDEX IF NOT EXISTS tenants_active_unit_uq ON tenants (agency_id, plot_id, unit_id) WHERE status = 'active'",
      "CREATE INDEX IF NOT EXISTS tenants_agency_idx ON tenants (agency_id)",
    ],
  },
  {
    table: "payments",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer NOT NULL DEFAULT 0",
      "tenant_id integer NOT NULL DEFAULT 0",
      "amount numeric(12,2) NOT NULL DEFAULT 0",
      "method text NOT NULL DEFAULT 'mpesa'",
      "reference text",
      "paid_on text NOT NULL DEFAULT ''",
      `note ${TXT}`,
      `created_at ${T}`,
    ],
    indexes: [
      "CREATE UNIQUE INDEX IF NOT EXISTS rent_payments_agency_ref_uq ON payments (agency_id, reference) WHERE reference IS NOT NULL",
      "CREATE INDEX IF NOT EXISTS rent_payments_agency_idx ON payments (agency_id)",
    ],
  },
  {
    table: "subscription_payments",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer",
      "channel text NOT NULL DEFAULT 'till'",
      "tx_code text NOT NULL DEFAULT ''",
      `amount ${M}`,
      `payer_name ${TXT}`,
      `payer_phone ${TXT}`,
      `raw_text ${TXT}`,
      `sms_date ${TXT}`,
      "status text NOT NULL DEFAULT 'unmatched'",
      "months_credited integer NOT NULL DEFAULT 0",
      `created_at ${T}`,
    ],
    indexes: ["CREATE UNIQUE INDEX IF NOT EXISTS subscription_payments_tx_code_unique ON subscription_payments (tx_code)"],
  },
  {
    table: "till_receipts",
    columns: [
      "id serial PRIMARY KEY",
      "receipt_code text NOT NULL DEFAULT ''",
      `amount ${M}`,
      `sender_phone ${TXT}`,
      `sender_name ${TXT}`,
      `raw_text ${TXT}`,
      "channel text NOT NULL DEFAULT 'till'",
      `received_at ${T}`,
      "matched_agency_id integer",
      "matched_claim_id integer",
      "status text NOT NULL DEFAULT 'unmatched'",
      `created_at ${T}`,
    ],
    indexes: [
      "CREATE UNIQUE INDEX IF NOT EXISTS till_receipts_receipt_code_uq ON till_receipts (receipt_code)",
      "CREATE INDEX IF NOT EXISTS till_receipts_agency_idx ON till_receipts (matched_agency_id)",
    ],
  },
  {
    table: "vacant_units",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer NOT NULL DEFAULT 0",
      "plot_id integer NOT NULL DEFAULT 0",
      `unit_number ${TXT}`,
      "unit_type text NOT NULL DEFAULT 'single room'",
      `rent ${M}`,
      `deposit ${M}`,
      "meter_type text NOT NULL DEFAULT 'prepaid'",
      `meter_number ${TXT}`,
      "status text NOT NULL DEFAULT 'vacant'",
      `notes ${TXT}`,
      "vacated_at timestamptz",
      `created_at ${T}`,
    ],
    indexes: [
      "CREATE UNIQUE INDEX IF NOT EXISTS vacant_units_open_uq ON vacant_units (agency_id, plot_id, unit_number) WHERE status = 'vacant'",
      "CREATE INDEX IF NOT EXISTS vacant_units_agency_idx ON vacant_units (agency_id)",
    ],
  },
  {
    table: "settings",
    columns: ["id serial PRIMARY KEY", "agency_id integer NOT NULL DEFAULT 0", `key ${TXT}`, `value ${TXT}`, `updated_at ${T}`],
    indexes: ["CREATE UNIQUE INDEX IF NOT EXISTS settings_agency_key_uq ON settings (agency_id, key)"],
  },
  {
    table: "renewal_claims",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer NOT NULL DEFAULT 0",
      `amount ${M}`,
      `mpesa_code ${TXT}`,
      `payer_phone ${TXT}`,
      "months integer NOT NULL DEFAULT 1",
      `note ${TXT}`,
      "status text NOT NULL DEFAULT 'pending'",
      "till_receipt_id integer",
      `created_at ${T}`,
      "resolved_at timestamptz",
    ],
    indexes: ["CREATE INDEX IF NOT EXISTS renewal_claims_agency_idx ON renewal_claims (agency_id)"],
  },
  {
    table: "notifications",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer NOT NULL DEFAULT 0",
      "user_id integer",
      "kind text NOT NULL DEFAULT 'info'",
      `title ${TXT}`,
      `body ${TXT}`,
      "read_at timestamptz",
      `created_at ${T}`,
    ],
    indexes: ["CREATE INDEX IF NOT EXISTS notifications_agency_idx ON notifications (agency_id)"],
  },
  {
    table: "agreements",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer NOT NULL DEFAULT 0",
      "tenant_id integer NOT NULL DEFAULT 0",
      "token text NOT NULL DEFAULT ''",
      "status text NOT NULL DEFAULT 'draft'",
      `terms ${TXT}`,
      `signed_name ${TXT}`,
      `signature_data ${TXT}`,
      "signed_at timestamptz",
      `created_at ${T}`,
    ],
    indexes: [
      "CREATE UNIQUE INDEX IF NOT EXISTS agreements_token_uq ON agreements (token)",
      "CREATE INDEX IF NOT EXISTS agreements_agency_idx ON agreements (agency_id)",
    ],
  },
  {
    table: "agreement_photos",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer NOT NULL DEFAULT 0",
      "agreement_id integer NOT NULL DEFAULT 0",
      `url ${TXT}`,
      `caption ${TXT}`,
      `created_at ${T}`,
    ],
    indexes: ["CREATE INDEX IF NOT EXISTS agreement_photos_agency_idx ON agreement_photos (agency_id)"],
  },
  {
    table: "vacate_notices",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer NOT NULL DEFAULT 0",
      "tenant_id integer NOT NULL DEFAULT 0",
      "notice_date text NOT NULL DEFAULT ''",
      "vacate_date text NOT NULL DEFAULT ''",
      `reason ${TXT}`,
      "status text NOT NULL DEFAULT 'pending'",
      `created_at ${T}`,
    ],
    indexes: ["CREATE INDEX IF NOT EXISTS vacate_notices_agency_idx ON vacate_notices (agency_id)"],
  },
  {
    table: "house_photos",
    columns: [
      "id serial PRIMARY KEY",
      "agency_id integer NOT NULL DEFAULT 0",
      "plot_id integer",
      "unit_id integer",
      `url ${TXT}`,
      `caption ${TXT}`,
      `uploaded_by ${TXT}`,
      `created_at ${T}`,
    ],
    indexes: ["CREATE INDEX IF NOT EXISTS house_photos_agency_idx ON house_photos (agency_id)"],
  },
];

function statements() {
  const out: string[] = [];
  for (const s of SPECS) {
    out.push(`CREATE TABLE IF NOT EXISTS ${s.table} (\n  ${s.columns.join(",\n  ")}\n)`);
    for (const c of s.columns) {
      if (/PRIMARY KEY/i.test(c)) continue; // PK only exists on create
      out.push(`ALTER TABLE ${s.table} ADD COLUMN IF NOT EXISTS ${c}`);
    }
    out.push(...(s.indexes ?? []));
  }
  return out;
}

export async function ensureSchema() {
  for (const stmt of statements()) {
    try {
      await pool.query(stmt);
    } catch (e) {
      console.error("[db-init] skipped:", stmt.split("\n")[0].slice(0, 90), "-", e instanceof Error ? e.message : e);
    }
  }
}
