import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";

export const agencies = pgTable("agencies", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  tagline: text("tagline").notNull().default("Where every nest becomes a home"),
  location: text("location").notNull().default("Eldoret"),
  managerName: text("manager_name").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull().default(""),
  plan: text("plan").notNull().default("starter"), // starter | growth | pro
  status: text("status").notNull().default("trial"), // trial | active | grace | expired
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }).notNull(),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  monthlyFee: integer("monthly_fee").notNull().default(1500),
  isPrimary: boolean("is_primary").notNull().default(false),
  logoData: text("logo_data").notNull().default("/brand/logo.png"),
  stampData: text("stamp_data").notNull().default("/brand/stamp.png"),
  paybillBusinessNo: text("paybill_business_no").notNull().default("100400"),
  paybillAccountNo: text("paybill_account_no").notNull().default("BENOM"),
  paybillAccountName: text("paybill_account_name").notNull().default("BENOM ENTERPRISES"),
  commissionPct: integer("commission_pct").notNull().default(10),
  payoutBank: text("payout_bank").notNull().default("Equity Bank"),
  payoutPaybill: text("payout_paybill").notNull().default("247247"),
  payoutAccount: text("payout_account").notNull().default("407352"),
  payoutAccountName: text("payout_account_name").notNull().default("Beavon Atambo"),
  smsWebhookKey: text("sms_webhook_key").notNull(),
  whatsappGatewayUrl: text("whatsapp_gateway_url").notNull().default(""),
  whatsappGatewayKey: text("whatsapp_gateway_key").notNull().default(""),
  adminPin: text("admin_pin").notNull().default("0000"),
  landlordPin: text("landlord_pin").notNull().default("2026"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const plots = pgTable("plots", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: uuid("agency_id")
    .notNull()
    .references(() => agencies.id, { onDelete: "cascade" }),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  location: text("location").notNull().default("Eldoret"),
  totalUnits: integer("total_units").notNull().default(0),
  landlordName: text("landlord_name").notNull().default("Benedict Nyatangi"),
  landlordIdNo: text("landlord_id_no").notNull().default(""),
  landlordPhone: text("landlord_phone").notNull().default(""),
  caretakerName: text("caretaker_name").notNull().default("Plot Caretaker"),
  caretakerPhone: text("caretaker_phone").notNull().default(""),
  caretakerPin: text("caretaker_pin").notNull().default("1234"),
  caretakerRoomAvailable: boolean("caretaker_room_available").notNull().default(false),
  caretakerRoomNotes: text("caretaker_room_notes").notNull().default(""),
  paybillBusinessNo: text("paybill_business_no").notNull().default("100400"),
  paybillAccountNo: text("paybill_account_no").notNull().default("BENOM"),
  paybillAccountName: text("paybill_account_name").notNull().default("BENOM ENTERPRISES"),
  commissionPct: integer("commission_pct").notNull().default(10),
  payoutBank: text("payout_bank").notNull().default("Equity Bank"),
  payoutPaybill: text("payout_paybill").notNull().default("247247"),
  payoutAccount: text("payout_account").notNull().default("407352"),
  payoutAccountName: text("payout_account_name").notNull().default("Beavon Atambo"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const vacantUnits = pgTable("vacant_units", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: uuid("agency_id")
    .notNull()
    .references(() => agencies.id, { onDelete: "cascade" }),
  plotId: uuid("plot_id")
    .notNull()
    .references(() => plots.id, { onDelete: "cascade" }),
  plotName: text("plot_name").notNull(),
  unitNumber: text("unit_number").notNull(),
  unitType: text("unit_type").notNull().default("Bed Sitter"),
  monthlyRent: integer("monthly_rent").notNull().default(0),
  waterType: text("water_type").notNull().default("Postpaid"),
  powerType: text("power_type").notNull().default("Prepaid"),
  caretakerRoomAvailable: boolean("caretaker_room_available").notNull().default(false),
  status: text("status").notNull().default("Ready to Let"), // Ready to Let | Cleaning/Repairs
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const tenants = pgTable("tenants", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: uuid("agency_id")
    .notNull()
    .references(() => agencies.id, { onDelete: "cascade" }),
  plotId: uuid("plot_id")
    .notNull()
    .references(() => plots.id, { onDelete: "cascade" }),
  plotName: text("plot_name").notNull(),
  unitNumber: text("unit_number").notNull(),
  unitType: text("unit_type").notNull().default("Bed Sitter"),
  fullName: text("full_name").notNull(),
  nationalId: text("national_id").notNull().default(""),
  phone: text("phone").notNull(),
  rentAmount: integer("rent_amount").notNull().default(0),
  depositAmount: integer("deposit_amount").notNull().default(0),
  rentDueDay: integer("rent_due_day").notNull().default(5),
  moveInDate: text("move_in_date").notNull().default(""),
  status: text("status").notNull().default("active"), // active | vacated
  waterType: text("water_type").notNull().default("Postpaid"),
  waterMeterNo: text("water_meter_no").notNull().default(""),
  waterBill: integer("water_bill").notNull().default(0),
  powerType: text("power_type").notNull().default("Prepaid"),
  powerMeterNo: text("power_meter_no").notNull().default(""),
  electricityBill: integer("electricity_bill").notNull().default(0),
  penaltyAmount: integer("penalty_amount").notNull().default(0),
  penaltyNotes: text("penalty_notes").notNull().default(""),
  caretakerRoomAvailable: boolean("caretaker_room_available").notNull().default(false),
  caretakerRoomNotes: text("caretaker_room_notes").notNull().default(""),
  vacateStatus: text("vacate_status").notNull().default("none"), // none | notice_logged | pending_approval | approved_vacated
  vacateDate: text("vacate_date").notNull().default(""),
  vacateCutoff: text("vacate_cutoff").notNull().default("2:00 PM (14:00 EAT)"),
  vacateChannel: text("vacate_channel").notNull().default(""),
  vacateLoggedBy: text("vacate_logged_by").notNull().default(""),
  vacateLoggedAt: timestamp("vacate_logged_at", { withTimezone: true }),
  vacateNotes: text("vacate_notes").notNull().default(""),
  landlordNoticeReceived: boolean("landlord_notice_received").notNull().default(false),
  landlordNoticeReceivedAt: timestamp("landlord_notice_received_at", { withTimezone: true }),
  landlordNoticeReceivedBy: text("landlord_notice_received_by").notNull().default(""),
  onboardedBy: text("onboarded_by").notNull().default("Admin"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const payments = pgTable("payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: uuid("agency_id")
    .notNull()
    .references(() => agencies.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
  plotId: uuid("plot_id").references(() => plots.id, { onDelete: "set null" }),
  plotName: text("plot_name").notNull(),
  houseNo: text("house_no").notNull(),
  tenantName: text("tenant_name").notNull(),
  phone: text("phone").notNull().default(""),
  amount: integer("amount").notNull(),
  forMonth: text("for_month").notNull(),
  channel: text("channel").notNull().default("M-Pesa Paybill"),
  txnCode: text("txn_code").notNull(),
  receiptCode: text("receipt_code").notNull(),
  paidAt: text("paid_at").notNull(),
  rawSms: text("raw_sms").notNull().default(""),
  notes: text("notes").notNull().default(""),
  status: text("status").notNull().default("Pending"), // Pending | Approved | Not Approved
  submittedByRole: text("submitted_by_role").notNull().default("Admin"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  reviewNote: text("review_note").notNull().default(""),
  landlordSmsVerified: boolean("landlord_sms_verified").notNull().default(false),
  landlordSmsVerifiedAt: timestamp("landlord_sms_verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const agreements = pgTable("agreements", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: uuid("agency_id")
    .notNull()
    .references(() => agencies.id, { onDelete: "cascade" }),
  refCode: text("ref_code").notNull().unique(),
  plotId: uuid("plot_id")
    .notNull()
    .references(() => plots.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
  plotName: text("plot_name").notNull(),
  unitNumber: text("unit_number").notNull(),
  unitType: text("unit_type").notNull().default("Bed Sitter"),
  location: text("location").notNull().default("Eldoret"),
  agreementDate: text("agreement_date").notNull(),
  startDate: text("start_date").notNull(),
  monthlyRent: integer("monthly_rent").notNull(),
  depositAmount: integer("deposit_amount").notNull().default(0),
  waterType: text("water_type").notNull().default("Postpaid"),
  powerType: text("power_type").notNull().default("Prepaid"),
  paybillDetails: text("paybill_details")
    .notNull()
    .default("HFCB Paybill 100400 | Account: BENOM (BENOM ENTERPRISES)"),
  landlordName: text("landlord_name").notNull().default("Benedict Nyatangi"),
  landlordIdNo: text("landlord_id_no").notNull().default(""),
  landlordPhone: text("landlord_phone").notNull().default(""),
  tenantName: text("tenant_name").notNull(),
  tenantNationalId: text("tenant_national_id").notNull().default(""),
  tenantPhone: text("tenant_phone").notNull(),
  agentName: text("agent_name").notNull().default("Beavon Atambo"),
  caretakerName: text("caretaker_name").notNull().default(""),
  signingMode: text("signing_mode").notNull().default("online"), // online | offline
  status: text("status").notNull().default("Draft"),
  tenantAgreed: boolean("tenant_agreed").notNull().default(false),
  tenantSignatureData: text("tenant_signature_data").notNull().default(""),
  tenantSignedAt: timestamp("tenant_signed_at", { withTimezone: true }),
  caretakerPresent: boolean("caretaker_present").notNull().default(true),
  caretakerApproved: boolean("caretaker_approved").notNull().default(false),
  caretakerApprovedAt: timestamp("caretaker_approved_at", { withTimezone: true }),
  agentApproved: boolean("agent_approved").notNull().default(false),
  agentApprovedAt: timestamp("agent_approved_at", { withTimezone: true }),
  landlordApproved: boolean("landlord_approved").notNull().default(false),
  landlordApprovedAt: timestamp("landlord_approved_at", { withTimezone: true }),
  offlineScanData: text("offline_scan_data").notNull().default(""),
  offlineScanName: text("offline_scan_name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const agreementPhotos = pgTable("agreement_photos", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: uuid("agency_id")
    .notNull()
    .references(() => agencies.id, { onDelete: "cascade" }),
  agreementId: uuid("agreement_id").references(() => agreements.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  plotId: uuid("plot_id").references(() => plots.id, { onDelete: "cascade" }),
  unitLabel: text("unit_label").notNull(),
  stage: text("stage").notNull().default("move_in"), // move_in | move_out
  imageData: text("image_data").notNull(),
  caption: text("caption").notNull().default(""),
  uploaderRole: text("uploader_role").notNull().default("Agent"),
  originalFileDate: text("original_file_date").notNull().default(""),
  sha256Hash: text("sha256_hash").notNull(),
  lockedByTenant: boolean("locked_by_tenant").notNull().default(false),
  tenantApprovedAt: timestamp("tenant_approved_at", { withTimezone: true }),
  tenantApprovedBy: text("tenant_approved_by").notNull().default(""),
  tenantApprovedId: text("tenant_approved_id").notNull().default(""),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).defaultNow().notNull(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: uuid("agency_id")
    .notNull()
    .references(() => agencies.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  read: boolean("read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const tillReceipts = pgTable("till_receipts", {
  id: uuid("id").defaultRandom().primaryKey(),
  txnCode: text("txn_code").notNull().unique(),
  amount: integer("amount").notNull(),
  senderPhone: text("sender_phone").notNull().default(""),
  senderName: text("sender_name").notNull().default(""),
  rawSms: text("raw_sms").notNull(),
  redeemed: boolean("redeemed").notNull().default(false),
  redeemedByAgencyId: uuid("redeemed_by_agency_id").references(() => agencies.id, {
    onDelete: "set null",
  }),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
});

export const renewalClaims = pgTable("renewal_claims", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: uuid("agency_id")
    .notNull()
    .references(() => agencies.id, { onDelete: "cascade" }),
  agencyName: text("agency_name").notNull(),
  txnCode: text("txn_code").notNull().unique(),
  amount: integer("amount").notNull(),
  plan: text("plan").notNull(),
  rawSms: text("raw_sms").notNull(),
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

export const platformConfig = pgTable("platform_config", {
  id: text("id").primaryKey().default("default"),
  webhookKey: text("webhook_key").notNull(),
  tillNumber: text("till_number").notNull().default("9597373"),
  tillName: text("till_name").notNull().default("Beavon Atambo"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
