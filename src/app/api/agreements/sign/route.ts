import { db } from "@/db";
import { agreements, notifications } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, roleOf } from "@/lib/api-utils";
import { deriveStatus } from "@/lib/agreement-text";

export const dynamic = "force-dynamic";

const normId = (s: any) => String(s || "").replace(/\D/g, "");
const isDataUrl = (s: any) => typeof s === "string" && /^data:(image\/(png|jpe?g|webp)|application\/pdf);base64,/.test(s);

/** Public: GET /api/agreements/sign?token=… → the agreement for the signing page (which party the token belongs to). */
export const GET = withApi(async (req: NextRequest) => {
  const token = new URL(req.url).searchParams.get("token") || "";
  if (!token) return jsonError("token required", 400);
  let rows = await db.select().from(agreements).where(eq(agreements.tenantToken, token));
  let party: "tenant" | "landlord" = "tenant";
  if (!rows.length) { rows = await db.select().from(agreements).where(eq(agreements.landlordToken, token)); party = "landlord"; }
  if (!rows.length) return jsonError("This signing link is invalid or has been regenerated. Ask Ambua Nest Realty for a new link.", 404);
  const a: any = rows[0];
  if (a.status === "Voided") return jsonError("This agreement has been voided.", 410);
  // Never leak tokens or the other party's ID numbers to the public page
  const { tenantToken, landlordToken, tenantIdNo, landlordIdNo, ...safe } = a;
  return jsonOk({ ...safe, party, tenantIdHint: tenantIdNo ? `•••${String(tenantIdNo).slice(-3)}` : "", landlordIdHint: landlordIdNo ? `•••${String(landlordIdNo).slice(-3)}` : "", requiresIdVerification: party === "tenant" ? !!tenantIdNo : !!landlordIdNo });
});

/**
 * POST /api/agreements/sign
 *  { token, party:"tenant"|"landlord", idNumber, agree:true, signature:dataURL }         — public online signing via link
 *  { id, party:"caretaker", signature?|notPresent:true, caretakerName? }                  — x-role caretaker/admin
 *  { id, party:"landlord", signature }                                                    — x-role landlord/admin (in-app)
 *  { id, party:"agent", signature?, agentName? }                                          — x-role admin ONLY (final stamp)
 *  { id, party:"offline", scanData:dataURL, scanName, signedParties:["tenant","landlord"] } — caretaker/admin upload of pen-signed scan
 */
