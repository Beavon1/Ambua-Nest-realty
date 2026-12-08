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
