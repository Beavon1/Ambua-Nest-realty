import { sql } from "drizzle-orm";
import {
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const money = (name: string) => numeric(name, { precision: 12, scale: 2, mode: "number" });

export const agencies = pgTable("agencies", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull().unique(),
  billingPhone: text("billing_phone").notNull().default(""),
  billingEmail: text("billing_email").notNull().default(""),
  suspended: integer("suspended").notNull().default(0),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }).notNull(),
  paidUntil: timestamp("paid_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  agencyId: integer("agency_id"),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("owner"), // owner | platform
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  token: text("token").primaryKey(),
  userId: integer("user_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const plots = pgTable(
  "plots",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    name: text("name").notNull(),
    location: text("location").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("plots_agency_name_uq").on(t.agencyId, t.name)],
);

export const units = pgTable(
  "units",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    plotId: integer("plot_id").notNull(),
    unitNumber: text("unit_number").notNull(),
    rent: money("rent").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("units_agency_plot_unit_uq").on(t.agencyId, t.plotId, t.unitNumber)],
);

export const tenants = pgTable(
  "tenants",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    plotId: integer("plot_id").notNull(),
    unitId: integer("unit_id").notNull(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    idNumber: text("id_number").notNull().default(""),
    rent: money("rent").notNull().default(0),
    moveInDate: text("move_in_date").notNull(),
    status: text("status").notNull().default("active"), // active | vacated
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One ACTIVE tenant per unit, scoped by agency + plot + unit.
    uniqueIndex("tenants_active_unit_uq")
      .on(t.agencyId, t.plotId, t.unitId)
      .where(sql`${t.status} = 'active'`),
    index("tenants_agency_idx").on(t.agencyId),
  ],
);

export const rentPayments = pgTable(
  "rent_payments",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    tenantId: integer("tenant_id").notNull(),
    amount: money("amount").notNull(),
    method: text("method").notNull().default("mpesa"),
    reference: text("reference"),
    paidOn: text("paid_on").notNull(),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("rent_payments_agency_ref_uq")
      .on(t.agencyId, t.reference)
      .where(sql`${t.reference} is not null`),
    index("rent_payments_agency_idx").on(t.agencyId),
  ],
);

// Subscription payments received on the platform Till / Paybill (via SMS forwarder).
export const subscriptionPayments = pgTable("subscription_payments", {
  id: serial("id").primaryKey(),
  agencyId: integer("agency_id"),
  channel: text("channel").notNull().default("till"), // till | paybill
  txCode: text("tx_code").notNull().unique(),
  amount: money("amount").notNull(),
  payerName: text("payer_name").notNull().default(""),
  payerPhone: text("payer_phone").notNull().default(""),
  rawText: text("raw_text").notNull().default(""),
  smsDate: text("sms_date").notNull().default(""),
  status: text("status").notNull().default("unmatched"), // applied | partial | unmatched
  monthsCredited: integer("months_credited").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Till SMS receipts: every M-Pesa Till / Equity SMS received by the platform webhook,
// plus how it was matched to an agency / renewal claim.
// ---------------------------------------------------------------------------
export const tillReceipts = pgTable(
  "till_receipts",
  {
    id: serial("id").primaryKey(),
    receiptCode: text("receipt_code").notNull(), // M-Pesa / bank transaction code
    amount: money("amount").notNull().default(0),
    senderPhone: text("sender_phone").notNull().default(""),
    senderName: text("sender_name").notNull().default(""),
    rawText: text("raw_text").notNull().default(""),
    channel: text("channel").notNull().default("till"), // till | paybill
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    matchedAgencyId: integer("matched_agency_id"),
    matchedClaimId: integer("matched_claim_id"),
    status: text("status").notNull().default("unmatched"), // unmatched | matched | applied | partial
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("till_receipts_receipt_code_uq").on(t.receiptCode),
    index("till_receipts_agency_idx").on(t.matchedAgencyId),
  ],
);

// ---------------------------------------------------------------------------
// Vacant units register (listing / vacate records), always scoped by agency.
// ---------------------------------------------------------------------------
export const UNIT_TYPES = [
  "single room",
  "bedsitter",
  "studio",
  "1 bedroom",
  "2 bedroom",
  "3 bedroom",
  "maisonette",
  "shop",
  "office",
  "other",
] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const METER_TYPES = ["prepaid", "postpaid", "shared", "none"] as const;
export type MeterType = (typeof METER_TYPES)[number];

export const vacantUnits = pgTable(
  "vacant_units",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    plotId: integer("plot_id").notNull(),
    unitNumber: text("unit_number").notNull(),
    unitType: text("unit_type").notNull().default("single room"),
    rent: money("rent").notNull().default(0),
    deposit: money("deposit").notNull().default(0),
    meterType: text("meter_type").notNull().default("prepaid"),
    meterNumber: text("meter_number").notNull().default(""),
    status: text("status").notNull().default("vacant"), // vacant | let | withdrawn
    notes: text("notes").notNull().default(""),
    vacatedAt: timestamp("vacated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One open vacancy per agency + plot + unit (prevents duplicate listings).
    uniqueIndex("vacant_units_open_uq")
      .on(t.agencyId, t.plotId, t.unitNumber)
      .where(sql`${t.status} = 'vacant'`),
    index("vacant_units_agency_idx").on(t.agencyId),
  ],
);
// Compatibility exports so routes referencing legacy/extended schema symbols compile cleanly
export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  agencyId: integer("agency_id"),
  tenantId: integer("tenant_id"),
  plotId: integer("plot_id"),
  amount: integer("amount").default(0).notNull(),
  method: text("method").default("mpesa").notNull(),
  reference: text("reference"),
  phone: text("phone"),
  status: text("status").default("completed").notNull(),
  monthFor: text("month_for"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const settings = pgTable("settings", {
  id: serial("id").primaryKey(),
  agencyId: integer("agency_id"),
  key: text("key").notNull(),
  value: text("value").default("").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const renewalClaims = pgTable("renewal_claims", {
  id: serial("id").primaryKey(),
  agencyId: integer("agency_id"),
  planCode: text("plan_code"),
  amount: integer("amount").default(0).notNull(),
  reference: text("reference"),
  phone: text("phone"),
  status: text("status").default("pending").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const tillReceipts = pgTable("till_receipts", {
  id: serial("id").primaryKey(),
  agencyId: integer("agency_id"),
  tillNumber: text("till_number"),
  receiptCode: text("receipt_code"),
  amount: integer("amount").default(0).notNull(),
  payerName: text("payer_name"),
  payerPhone: text("payer_phone"),
  matchedTenantId: integer("matched_tenant_id"),
  status: text("status").default("unmatched").notNull(),
  rawPayload: text("raw_payload"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});
export const notifications = pgTable("notifications", {
  id: text("id").primaryKey(),
  agencyId: text("agency_id"),
  recipientId: text("recipient_id"),
  recipientRole: text("recipient_role"),
  channel: text("channel"),
  title: text("title"),
  message: text("message"),
  status: text("status"),
  metadataJson: text("metadata_json"),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow(),
});