export const POST = withApi(async (req: NextRequest) => {
  const body = await readJsonBody(req);
  const role = roleOf(req);
  const party = String(body.party || "").toLowerCase();
  let a: any = null;
  let viaToken: "tenant" | "landlord" | null = null;
  if (body.token) {
    let rows = await db.select().from(agreements).where(eq(agreements.tenantToken, String(body.token)));
    if (rows.length) viaToken = "tenant"; else { rows = await db.select().from(agreements).where(eq(agreements.landlordToken, String(body.token))); if (rows.length) viaToken = "landlord"; }
    if (!rows.length) return jsonError("Invalid or expired signing link", 404);
    a = rows[0];
  } else if (body.id) {
    a = (await db.select().from(agreements).where(eq(agreements.id, String(body.id))))[0];
    if (!a) return jsonError("Agreement not found", 404);
  } else return jsonError("id or token required", 400);
  if (a.status === "Voided") return jsonError("Agreement is voided", 410);
  if (a.agentStampedAt && party !== "agent") return jsonError("Agreement is already completed and stamped", 409);
  // Public (token) requests are NEVER treated as Admin, even without an x-role header
  const isAdmin = role === "admin" && !viaToken;

  const now = new Date();
  const patch: any = { updatedAt: now };
  const notify = async (recipientRole: "admin" | "caretaker" | "landlord", title: string, message: string) => {
    try { await db.insert(notifications).values({ type: "agreement", title, message, recipientRole, plotName: a.plotName, houseNo: a.houseNo, tenantName: a.tenantName, phone: a.tenantPhone || "", tenantId: a.tenantId, status: "unread" }); } catch {}
  };

  if (party === "tenant") {
    if (viaToken !== "tenant" && !isAdmin) return jsonError("Tenant signs via their personal link (or Admin records an offline signature)", 403);
    if (viaToken === "tenant") {
      if (body.agree !== true) return jsonError('Please tick "I have read and agree" to sign', 400);
      if (a.tenantIdNo && normId(body.idNumber) !== normId(a.tenantIdNo)) return jsonError("National ID does not match the ID on this agreement. Contact Ambua Nest Realty if your ID was recorded incorrectly.", 403);
      if (!a.tenantIdNo && normId(body.idNumber).length >= 6) patch.tenantIdNo = normId(body.idNumber);
      patch.tenantIdVerified = true;
    }
    if (!isDataUrl(body.signature)) return jsonError("A drawn or uploaded signature image is required", 400);
    patch.tenantSignature = body.signature; patch.tenantSignedAt = now; patch.tenantSignMode = body.mode === "offline" ? "offline" : "online";
    const next = { ...a, ...patch }; patch.status = deriveStatus(next);
    const [row] = await db.update(agreements).set(patch).where(eq(agreements.id, a.id)).returning();
    await notify("admin", `✍️ Tenant signed ${a.refNo}`, `${a.tenantName} signed the tenancy agreement for House ${a.houseNo}, ${a.plotName}. Next: Landlord signature.`);
    await notify("landlord", `✍️ Agreement ${a.refNo} ready for your signature`, `${a.tenantName} (House ${a.houseNo}, ${a.plotName}) has signed. Please sign the Landlord block in your Landlord view.`);
    const { tenantToken, landlordToken, ...safe } = row as any; return jsonOk(viaToken ? safe : row);
  }

  if (party === "caretaker") {
    if (viaToken) return jsonError("Caretaker witness is recorded in-app", 403);
    if (role === "landlord") return jsonError("Landlord cannot sign as caretaker witness", 403);
    if (!a.tenantSignature && !a.offlineScanData && body.notPresent !== true) return jsonError("Witness signature is recorded after the tenant signs (you can still mark 'not present')", 409);
    if (body.notPresent === true) { patch.caretakerNotPresent = true; patch.caretakerSignature = ""; patch.caretakerSignedAt = null; }
    else {
      if (!isDataUrl(body.signature)) return jsonError("Caretaker signature image required (or mark 'Caretaker Not Present at Signing')", 400);
      patch.caretakerNotPresent = false; patch.caretakerSignature = body.signature; patch.caretakerSignedAt = now;
    }
    if (body.caretakerName) patch.caretakerName = String(body.caretakerName).trim();
    const [row] = await db.update(agreements).set(patch).where(eq(agreements.id, a.id)).returning();
    return jsonOk(row);
  }

  if (party === "landlord") {
    if (viaToken === "tenant") return jsonError("This link is for the tenant", 403);
    if (!viaToken && role === "caretaker") return jsonError("Caretakers cannot sign for the Landlord", 403);
    if (viaToken === "landlord") {
      if (body.agree !== true) return jsonError('Please tick "I have read and agree" to sign', 400);
      if (a.landlordIdNo && normId(body.idNumber) !== normId(a.landlordIdNo)) return jsonError("ID / Reg No. does not match the Landlord on this agreement.", 403);
    }
    if (!a.tenantSignature && !a.offlineScanData && !isAdmin) return jsonError("The Tenant must sign first (sequential signing)", 409);
    if (!isDataUrl(body.signature)) return jsonError("A drawn or uploaded signature image is required", 400);
    patch.landlordSignature = body.signature; patch.landlordSignedAt = now; patch.landlordSignMode = body.mode === "offline" ? "offline" : "online";
    const next = { ...a, ...patch }; patch.status = deriveStatus(next);
    const [row] = await db.update(agreements).set(patch).where(eq(agreements.id, a.id)).returning();
    await notify("admin", `✍️ Landlord signed ${a.refNo}`, `${a.landlordName || "Landlord"} signed for House ${a.houseNo}, ${a.plotName}. Next: Agent stamp.`);
    const { tenantToken, landlordToken, ...safe } = row as any; return jsonOk(viaToken ? safe : row);
  }

  if (party === "agent") {
    if (!isAdmin) return jsonError("Only Admin/Agent can apply the official stamp", 403);
    if (!a.tenantSignature && !a.offlineScanData) return jsonError("Tenant signature (or uploaded signed scan) is required before stamping", 409);
    if (!a.landlordSignature && !a.offlineScanData) return jsonError("Landlord signature (or uploaded signed scan) is required before stamping", 409);
    if (body.signature && !isDataUrl(body.signature)) return jsonError("Invalid agent signature image", 400);
    patch.agentSignature = body.signature || a.agentSignature || ""; patch.agentName = body.agentName || a.agentName; patch.agentStampedAt = now; patch.status = "Completed";
    const [row] = await db.update(agreements).set(patch).where(eq(agreements.id, a.id)).returning();
    await notify("caretaker", `✅ Agreement ${a.refNo} completed & stamped`, `House ${a.houseNo}, ${a.plotName} — ${a.tenantName}. Download the PDF for filing.`);
    await notify("landlord", `✅ Agreement ${a.refNo} completed & stamped`, `House ${a.houseNo}, ${a.plotName} — ${a.tenantName}. Download the PDF from your Landlord view.`);
    return jsonOk(row);
  }

  if (party === "offline") {
    if (viaToken || role === "landlord") return jsonError("Offline scans are uploaded by Caretaker or Admin", 403);
    if (!isDataUrl(body.scanData)) return jsonError("Upload a photo (PNG/JPG) or PDF of the signed agreement", 400);
    if (String(body.scanData).length > 7_000_000) return jsonError("Scan too large — keep under ~5 MB (take a smaller photo)", 413);
    patch.offlineScanData = body.scanData; patch.offlineScanName = String(body.scanName || "signed-agreement").slice(0, 120); patch.offlineScanUploadedBy = role; patch.offlineScanUploadedAt = now;
    const parts: string[] = Array.isArray(body.signedParties) ? body.signedParties : [];
    if (parts.includes("tenant") && !a.tenantSignature) { patch.tenantSignMode = "offline"; patch.tenantSignedAt = now; }
    if (parts.includes("landlord") && !a.landlordSignature) { patch.landlordSignMode = "offline"; patch.landlordSignedAt = now; }
    if (parts.includes("caretaker")) { patch.caretakerSignedAt = now; patch.caretakerNotPresent = false; }
    const next = { ...a, ...patch }; patch.status = deriveStatus(next);
    const [row] = await db.update(agreements).set(patch).where(eq(agreements.id, a.id)).returning();
    await notify("admin", `📎 Signed scan uploaded for ${a.refNo}`, `${role} uploaded the pen-signed agreement for House ${a.houseNo}, ${a.plotName}. Review and apply the official stamp.`);
    await notify("landlord", `📎 Signed agreement scan for ${a.refNo}`, `A pen-signed copy for House ${a.houseNo}, ${a.plotName} was uploaded. Sign the Landlord block if you have not yet.`);
    return jsonOk(row);
  }

  return jsonError("party must be tenant|caretaker|landlord|agent|offline", 400);
});
