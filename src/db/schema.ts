import { pgTable, uuid, text, integer, timestamp, boolean } from "drizzle-orm/pg-core";

export const plots = pgTable("plots", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull().unique(),
  location: text("location").default("Eldoret"),
  landlordBank: text("landlord_bank").default("Equity Bank"),
  landlordPaybill: text("landlord_paybill").default("247247"),
  landlordAccount: text("landlord_account").default("407352"),
  landlordName: text("landlord_name").default("Beavon Atambo"),
  managementFeePercent: integer("management_fee_percent").default(10),
  caretakerPin: text("caretaker_pin").default("1234"),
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
  id: uuid("id").defaultRandom().primaryKey(),
  plotId: uuid("plot_id").references(() => plots.id, { onDelete: "set null" }),
  plotName: text("plot_name").notNull(),
  houseNo: text("house_no").notNull(),
  fullName: text("full_name").notNull(),
  phone: text("phone").notNull().default(""),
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
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * In-app notifications: caretaker entries → Admin inbox; approval results → caretaker/plot inbox.
 * recipientRole: "admin" | "caretaker" | "landlord"
 * status: "unread" | "read"
 */
export const notifications = pgTable("notifications", {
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

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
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
  landlordName: text("landlord_name").default("Beavon Atambo"),
  managementFeePercent: integer("management_fee_percent").default(10),
  caretakerPin: text("caretaker_pin").default("1234"),
  adminPin: text("admin_pin").default("1234"),
  landlordPin: text("landlord_pin").default("1234"),
  logoData: text("logo_data").default(""),
  stampData: text("stamp_data").default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Plot = typeof plots.$inferSelect;
export type Tenant = typeof tenants.$inferSelect;
export type VacantUnit = typeof vacantUnits.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type Setting = typeof settings.$inferSelect;
