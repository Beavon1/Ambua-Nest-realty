import { db } from "@/db";
import {
  agencies,
  plots,
  tenants,
  payments,
  vacantUnits,
  agreements,
  platformConfig,
} from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import crypto from "crypto";

let bootstrapPromise: Promise<void> | null = null;

function makeKey(prefix = "anr"): string {
  return `${prefix}_${crypto.randomBytes(16).toString("hex")}`;
}

export async function ensureBootstrapped(): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap().catch((err) => {
      bootstrapPromise = null;
      throw err;
    });
  }
  return bootstrapPromise;
}

async function runBootstrap(): Promise<void> {
  // 1. Safely deduplicate any duplicate active tenants before enforcing scoped unique index
  await db.execute(sql`
    WITH ranked AS (
      SELECT
        t.id,
        t.agency_id,
        t.plot_id,
        LOWER(TRIM(t.unit_number)) AS norm_unit,
        FIRST_VALUE(t.id) OVER (
          PARTITION BY t.agency_id, t.plot_id, LOWER(TRIM(t.unit_number))
          ORDER BY
            (SELECT COUNT(*) FROM payments p WHERE p.tenant_id = t.id) DESC,
            (SELECT COUNT(*) FROM agreements a WHERE a.tenant_id = t.id) DESC,
            t.created_at ASC
        ) AS keep_id,
        ROW_NUMBER() OVER (
          PARTITION BY t.agency_id, t.plot_id, LOWER(TRIM(t.unit_number))
          ORDER BY
            (SELECT COUNT(*) FROM payments p WHERE p.tenant_id = t.id) DESC,
            (SELECT COUNT(*) FROM agreements a WHERE a.tenant_id = t.id) DESC,
            t.created_at ASC
        ) AS rn
      FROM tenants t
      WHERE t.status = 'active'
    )
    UPDATE payments p
    SET tenant_id = r.keep_id
    FROM ranked r
    WHERE p.tenant_id = r.id AND r.rn > 1;
  `);

  await db.execute(sql`
    WITH ranked AS (
      SELECT
        t.id,
        ROW_NUMBER() OVER (
          PARTITION BY t.agency_id, t.plot_id, LOWER(TRIM(t.unit_number))
          ORDER BY
            (SELECT COUNT(*) FROM payments p WHERE p.tenant_id = t.id) DESC,
            (SELECT COUNT(*) FROM agreements a WHERE a.tenant_id = t.id) DESC,
            t.created_at ASC
        ) AS rn
      FROM tenants t
      WHERE t.status = 'active'
    )
    DELETE FROM tenants t
    USING ranked r
    WHERE t.id = r.id AND r.rn > 1;
  `);

  // 2. Enforce partial unique index on active tenants per (agency_id, plot_id, LOWER(TRIM(unit_number)))
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS tenants_active_unit_unique
    ON tenants (agency_id, plot_id, LOWER(TRIM(unit_number)))
    WHERE status = 'active';
  `);

  // 3. Ensure platform_config exists
  const cfg = await db
    .select()
    .from(platformConfig)
    .where(eq(platformConfig.id, "default"))
    .limit(1);

  if (cfg.length === 0) {
    await db.insert(platformConfig).values({
      id: "default",
      webhookKey: process.env.PLATFORM_WEBHOOK_KEY || makeKey("till9597373"),
      tillNumber: "9597373",
      tillName: "Beavon Atambo",
    });
  }

  // 4. Ensure Primary Workspace (Ambua Nest Realty) exists
  const existingPrimary = await db
    .select()
    .from(agencies)
    .where(eq(agencies.isPrimary, true))
    .limit(1);

  if (existingPrimary.length > 0) {
    const primary = existingPrimary[0];
    // Ensure any primary draft agreements showing Beavon Atambo as landlord are updated to Benedict Nyatangi
    await db
      .update(agreements)
      .set({ landlordName: "Benedict Nyatangi", agentName: "Beavon Atambo" })
      .where(
        sql`${agreements.agencyId} = ${primary.id} AND LOWER(${agreements.landlordName}) = 'beavon atambo'`
      );
    return;
  }

  const now = new Date();
  const oneYearLater = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

  const [primaryAgency] = await db
    .insert(agencies)
    .values({
      slug: "ambua-nest-realty",
      name: "Ambua Nest Realty",
      tagline: "Where every nest becomes a home",
      location: "Eldoret",
      managerName: "Beavon Atambo",
      phone: "0722712935",
      email: "beavonatambo@gmail.com",
      passwordHash: "",
      plan: "pro",
      status: "active",
      trialEndsAt: oneYearLater,
      currentPeriodEnd: oneYearLater,
      monthlyFee: 0,
      isPrimary: true,
      logoData: "/brand/logo.png",
      stampData: "/brand/stamp.png",
      paybillBusinessNo: "100400",
      paybillAccountNo: "BENOM",
      paybillAccountName: "BENOM ENTERPRISES",
      commissionPct: 10,
      payoutBank: "Equity Bank",
      payoutPaybill: "247247",
      payoutAccount: "407352",
      payoutAccountName: "Beavon Atambo",
      smsWebhookKey: makeKey("anr_sms"),
      adminPin: "0000",
      landlordPin: "2026",
    })
    .returning();

  const agencyId = primaryAgency.id;

  // Seed 3 primary plots
  const [plotKisumu, plotKokwas, plotSulfron] = await db
    .insert(plots)
    .values([
      {
        agencyId,
        slug: "kisumu-ndogo",
        name: "Benom Langas Kisumu Ndogo",
        location: "Langas Kisumu Ndogo, Eldoret",
        totalUnits: 14,
        landlordName: "Benedict Nyatangi",
        landlordIdNo: "23849102",
        landlordPhone: "0722001100",
        caretakerName: "Samuel Kiprop",
        caretakerPhone: "0712345001",
        caretakerPin: "1111",
        caretakerRoomAvailable: true,
        caretakerRoomNotes: "Caretaker room at main gate (Unit C0)",
        paybillBusinessNo: "100400",
        paybillAccountNo: "BENOM",
        paybillAccountName: "BENOM ENTERPRISES",
        commissionPct: 10,
        payoutBank: "Equity Bank",
        payoutPaybill: "247247",
        payoutAccount: "407352",
        payoutAccountName: "Beavon Atambo",
      },
      {
        agencyId,
        slug: "kokwas",
        name: "Benom Kokwas",
        location: "Kokwas, Eldoret",
        totalUnits: 11,
        landlordName: "Benedict Nyatangi",
        landlordIdNo: "23849102",
        landlordPhone: "0722001100",
        caretakerName: "Daniel Rotich",
        caretakerPhone: "0712345002",
        caretakerPin: "2222",
        caretakerRoomAvailable: true,
        caretakerRoomNotes: "Ground floor caretaker room",
        paybillBusinessNo: "100400",
        paybillAccountNo: "BENOM",
        paybillAccountName: "BENOM ENTERPRISES",
        commissionPct: 10,
        payoutBank: "Equity Bank",
        payoutPaybill: "247247",
        payoutAccount: "407352",
        payoutAccountName: "Beavon Atambo",
      },
      {
        agencyId,
        slug: "sulfron",
        name: "Benom Sulfron",
        location: "Sulfron, Eldoret",
        totalUnits: 12,
        landlordName: "Benedict Nyatangi",
        landlordIdNo: "23849102",
        landlordPhone: "0722001100",
        caretakerName: "Peter Mutai",
        caretakerPhone: "0712345003",
        caretakerPin: "3333",
        caretakerRoomAvailable: false,
        caretakerRoomNotes: "",
        paybillBusinessNo: "100400",
        paybillAccountNo: "BENOM",
        paybillAccountName: "BENOM ENTERPRISES",
        commissionPct: 10,
        payoutBank: "Equity Bank",
        payoutPaybill: "247247",
        payoutAccount: "407352",
        payoutAccountName: "Beavon Atambo",
      },
    ])
    .returning();

  // Seed 32 active tenants (12 in Kisumu Ndogo, 10 in Kokwas, 10 in Sulfron)
  const kisumuTenants = [
    { unit: "K1", type: "Bed Sitter", name: "Faith Chebet", phone: "0711201001", rent: 5500, id: "34109201" },
    { unit: "K2", type: "Bed Sitter", name: "Brian Kipchoge", phone: "0711201002", rent: 5500, id: "35109202" },
    { unit: "K3", type: "Single Room", name: "Mercy Wanjiku", phone: "0711201003", rent: 3500, id: "36109203" },
    { unit: "K4", type: "Single Room", name: "Kevin Ochieng", phone: "0711201004", rent: 3500, id: "37109204" },
    { unit: "K5", type: "One Bedroom", name: "Grace Muthoni", phone: "0711201005", rent: 8500, id: "32109205" },
    { unit: "K6", type: "Bed Sitter", name: "Dennis Kiptoo", phone: "0711201006", rent: 5500, id: "38109206" },
    { unit: "K7", type: "Single Room", name: "Sharon Akinyi", phone: "0711201007", rent: 3500, id: "39109207" },
    { unit: "K8", type: "Shop", name: "Johnstone Kamau", phone: "0711201008", rent: 7000, id: "28109208" },
    { unit: "K9", type: "Bed Sitter", name: "Lilian Jepchirchir", phone: "0711201009", rent: 5500, id: "34109209" },
    { unit: "K10", type: "Single Room", name: "Collins Njoroge", phone: "0711201010", rent: 3500, id: "35109210" },
    { unit: "K11", type: "One Bedroom", name: "Esther Kemboi", phone: "0711201011", rent: 8500, id: "31109211" },
    { unit: "K12", type: "Bed Sitter", name: "Victor Barasa", phone: "0711201012", rent: 5500, id: "36109212" },
  ];

  const kokwasTenants = [
    { unit: "BK1", type: "One Bedroom", name: "Joyce Cherono", phone: "0722301001", rent: 9000, id: "29109301" },
    { unit: "BK2", type: "Bed Sitter", name: "Emmanuel Wekesa", phone: "0722301002", rent: 6000, id: "33109302" },
    { unit: "BK3", type: "Bed Sitter", name: "Beatrice Achieng", phone: "0722301003", rent: 6000, id: "34109303" },
    { unit: "BK4", type: "Single Room", name: "Allan Kipkorir", phone: "0722301004", rent: 4000, id: "35109304" },
    { unit: "BK5", type: "Single Room", name: "Naomi Nyambura", phone: "0722301005", rent: 4000, id: "36109305" },
    { unit: "BK6", type: "One Bedroom", name: "Patrick Otieno", phone: "0722301006", rent: 9000, id: "30109306" },
    { unit: "BK7", type: "Bed Sitter", name: "Diana Jeptoo", phone: "0722301007", rent: 6000, id: "37109307" },
    { unit: "BK8", type: "Shop", name: "Stephen Mwangi", phone: "0722301008", rent: 7500, id: "27109308" },
    { unit: "BK9", type: "Bed Sitter", name: "Cynthia Moraa", phone: "0722301009", rent: 6000, id: "38109309" },
    { unit: "BK10", type: "Single Room", name: "Felix Bett", phone: "0722301010", rent: 4000, id: "39109310" },
  ];

  const sulfronTenants = [
    { unit: "S1", type: "One Bedroom", name: "Brenda Koech", phone: "0733401001", rent: 8000, id: "31109401" },
    { unit: "S2", type: "Bed Sitter", name: "George Simiyu", phone: "0733401002", rent: 5500, id: "32109402" },
    { unit: "S3", type: "Bed Sitter", name: "Evelyn Chepkemoi", phone: "0733401003", rent: 5500, id: "33109403" },
    { unit: "S4", type: "Single Room", name: "Mark Mutiso", phone: "0733401004", rent: 3800, id: "34109404" },
    { unit: "S5", type: "Single Room", name: "Irene Wairimu", phone: "0733401005", rent: 3800, id: "35109405" },
    { unit: "S6", type: "One Bedroom", name: "Isaac Ruto", phone: "0733401006", rent: 8000, id: "30109406" },
    { unit: "S7", type: "Bed Sitter", name: "Caroline Adhiambo", phone: "0733401007", rent: 5500, id: "36109407" },
    { unit: "S8", type: "Bed Sitter", name: "Timothy Kosgei", phone: "0733401008", rent: 5500, id: "37109408" },
    { unit: "S9", type: "Shop", name: "Doris Nekesa", phone: "0733401009", rent: 6500, id: "29109409" },
    { unit: "S10", type: "Single Room", name: "Andrew Sang", phone: "0733401010", rent: 3800, id: "38109410" },
  ];

  const tenantRowsToInsert = [
    ...kisumuTenants.map((t) => ({
      agencyId,
      plotId: plotKisumu.id,
      plotName: plotKisumu.name,
      unitNumber: t.unit,
      unitType: t.type,
      fullName: t.name,
      nationalId: t.id,
      phone: t.phone,
      rentAmount: t.rent,
      depositAmount: t.rent,
      rentDueDay: 5,
      moveInDate: "2026-01-05",
      status: "active",
      waterType: "Postpaid",
      powerType: "Prepaid",
      caretakerRoomAvailable: true,
      onboardedBy: "Admin",
    })),
    ...kokwasTenants.map((t) => ({
      agencyId,
      plotId: plotKokwas.id,
      plotName: plotKokwas.name,
      unitNumber: t.unit,
      unitType: t.type,
      fullName: t.name,
      nationalId: t.id,
      phone: t.phone,
      rentAmount: t.rent,
      depositAmount: t.rent,
      rentDueDay: 5,
      moveInDate: "2026-01-05",
      status: "active",
      waterType: "Postpaid",
      powerType: "Prepaid",
      caretakerRoomAvailable: true,
      onboardedBy: "Admin",
    })),
    ...sulfronTenants.map((t) => ({
      agencyId,
      plotId: plotSulfron.id,
      plotName: plotSulfron.name,
      unitNumber: t.unit,
      unitType: t.type,
      fullName: t.name,
      nationalId: t.id,
      phone: t.phone,
      rentAmount: t.rent,
      depositAmount: t.rent,
      rentDueDay: 5,
      moveInDate: "2026-02-01",
      status: "active",
      waterType: "Prepaid",
      powerType: "Prepaid",
      caretakerRoomAvailable: false,
      onboardedBy: "Admin",
    })),
  ];

  const insertedTenants = await db
    .insert(tenants)
    .values(tenantRowsToInsert)
    .returning();

  // Seed Vacant Units for remaining capacity (5 vacant units across the 3 plots)
  await db.insert(vacantUnits).values([
    {
      agencyId,
      plotId: plotKisumu.id,
      plotName: plotKisumu.name,
      unitNumber: "K13",
      unitType: "Bed Sitter",
      monthlyRent: 5500,
      waterType: "Postpaid",
      powerType: "Prepaid",
      caretakerRoomAvailable: true,
      status: "Ready to Let",
      notes: "Freshly painted, prepaid token meter active",
    },
    {
      agencyId,
      plotId: plotKisumu.id,
      plotName: plotKisumu.name,
      unitNumber: "K14",
      unitType: "Single Room",
      monthlyRent: 3500,
      waterType: "Postpaid",
      powerType: "Prepaid",
      caretakerRoomAvailable: true,
      status: "Cleaning/Repairs",
      notes: "Plumbing touch-up completing this week",
    },
    {
      agencyId,
      plotId: plotKokwas.id,
      plotName: plotKokwas.name,
      unitNumber: "BK11",
      unitType: "Bed Sitter",
      monthlyRent: 6000,
      waterType: "Postpaid",
      powerType: "Prepaid",
      caretakerRoomAvailable: true,
      status: "Ready to Let",
      notes: "Ground floor near gate",
    },
    {
      agencyId,
      plotId: plotSulfron.id,
      plotName: plotSulfron.name,
      unitNumber: "S11",
      unitType: "One Bedroom",
      monthlyRent: 8000,
      waterType: "Prepaid",
      powerType: "Prepaid",
      caretakerRoomAvailable: false,
      status: "Ready to Let",
      notes: "Spacious balcony & borehole water",
    },
    {
      agencyId,
      plotId: plotSulfron.id,
      plotName: plotSulfron.name,
      unitNumber: "S12",
      unitType: "Bed Sitter",
      monthlyRent: 5500,
      waterType: "Prepaid",
      powerType: "Prepaid",
      caretakerRoomAvailable: false,
      status: "Ready to Let",
      notes: "Ready for immediate move-in",
    },
  ]);

  // Seed 6 M-Pesa/HFCB Payments for current month
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const todayDate = `${currentMonth}-04`;
  const pTenants = [
    insertedTenants[0], // Faith Chebet K1
    insertedTenants[4], // Grace Muthoni K5
    insertedTenants[12], // Joyce Cherono BK1
    insertedTenants[13], // Emmanuel Wekesa BK2
    insertedTenants[22], // Brenda Koech S1
    insertedTenants[23], // George Simiyu S2
  ];

  const seedPayments = [
    { t: pTenants[0], code: "UBJ4K9M2P1", receipt: "ANR-2026-1001", status: "Approved", role: "Admin" },
    { t: pTenants[1], code: "UBJ5R2T8Q4", receipt: "ANR-2026-1002", status: "Approved", role: "Admin" },
    { t: pTenants[2], code: "UBJ7W9L3X6", receipt: "ANR-2026-1003", status: "Approved", role: "Caretaker" },
    { t: pTenants[3], code: "UBJ8N4P6Z2", receipt: "ANR-2026-1004", status: "Pending", role: "Caretaker" },
    { t: pTenants[4], code: "UBJ9C1V5M8", receipt: "ANR-2026-1005", status: "Approved", role: "Admin" },
    { t: pTenants[5], code: "UBJ2H6D9K3", receipt: "ANR-2026-1006", status: "Pending", role: "Caretaker" },
  ];

  await db.insert(payments).values(
    seedPayments.map((item) => ({
      agencyId,
      tenantId: item.t.id,
      plotId: item.t.plotId,
      plotName: item.t.plotName,
      houseNo: item.t.unitNumber,
      tenantName: item.t.fullName,
      phone: item.t.phone,
      amount: item.t.rentAmount,
      forMonth: currentMonth,
      channel: "M-Pesa Paybill",
      txnCode: item.code,
      receiptCode: item.receipt,
      paidAt: todayDate,
      rawSms: `${item.code} Confirmed. Ksh${item.t.rentAmount.toLocaleString()}.00 sent to BENOM ENTERPRISES for account BENOM by ${item.t.fullName} ${item.t.phone}.`,
      notes: "Monthly rent via HFCB Paybill 100400",
      status: item.status,
      submittedByRole: item.role,
      approvedAt: item.status === "Approved" ? now : null,
      reviewNote: "",
      landlordSmsVerified: item.status === "Approved",
      landlordSmsVerifiedAt: item.status === "Approved" ? now : null,
    }))
  );

  // Seed Sample Agreements (including ANR-AGR-2026-07KL with Landlord Benedict Nyatangi & Agent Beavon Atambo)
  await db.insert(agreements).values([
    {
      agencyId,
      refCode: "ANR-AGR-2026-07KL",
      plotId: plotKisumu.id,
      tenantId: insertedTenants[0].id,
      plotName: plotKisumu.name,
      unitNumber: insertedTenants[0].unitNumber,
      unitType: insertedTenants[0].unitType,
      location: "Langas Kisumu Ndogo, Eldoret",
      agreementDate: todayDate,
      startDate: "2026-01-05",
      monthlyRent: insertedTenants[0].rentAmount,
      depositAmount: insertedTenants[0].depositAmount,
      waterType: "Postpaid",
      powerType: "Prepaid",
      paybillDetails: "HFCB Paybill 100400 | Account: BENOM (BENOM ENTERPRISES)",
      landlordName: "Benedict Nyatangi",
      landlordIdNo: "23849102",
      landlordPhone: "0722001100",
      tenantName: insertedTenants[0].fullName,
      tenantNationalId: insertedTenants[0].nationalId,
      tenantPhone: insertedTenants[0].phone,
      agentName: "Beavon Atambo",
      caretakerName: "Samuel Kiprop",
      signingMode: "online",
      status: "Agent Stamped — Awaiting Landlord Approval",
      tenantAgreed: true,
      tenantSignedAt: now,
      caretakerPresent: true,
      caretakerApproved: true,
      caretakerApprovedAt: now,
      agentApproved: true,
      agentApprovedAt: now,
      landlordApproved: false,
    },
    {
      agencyId,
      refCode: "ANR-AGR-2026-14BK",
      plotId: plotKokwas.id,
      tenantId: insertedTenants[12].id,
      plotName: plotKokwas.name,
      unitNumber: insertedTenants[12].unitNumber,
      unitType: insertedTenants[12].unitType,
      location: "Kokwas, Eldoret",
      agreementDate: todayDate,
      startDate: "2026-01-05",
      monthlyRent: insertedTenants[12].rentAmount,
      depositAmount: insertedTenants[12].depositAmount,
      waterType: "Postpaid",
      powerType: "Prepaid",
      paybillDetails: "HFCB Paybill 100400 | Account: BENOM (BENOM ENTERPRISES)",
      landlordName: "Benedict Nyatangi",
      landlordIdNo: "23849102",
      landlordPhone: "0722001100",
      tenantName: insertedTenants[12].fullName,
      tenantNationalId: insertedTenants[12].nationalId,
      tenantPhone: insertedTenants[12].phone,
      agentName: "Beavon Atambo",
      caretakerName: "Daniel Rotich",
      signingMode: "online",
      status: "Sent to Tenant",
      tenantAgreed: false,
      caretakerPresent: true,
      caretakerApproved: false,
      agentApproved: false,
      landlordApproved: false,
    },
  ]);
}
