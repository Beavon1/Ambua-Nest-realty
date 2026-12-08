import { pool } from "@/db";

/**
 * Idempotent startup initializer for tables that must exist even when `drizzle-kit push`
 * has not been run (e.g. fresh Render deploys). Safe on live data: only CREATE ... IF NOT EXISTS
 * and ADD COLUMN IF NOT EXISTS; never drops or rewrites anything.
 */
const STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS till_receipts (
    id serial PRIMARY KEY,
    receipt_code text NOT NULL,
    amount numeric(12,2) NOT NULL DEFAULT 0,
    sender_phone text NOT NULL DEFAULT '',
    sender_name text NOT NULL DEFAULT '',
    raw_text text NOT NULL DEFAULT '',
    channel text NOT NULL DEFAULT 'till',
    received_at timestamptz NOT NULL DEFAULT now(),
    matched_agency_id integer,
    matched_claim_id integer,
    status text NOT NULL DEFAULT 'unmatched',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  // Upgrade older/partial tables in place (no data loss).
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS receipt_code text`,
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS amount numeric(12,2) NOT NULL DEFAULT 0`,
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS sender_phone text NOT NULL DEFAULT ''`,
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS sender_name text NOT NULL DEFAULT ''`,
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS raw_text text NOT NULL DEFAULT ''`,
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'till'`,
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS received_at timestamptz NOT NULL DEFAULT now()`,
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS matched_agency_id integer`,
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS matched_claim_id integer`,
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'unmatched'`,
  `ALTER TABLE till_receipts ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now()`,
  `CREATE UNIQUE INDEX IF NOT EXISTS till_receipts_receipt_code_uq ON till_receipts (receipt_code)`,
  `CREATE INDEX IF NOT EXISTS till_receipts_agency_idx ON till_receipts (matched_agency_id)`,

  `CREATE TABLE IF NOT EXISTS vacant_units (
    id serial PRIMARY KEY,
    agency_id integer NOT NULL,
    plot_id integer NOT NULL,
    unit_number text NOT NULL,
    unit_type text NOT NULL DEFAULT 'single room',
    rent numeric(12,2) NOT NULL DEFAULT 0,
    deposit numeric(12,2) NOT NULL DEFAULT 0,
    meter_type text NOT NULL DEFAULT 'prepaid',
    meter_number text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'vacant',
    notes text NOT NULL DEFAULT '',
    vacated_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE vacant_units ADD COLUMN IF NOT EXISTS unit_type text NOT NULL DEFAULT 'single room'`,
  `ALTER TABLE vacant_units ADD COLUMN IF NOT EXISTS rent numeric(12,2) NOT NULL DEFAULT 0`,
  `ALTER TABLE vacant_units ADD COLUMN IF NOT EXISTS deposit numeric(12,2) NOT NULL DEFAULT 0`,
  `ALTER TABLE vacant_units ADD COLUMN IF NOT EXISTS meter_type text NOT NULL DEFAULT 'prepaid'`,
  `ALTER TABLE vacant_units ADD COLUMN IF NOT EXISTS meter_number text NOT NULL DEFAULT ''`,
  `ALTER TABLE vacant_units ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'vacant'`,
  `ALTER TABLE vacant_units ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT ''`,
  `ALTER TABLE vacant_units ADD COLUMN IF NOT EXISTS vacated_at timestamptz`,
  `ALTER TABLE vacant_units ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now()`,
  `CREATE UNIQUE INDEX IF NOT EXISTS vacant_units_open_uq ON vacant_units (agency_id, plot_id, unit_number) WHERE status = 'vacant'`,
  `CREATE INDEX IF NOT EXISTS vacant_units_agency_idx ON vacant_units (agency_id)`,
];

export async function ensureSchema() {
  for (const stmt of STATEMENTS) {
    try {
      await pool.query(stmt);
    } catch (e) {
      // Never block boot (e.g. pre-existing duplicate rows preventing a unique index).
      console.error("[db-init] skipped:", stmt.split("\n")[0].slice(0, 80), "-", e instanceof Error ? e.message : e);
    }
  }
}
