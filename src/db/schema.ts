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

export const payments = pgTable(
  "payments",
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

/** Backwards-compatible alias (this table is `payments`; never renamed in the database). */
export const rentPayments = payments;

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

// ---------------------------------------------------------------------------
// Per-agency settings (key/value), e.g. receipt footer, rent due day, SMS toggles.
// ---------------------------------------------------------------------------
export const settings = pgTable(
  "settings",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull().default(""),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("settings_agency_key_uq").on(t.agencyId, t.key)],
);

// Agency subscription renewal claims ("I paid, please verify"), matched against till_receipts.
export const renewalClaims = pgTable(
  "renewal_claims",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    amount: money("amount").notNull().default(0),
    mpesaCode: text("mpesa_code").notNull().default(""),
    payerPhone: text("payer_phone").notNull().default(""),
    months: integer("months").notNull().default(1),
    note: text("note").notNull().default(""),
    status: text("status").notNull().default("pending"), // pending | approved | rejected
    tillReceiptId: integer("till_receipt_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("renewal_claims_agency_idx").on(t.agencyId)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    userId: integer("user_id"),
    kind: text("kind").notNull().default("info"),
    title: text("title").notNull().default(""),
    body: text("body").notNull().default(""),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_agency_idx").on(t.agencyId)],
);

// Tenancy agreements (token powers the tenant "sign-only" link).
export const agreements = pgTable(
  "agreements",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    tenantId: integer("tenant_id").notNull(),
    token: text("token").notNull(),
    status: text("status").notNull().default("draft"), // draft | sent | signed
    terms: text("terms").notNull().default(""),
    signedName: text("signed_name").notNull().default(""),
    signatureData: text("signature_data").notNull().default(""),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("agreements_token_uq").on(t.token), index("agreements_agency_idx").on(t.agencyId)],
);

export const agreementPhotos = pgTable(
  "agreement_photos",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    agreementId: integer("agreement_id").notNull(),
    url: text("url").notNull().default(""), // URL or data URI
    caption: text("caption").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("agreement_photos_agency_idx").on(t.agencyId)],
);

export const vacateNotices = pgTable(
  "vacate_notices",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    tenantId: integer("tenant_id").notNull(),
    noticeDate: text("notice_date").notNull(),
    vacateDate: text("vacate_date").notNull(),
    reason: text("reason").notNull().default(""),
    status: text("status").notNull().default("pending"), // pending | acknowledged | completed | cancelled
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("vacate_notices_agency_idx").on(t.agencyId)],
);

// Caretaker house photos (move-in / condition photos).
export const housePhotos = pgTable(
  "house_photos",
  {
    id: serial("id").primaryKey(),
    agencyId: integer("agency_id").notNull(),
    plotId: integer("plot_id"),
    unitId: integer("unit_id"),
    url: text("url").notNull().default(""), // URL or data URI
    caption: text("caption").notNull().default(""),
    uploadedBy: text("uploaded_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("house_photos_agency_idx").on(t.agencyId)],
);
