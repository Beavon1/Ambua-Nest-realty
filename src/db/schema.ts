import { pgTable, text, integer, serial, timestamp, boolean } from "drizzle-orm/pg-core";
import { randomUUID } from "crypto";

export const UNIT_TYPES = [
  "Bedsitter",
  "One Bedroom",
  "Two Bedroom",
  "Three Bedroom",
  "Shop",
  "Office",
  "Studio",
] as const;

export const METER_TYPES = ["Token", "Postpaid", "Sub-meter", "Flat Rate"] as const;

export const agencies = pgTable("agencies", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  name: text("name").notNull(),
  slug: text("slug"),
  ownerName: text("owner_name"),
  phone: text("phone"),
  email: text("email"),
  plan: text("plan"),
  planCode: text("plan_code"),
  status: text("status").default("active").notNull(),
  subscriptionStatus: text("subscription_status"),
  monthlyFeeKes: integer("monthly_fee_kes").default(0).notNull(),
  graceDays: integer("grace_days").default(7).notNull(),
  notes: text("notes"),
  isPrimary: boolean("is_primary").default(false).notNull(),
  platformWebhookKey: text("platform_webhook_key"),
  currentPeriodEnd: timestamp("current_period_end"),
  trialEndsAt: timestamp("trial_ends_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export type AgencyRow = typeof agencies.$inferSelect;

export const plots = pgTable("plots", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  name: text("name").notNull(),
  location: text("location"),
  landlordName: text("landlord_name"),
  landlordPhone: text("landlord_phone"),
  commissionRate: integer("commission_rate"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const tenants = pgTable("tenants", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  plotId: text("plot_id"),
  fullName: text("full_name").notNull(),
  phone: text("phone"),
  email: text("email"),
  idNumber: text("id_number"),
  unitNumber: text("unit_number"),
  unitType: text("unit_type"),
  meterType: text("meter_type"),
  rentAmount: integer("rent_amount").default(0).notNull(),
  depositAmount: integer("deposit_amount").default(0).notNull(),
  waterBalance: integer("water_balance").default(0).notNull(),
  electricityBalance: integer("electricity_balance").default(0).notNull(),
  rentArrears: integer("rent_arrears").default(0).notNull(),
  status: text("status").default("active").notNull(),
  moveInDate: text("move_in_date"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const vacantUnits = pgTable("vacant_units", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  plotId: text("plot_id"),
  unitNumber: text("unit_number").notNull(),
  unitType: text("unit_type"),
  meterType: text("meter_type"),
  rentAmount: integer("rent_amount").default(0).notNull(),
  depositAmount: integer("deposit_amount").default(0).notNull(),
  status: text("status").default("vacant").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const units = pgTable("units", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  plotId: text("plot_id"),
  unitNumber: text("unit_number").notNull(),
  unitType: text("unit_type"),
  meterType: text("meter_type"),
  rentAmount: integer("rent_amount").default(0).notNull(),
  depositAmount: integer("deposit_amount").default(0).notNull(),
  status: text("status").default("vacant").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const payments = pgTable("payments", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  tenantId: text("tenant_id"),
  tenantName: text("tenant_name"),
  plotId: text("plot_id"),
  plotName: text("plot_name"),
  houseNo: text("house_no"),
  amount: integer("amount").default(0).notNull(),
  paymentMethod: text("payment_method"),
  referenceCode: text("reference_code"),
  receiptCode: text("receipt_code"),
  paymentType: text("payment_type").default("rent").notNull(),
  billingMonth: text("billing_month"),
  status: text("status").default("pending").notNull(),
  notes: text("notes"),
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const rentPayments = pgTable("rent_payments", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  tenantId: text("tenant_id"),
  tenantName: text("tenant_name"),
  plotId: text("plot_id"),
  plotName: text("plot_name"),
  houseNo: text("house_no"),
  amount: integer("amount").default(0).notNull(),
  paymentMethod: text("payment_method"),
  referenceCode: text("reference_code"),
  receiptCode: text("receipt_code"),
  paymentType: text("payment_type").default("rent").notNull(),
  billingMonth: text("billing_month"),
  status: text("status").default("pending").notNull(),
  notes: text("notes"),
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const subscriptionPayments = pgTable("subscription_payments", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  planCode: text("plan_code"),
  amount: integer("amount").default(0).notNull(),
  paymentMethod: text("payment_method"),
  referenceCode: text("reference_code"),
  status: text("status").default("pending").notNull(),
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const agreements = pgTable("agreements", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  tenantId: text("tenant_id"),
  plotId: text("plot_id"),
  title: text("title"),
  content: text("content"),
  termsJson: text("terms_json"),
  documentHash: text("document_hash"),
  signedByTenant: integer("signed_by_tenant").default(0).notNull(),
  signedAt: timestamp("signed_at"),
  signerName: text("signer_name"),
  signerPhone: text("signer_phone"),
  signerIp: text("signer_ip"),
  status: text("status").default("draft").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const agreementPhotos = pgTable("agreement_photos", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  agreementId: text("agreement_id"),
  category: text("category").default("move_in").notNull(),
  caption: text("caption"),
  imageData: text("image_data"),
  takenAt: timestamp("taken_at").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const settings = pgTable("settings", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  key: text("key").notNull(),
  value: text("value"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const renewalClaims = pgTable("renewal_claims", {
  id: serial("id").primaryKey(),
  agencyId: text("agency_id"),
  planCode: text("plan_code"),
  months: integer("months").default(1).notNull(),
  amount: integer("amount").default(0).notNull(),
  reference: text("reference"),
  mpesaCode: text("mpesa_code"),
  phone: text("phone"),
  status: text("status").default("pending").notNull(),
  notes: text("notes"),
  note: text("note"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const tillReceipts = pgTable("till_receipts", {
  id: serial("id").primaryKey(),
  agencyId: text("agency_id"),
  redeemedByAgencyId: text("redeemed_by_agency_id"),
  tillNumber: text("till_number"),
  receiptCode: text("receipt_code"),
  mpesaCode: text("mpesa_code"),
  amount: integer("amount").default(0).notNull(),
  payerName: text("payer_name"),
  payerPhone: text("payer_phone"),
  matchedTenantId: text("matched_tenant_id"),
  status: text("status").default("unmatched").notNull(),
  rawPayload: text("raw_payload"),
  rawSms: text("raw_sms"),
  receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow(),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  recipientId: text("recipient_id"),
  recipientRole: text("recipient_role"),
  type: text("type"),
  channel: text("channel"),
  title: text("title"),
  message: text("message"),
  status: text("status"),
  metadataJson: text("metadata_json"),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const users = pgTable("users", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  agencyId: text("agency_id"),
  fullName: text("full_name"),
  name: text("name"),
  email: text("email"),
  phone: text("phone"),
  role: text("role").default("admin").notNull(),
  passwordHash: text("password_hash"),
  status: text("status").default("active").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey().$defaultFn(() => randomUUID()),
  token: text("token"),
  userId: text("user_id"),
  agencyId: text("agency_id"),
  role: text("role"),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow(),
});
