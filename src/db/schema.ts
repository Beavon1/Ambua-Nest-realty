import { pgTable, uuid, text, integer, timestamp, boolean } from "drizzle-orm/pg-core";

/**
 * Agencies (tenants of the SaaS). Every data row is scoped by agency_id.
 * isPrimary = the original Ambua Nest Realty workspace (password-free access preserved).
 */
export const agencies = pgTable("agencies", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  ownerName: text("owner_name").default(""),
  email: text("email").default(""),
  phone: text("phone").default(""),
  passwordHash: text("password_hash").default(""),
  plan: text("plan").notNull().default("starter"),   // starter | growth | pro
  status: text("status").notNull().default("trial"),  // trial | active | grace | expired | suspended
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  graceDays: integer("grace_days").notNull().default(7),
  monthlyFeeKes: integer("monthly_fee_kes").notNull().default(1500),
  isPrimary: boolean("is_primary").notNull().default(false),
  notes: text("notes").default(""),
  // Platform subscription collection (Safaricom M-Pesa Buy Goods / Till)
  tillNumber: text("till_number").default("9597373"),
  tillName: text("till_name").default("Beavon Atambo"),
  platformWebhookKey: text("platform_webhook_key").default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const plots = pgTable("plots", {
  agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  location: text("location").default("Eldoret"),
  landlordBank: text("landlord_bank").default("Equity Bank"),
  landlordPaybill: text("landlord_paybill").default("247247"),
  landlordAccount: text("landlord_account").default("407352"),
  landlordName: text("landlord_name").default("Benedict Nyatangi"),
  managementFeePercent: integer("management_fee_percent").default(10),
  caretakerPin: text("caretaker_pin").default("1234"),
  landlordIdNo: text("landlord_id_no").default(""),
  landlordPhone: text("landlord_phone").default(""),
  // Plot-level caretaker room
  caretakerRoom: boolean("caretaker_room").notNull().default(false),
  caretakerName: text("caretaker_name").default(""),
  caretakerPhone: text("caretaker_phone").default(""),
  caretakerRoomNotes: text("caretaker_room_notes").default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Unit categories (required on every unit). Safe default for legacy rows: "Bed Sitter". */
export const UNIT_TYPES = ["One Bedroom", "Bed Sitter", "Single Room", "Shop"] as const;
export const METER_TYPES = ["Prepaid", "Postpaid"] as const;

export const tenants = pgTable("tenants", {
  agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().primaryKey(),
  plotId: uuid("plot_id").references(() => plots.id, { onDelete: "set null" }),
  plotName: text("plot_name").notNull(),
  houseNo: text("house_no").notNull(),
  fullName: text("full_name").notNull(),
  phone: text("phone").notNull().default(""),
  nationalId: text("national_id").default(""),
  monthlyRent: integer("monthly_rent").notNull().default(0),
  securityDeposit: integer("security_deposit").notNull().default(0),
  moveInDate: text("move_in_date").default(""),
  status: text("status").notNull().default("Active"),
  noticeDate: text("notice_date").default(""),
  expectedMoveOut: text("expected_move_out").default(""),
  noticeNotes: text("notice_notes").default(""),
  rentDueDay: integer("rent_due_day").notNull().default(5),
  electricityBill: integer("electricity_bill").notNull().default(0),
  waterBill: integer("water_bill").notNull().default(0),
  penaltyAmount: integer("penalty_amount").notNull().default(0),
  // Unit category + utilities + caretaker room (unit level)
  unitType: text("unit_type").notNull().default("Bed Sitter"),
  caretakerRoom: boolean("caretaker_room").notNull().default(false),
  caretakerRoomNotes: text("caretaker_room_notes").default(""),
  caretakerName: text("caretaker_name").default(""),
  caretakerPhone: text("caretaker_phone").default(""),
  waterType: text("water_type").notNull().default("Postpaid"),
  waterMeterNo: text("water_meter_no").default(""),
  powerType: text("power_type").notNull().default("Prepaid"),
  powerMeterNo: text("power_meter_no").default(""),
  // Caretaker onboarding + vacate-request workflow (Admin approves)
  onboardedBy: text("onboarded_by").notNull().default("admin"), // admin | caretaker
  // Logged Vacate Notice (tenant gave notice by message/call) — stamped acknowledgment workflow
  vacateNoticeDate: text("vacate_notice_date").default(""),          // date the notice was received
  vacateNoticeVia: text("vacate_notice_via").default(""),            // Message (WhatsApp/SMS) | Phone Call | In Person
  vacateDueDate: text("vacate_due_date").default(""),                // expected vacate date
  vacateCutoffTime: text("vacate_cutoff_time").default("14:00"),     // fixed deadline 2:00 PM EAT
  vacateNoticeNotes: text("vacate_notice_notes").default(""),
  vacateNoticeLoggedBy: text("vacate_notice_logged_by").default(""),
  vacateNoticeLoggedAt: timestamp("vacate_notice_logged_at", { withTimezone: true }),
  vacateNoticeRef: text("vacate_notice_ref").default(""),            // ANR-VAC-YYYY-XXXX
  vacateAckMessage: text("vacate_ack_message").default(""),          // exact acknowledgment text sent
  vacateAckSentAt: timestamp("vacate_ack_sent_at", { withTimezone: true }),
  // Landlord acknowledges receipt of the notice (one-tap) — read-only role exception
  landlordNoticeAckAt: timestamp("landlord_notice_ack_at", { withTimezone: true }),
  landlordNoticeAckBy: text("landlord_notice_ack_by").default(""),
  vacateRequestStatus: text("vacate_request_status").notNull().default(""), // "" | Pending Approval | Approved | Rejected
  vacateRequestDate: text("vacate_request_date").default(""),
  vacateRequestNotes: text("vacate_request_notes").default(""),
  vacateRequestedBy: text("vacate_requested_by").default(""),
  vacateRequestedAt: timestamp("vacate_requested_at", { withTimezone: true }),
  vacateReviewNote: text("vacate_review_note").default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const vacantUnits = pgTable("vacant_units", {
  agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().primaryKey(),
  plotName: text("plot_name").notNull(),
  houseNo: text("house_no").notNull(),
  unitType: text("unit_type").notNull().default("Bed Sitter"),
  monthlyRent: integer("monthly_rent").notNull().default(0),
  status: text("status").notNull().default("Ready to Let"),
  notes: text("notes").default(""),
  caretakerRoom: boolean("caretaker_room").notNull().default(false),
  caretakerRoomNotes: text("caretaker_room_notes").default(""),
  waterType: text("water_type").notNull().default("Postpaid"),
  waterMeterNo: text("water_meter_no").default(""),
  powerType: text("power_type").notNull().default("Prepaid"),
  powerMeterNo: text("power_meter_no").default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const payments = pgTable("payments", {
  agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
  plotName: text("plot_name").notNull().default(""),
  houseNo: text("house_no").notNull().default(""),
  tenantName: text("tenant_name").notNull().default(""),
  phone: text("phone").notNull().default(""),
  amount: integer("amount").notNull().default(0),
  forMonth: text("for_month").notNull(),
  channel: text("channel").notNull().default("M-Pesa Paybill"),
  txnCode: text("txn_code").default(""),
  receiptCode: text("receipt_code").notNull().unique(),
  paymentDate: text("payment_date").notNull(),
  notes: text("notes").default(""),
  status: text("status").notNull().default("Approved"), // Pending | Under Review | Approved | Not Approved
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  reviewNote: text("review_note").default(""),
  // Caretaker M-Pesa submission details (verified by Admin)
  payerPhone: text("payer_phone").default(""),
  paidTime: text("paid_time").default(""),
  mpesaMessage: text("mpesa_message").default(""),
  submittedBy: text("submitted_by").notNull().default("admin"), // admin | caretaker
  // Landlord / Admin SMS auto-verification
  smsVerifiedAt: timestamp("sms_verified_at", { withTimezone: true }),
  smsVerifiedBy: text("sms_verified_by").default(""),            // landlord | admin | webhook
  smsVerifiedAmount: integer("sms_verified_amount").default(0),  // amount as seen in the SMS
  smsVerifiedSnippet: text("sms_verified_snippet").default(""),  // the matched SMS line
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * In-app notifications: caretaker entries → Admin inbox; approval results → caretaker/plot inbox.
 * recipientRole: "admin" | "caretaker" | "landlord"
 * status: "unread" | "read"
 */
export const notifications = pgTable("notifications", {
  agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().primaryKey(),
  type: text("type").notNull().default("info"), // payment_pending | payment_under_review | payment_approved | payment_not_approved | notice_given | move_out | info
  title: text("title").notNull().default(""),
  message: text("message").notNull().default(""),
  recipientRole: text("recipient_role").notNull().default("admin"),
  plotName: text("plot_name").default(""),
  houseNo: text("house_no").default(""),
  tenantName: text("tenant_name").default(""),
  phone: text("phone").default(""),
  amount: integer("amount").default(0),
  paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
  status: text("status").notNull().default("unread"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Residential Tenancy Agreements — four-party sequential signing
 * status: Draft → Awaiting Tenant → Awaiting Landlord → Awaiting Agent Stamp → Completed (or Voided)
 * signMode per party: "online" (signature pad via link / in-app) | "offline" (printed, pen-signed, scan uploaded)
 */
export const agreements = pgTable("agreements", {
  agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().primaryKey(),
  refNo: text("ref_no").notNull().unique(),
  status: text("status").notNull().default("Draft"),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
  plotName: text("plot_name").notNull().default(""),
  houseNo: text("house_no").notNull().default(""),
  unitType: text("unit_type").notNull().default("Bed Sitter"),
  building: text("building").default(""),
  town: text("town").default("Eldoret"),
  agreementDate: text("agreement_date").notNull().default(""),
  startDate: text("start_date").notNull().default(""),
  monthlyRent: integer("monthly_rent").notNull().default(0),
  deposit: integer("deposit").notNull().default(0),
  waterType: text("water_type").notNull().default("Postpaid"),
  powerType: text("power_type").notNull().default("Prepaid"),
  payAccountName: text("pay_account_name").default(""),
  payBank: text("pay_bank").default(""),
  payNumber: text("pay_number").default(""),
  payAccount: text("pay_account").default(""),
  // Landlord / Lessor
  landlordName: text("landlord_name").default(""),
  landlordIdNo: text("landlord_id_no").default(""),
  landlordPhone: text("landlord_phone").default(""),
  // Tenant / Lessee
  tenantName: text("tenant_name").notNull().default(""),
  tenantIdNo: text("tenant_id_no").default(""),
  tenantPhone: text("tenant_phone").default(""),
  // Block 1 — Tenant (drawn signature AND/OR National ID — either completes execution)
  tenantSignedVia: text("tenant_signed_via").default(""), // signature | national_id | both
  tenantSignature: text("tenant_signature").default(""),
  tenantSignedAt: timestamp("tenant_signed_at", { withTimezone: true }),
  tenantSignMode: text("tenant_sign_mode").default(""),
  tenantIdVerified: boolean("tenant_id_verified").notNull().default(false),
  tenantToken: text("tenant_token").notNull().unique(),
  // Block 2 — Caretaker witness (optional) — one-tap confirmation, no drawing
  caretakerName: text("caretaker_name").default(""),
  caretakerApprovedAt: timestamp("caretaker_approved_at", { withTimezone: true }),
  caretakerSignature: text("caretaker_signature").default(""),
  caretakerSignedAt: timestamp("caretaker_signed_at", { withTimezone: true }),
  caretakerNotPresent: boolean("caretaker_not_present").notNull().default(false),
  // Block 3 — Landlord — one-tap approval (final execution after the Agent stamp)
  landlordApprovedAt: timestamp("landlord_approved_at", { withTimezone: true }),
  landlordSignature: text("landlord_signature").default(""),
  landlordSignedAt: timestamp("landlord_signed_at", { withTimezone: true }),
  landlordSignMode: text("landlord_sign_mode").default(""),
  landlordToken: text("landlord_token").notNull().unique(),
  // Block 4 — Agency / Agent + official stamp
  agentName: text("agent_name").default(""),
  agentSignature: text("agent_signature").default(""),
  agentStampedAt: timestamp("agent_stamped_at", { withTimezone: true }),
  // Offline signed scan (photo / PDF as data URL)
  offlineScanData: text("offline_scan_data").default(""),
  offlineScanName: text("offline_scan_name").default(""),
  offlineScanUploadedBy: text("offline_scan_uploaded_by").default(""),
  offlineScanUploadedAt: timestamp("offline_scan_uploaded_at", { withTimezone: true }),
  notes: text("notes").default(""),
  // Condition photo approval (per stage). Once set, that stage's photos are hard-locked for ALL roles.
  moveInApprovedAt: timestamp("move_in_approved_at", { withTimezone: true }),
  moveInApprovedName: text("move_in_approved_name").default(""),
  moveInApprovedIdNo: text("move_in_approved_id_no").default(""),
  moveInApprovalMode: text("move_in_approval_mode").default(""), // online | recorded
  moveInManifestHash: text("move_in_manifest_hash").default(""),
  moveOutApprovedAt: timestamp("move_out_approved_at", { withTimezone: true }),
  moveOutApprovedName: text("move_out_approved_name").default(""),
  moveOutApprovedIdNo: text("move_out_approved_id_no").default(""),
  moveOutApprovalMode: text("move_out_approval_mode").default(""),
  moveOutManifestHash: text("move_out_manifest_hash").default(""),
  createdBy: text("created_by").notNull().default("admin"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Move-In / Move-Out condition photos — APPEND-ONLY evidence records.
 * No update endpoint exists; rows can only be removed by Admin BEFORE the tenant approves the stage.
 * sha256 is computed server-side from the image bytes at upload and never changes.
 */
export const agreementPhotos = pgTable("agreement_photos", {
  agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "cascade" }),
  id: uuid("id").defaultRandom().primaryKey(),
  agreementId: uuid("agreement_id").references(() => agreements.id, { onDelete: "cascade" }).notNull(),
  stage: text("stage").notNull().default("move_in"), // move_in | move_out
  imageData: text("image_data").notNull(), // data:image/jpeg;base64,...
  sha256: text("sha256").notNull(),
  bytes: integer("bytes").notNull().default(0),
  mimeType: text("mime_type").default("image/jpeg"),
  caption: text("caption").default(""),
  plotName: text("plot_name").notNull().default(""),
  houseNo: text("house_no").notNull().default(""),
  uploaderRole: text("uploader_role").notNull().default("admin"), // admin (Agent) | caretaker
  uploaderName: text("uploader_name").default(""),
  originalFileDate: timestamp("original_file_date", { withTimezone: true }),
  originalFileName: text("original_file_name").default(""),
  deviceStampText: text("device_stamp_text").default(""),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).defaultNow().notNull(),
  locked: boolean("locked").notNull().default(false),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
});

/**
 * M-Pesa Till receipts for the PLATFORM subscription (Till 9597373 — Beavon Atambo).
 * Rows arrive either from the Android SMS forwarder (POST /api/platform/till-sms)
 * or from an agent pasting their confirmation SMS (status "pending-claim" until confirmed).
 * mpesaCode is UNIQUE → the same code can never be redeemed twice by any agency.
 */
export const tillReceipts = pgTable("till_receipts", {
  id: uuid("id").defaultRandom().primaryKey(),
  mpesaCode: text("mpesa_code").notNull().unique(),
  amount: integer("amount").notNull().default(0),
  payerName: text("payer_name").default(""),
  payerPhone: text("payer_phone").default(""),
  rawSms: text("raw_sms").default(""),
  source: text("source").notNull().default("webhook"), // webhook | agent-claim
  status: text("status").notNull().default("unused"),  // unused | redeemed | pending-claim | rejected
  claimedByAgencyId: uuid("claimed_by_agency_id").references(() => agencies.id, { onDelete: "set null" }),
  redeemedByAgencyId: uuid("redeemed_by_agency_id").references(() => agencies.id, { onDelete: "set null" }),
  monthsGranted: integer("months_granted").notNull().default(1),
  receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
});

/** Agent claims awaiting the Platform Owner when the Till SMS has not arrived yet. */
export const renewalClaims = pgTable("renewal_claims", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "cascade" }).notNull(),
  mpesaCode: text("mpesa_code").notNull(),
  amount: integer("amount").notNull().default(0),
  months: integer("months").notNull().default(1),
  rawSms: text("raw_sms").default(""),
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  note: text("note").default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
});

export const settings = pgTable("settings", {
  id: integer("id").primaryKey(),
  agencyId: uuid("agency_id").references(() => agencies.id, { onDelete: "cascade" }).unique(),
  agencyName: text("agency_name").notNull().default("Ambua Nest Realty Property Management"),
  managerName: text("manager_name").notNull().default("Beavon Atambo"),
  phone: text("phone").notNull().default("0722712935"),
  location: text("location").notNull().default("Eldoret House Finder"),
  messageTemplate: text("message_template").default(""),
  reminderTemplate: text("reminder_template").default(""),
  paybillBank: text("paybill_bank").default("HFCB"),
  paybillNumber: text("paybill_number").default("100400"),
  paybillAccount: text("paybill_account").default("Benom"),
  paybillName: text("paybill_name").default("Benom Enterprises"),
  landlordBank: text("landlord_bank").default("Equity Bank"),
  landlordPaybill: text("landlord_paybill").default("247247"),
  landlordAccount: text("landlord_account").default("407352"),
  landlordName: text("landlord_name").default("Benedict Nyatangi"),
  managementFeePercent: integer("management_fee_percent").default(10),
  caretakerPin: text("caretaker_pin").default("1234"),
  adminPin: text("admin_pin").default("1234"),
  landlordPin: text("landlord_pin").default("1234"),
  smsWebhookKey: text("sms_webhook_key").default(""),
  logoData: text("logo_data").default(""),
  stampData: text("stamp_data").default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Agency = typeof agencies.$inferSelect;
export type Plot = typeof plots.$inferSelect;
export type Tenant = typeof tenants.$inferSelect;
export type VacantUnit = typeof vacantUnits.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type Agreement = typeof agreements.$inferSelect;
export type TillReceipt = typeof tillReceipts.$inferSelect;
export type RenewalClaim = typeof renewalClaims.$inferSelect;
export type AgreementPhoto = typeof agreementPhotos.$inferSelect;
export type Setting = typeof settings.$inferSelect;
