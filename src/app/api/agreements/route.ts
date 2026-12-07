import { db } from "@/db";
import { agreements, tenants, plots, settings, notifications } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, roleOf, denyRoles } from "@/lib/api-utils";
import { deriveStatus } from "@/lib/agreement-text";
import { agencyIdOf, settingsFor } from "@/lib/tenant";
import { and } from "drizzle-orm";
import { randomBytes } from "crypto";

export const dynamic = "force-dynamic";

const token = () => randomBytes(18).toString("base64url");
const refNo = () => `ANR-AGR-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

/** Strip signature images for list views (keeps payloads small); full record via ?id= */
function slim(a: any) {
  const { tenantSignature, landlordSignature, caretakerSignature, agentSignature, offlineScanData, ...rest } = a;
  return { ...rest, hasTenantSignature: !!tenantSignature, hasLandlordSignature: !!landlordSignature, hasCaretakerSignature: !!caretakerSignature, hasAgentSignature: !!agentSignature, hasOfflineScan: !!offlineScanData, offlineScanIsPdf: (offlineScanData || "").startsWith("data:application/pdf") };
}

/** GET /api/agreements?plot=&id=  — caretakers/landlords only see their plot scope (enforced by ?plot from the client view) */
export const GET = withApi(async (req: NextRequest) => {
  const agencyId = await agencyIdOf(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const plot = searchParams.get("plot");
  if (id) {
    const rows = await db.select().from(agreements).where(and(eq(agreements.id, id), eq(agreements.agencyId, agencyId)));
    if (!rows.length) return jsonError("Agreement not found", 404);
    return jsonOk(rows[0]);
  }
  const rows = plot
    ? await db.select().from(agreements).where(and(eq(agreements.plotName, plot), eq(agreements.agencyId, agencyId))).orderBy(desc(agreements.createdAt))
    : await db.select().from(agreements).where(eq(agreements.agencyId, agencyId)).orderBy(desc(agreements.createdAt));
  return jsonOk(rows.map(slim));
});

/** POST /api/agreements — create (Admin or Caretaker for their plot). Pre-fills from tenant, plot & settings. */
export const POST = withApi(async (req: NextRequest) => {
  const role = denyRoles(req, ["landlord", "tenant"], "creating agreements");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  if (!body.tenantId) return jsonError("tenantId required", 400);
  const t = (await db.select().from(tenants).where(and(eq(tenants.id, body.tenantId), eq(tenants.agencyId, agencyId))))[0] as any;
  if (!t) return jsonError("Tenant not found", 404);
  const pl = (await db.select().from(plots).where(and(eq(plots.name, t.plotName), eq(plots.agencyId, agencyId))))[0] as any;
  const st = (await settingsFor(agencyId)) as any;
  const today = new Date().toISOString().slice(0, 10);
  const [row] = await db.insert(agreements).values({
    agencyId,
    refNo: refNo(),
    status: "Awaiting Tenant",
    tenantId: t.id,
    plotName: t.plotName,
    houseNo: t.houseNo,
    unitType: body.unitType || t.unitType || "Bed Sitter",
    building: body.building || t.plotName,
    town: body.town || pl?.location || "Eldoret",
    agreementDate: body.agreementDate || today,
    startDate: body.startDate || t.moveInDate || today,
    monthlyRent: Number(body.monthlyRent ?? t.monthlyRent) || 0,
    deposit: Number(body.deposit ?? t.securityDeposit) || 0,
    waterType: body.waterType || t.waterType || "Postpaid",
    powerType: body.powerType || t.powerType || "Prepaid",
    payAccountName: body.payAccountName ?? (st?.paybillName || "Benom Enterprises"),
    payBank: body.payBank ?? (st?.paybillBank || "HFCB"),
    payNumber: body.payNumber ?? (st?.paybillNumber || "100400"),
    payAccount: body.payAccount ?? (st?.paybillAccount || "Benom"),
    landlordName: body.landlordName ?? (pl?.landlordName || st?.landlordName || ""),
    landlordIdNo: body.landlordIdNo ?? (pl?.landlordIdNo || ""),
    landlordPhone: body.landlordPhone ?? (pl?.landlordPhone || ""),
    tenantName: body.tenantName || t.fullName,
    tenantIdNo: body.tenantIdNo ?? (t.nationalId || ""),
    tenantPhone: body.tenantPhone ?? (t.phone || ""),
    caretakerName: body.caretakerName ?? (t.caretakerName || pl?.caretakerName || ""),
    agentName: body.agentName ?? (st?.managerName || "Beavon Atambo"),
    notes: body.notes || "",
    tenantToken: token(),
    landlordToken: token(),
    createdBy: role,
  }).returning();
  if (role === "caretaker") {
    try { await db.insert(notifications).values({ type: "agreement_created", title: `📝 Agreement ${row.refNo} drafted by caretaker`, message: `${row.plotName} — House ${row.houseNo} • ${row.tenantName}. Send for signing / verify details.`, recipientRole: "admin", agencyId, plotName: row.plotName, houseNo: row.houseNo, tenantName: row.tenantName, phone: row.tenantPhone || "", tenantId: row.tenantId, status: "unread" }); } catch {}
  }
  return jsonOk(row, 201);
});

const EDITABLE = ["unitType", "building", "town", "agreementDate", "startDate", "monthlyRent", "deposit", "waterType", "powerType", "payAccountName", "payBank", "payNumber", "payAccount", "landlordName", "landlordIdNo", "landlordPhone", "tenantName", "tenantIdNo", "tenantPhone", "caretakerName", "agentName", "notes"] as const;

/** PUT /api/agreements — edit party/terms (Admin; Caretaker may fix tenant ID/phone & caretaker name before tenant signs). Void: { id, action: "void" } Admin only. */
export const PUT = withApi(async (req: NextRequest) => {
  const role = denyRoles(req, ["landlord", "tenant"], "editing agreements");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  if (!body.id) return jsonError("id required", 400);
  const cur = (await db.select().from(agreements).where(and(eq(agreements.id, body.id), eq(agreements.agencyId, agencyId))))[0] as any;
  if (!cur) return jsonError("Agreement not found", 404);
  if (body.action === "void") {
    if (role !== "admin") return jsonError("Only Admin can void an agreement", 403);
    const [row] = await db.update(agreements).set({ status: "Voided", notes: `${cur.notes ? cur.notes + "\n" : ""}Voided: ${body.reason || "by Admin"}`, updatedAt: new Date() }).where(eq(agreements.id, body.id)).returning();
    return jsonOk(row);
  }
  if (body.action === "regenerate-links") {
    if (role !== "admin") return jsonError("Only Admin can regenerate links", 403);
    const [row] = await db.update(agreements).set({ tenantToken: token(), landlordToken: token(), updatedAt: new Date() }).where(eq(agreements.id, body.id)).returning();
    return jsonOk(row);
  }
  if (cur.agentStampedAt) return jsonError("Completed agreements cannot be edited — void and create a new one", 409);
  const allowed = role === "admin" ? EDITABLE : (["tenantIdNo", "tenantPhone", "caretakerName", "notes"] as const);
  if (role === "caretaker" && cur.tenantSignature) return jsonError("Tenant has already signed — ask Admin to edit", 409);
  const patch: any = {};
  for (const k of allowed) if (body[k] !== undefined) patch[k] = k === "monthlyRent" || k === "deposit" ? Number(body[k]) || 0 : body[k];
  const [row] = await db.update(agreements).set({ ...patch, updatedAt: new Date() }).where(eq(agreements.id, body.id)).returning();
  return jsonOk(row);
});

/** DELETE /api/agreements?id= — Admin only, drafts/unsigned only */
export const DELETE = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "deleting agreements");
  const agencyId = await agencyIdOf(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return jsonError("id required", 400);
  const cur = (await db.select().from(agreements).where(and(eq(agreements.id, id), eq(agreements.agencyId, agencyId))))[0] as any;
  if (!cur) return jsonOk({ ok: true });
  if (cur.tenantSignature || cur.landlordSignature) return jsonError("Signed agreements cannot be deleted — void it instead", 409);
  await db.delete(agreements).where(and(eq(agreements.id, id), eq(agreements.agencyId, agencyId)));
  return jsonOk({ ok: true });
});
