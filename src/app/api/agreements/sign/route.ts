import { db } from "@/db";
import { agreements, notifications } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, roleOf } from "@/lib/api-utils";
import { deriveStatus, STATUS_FULLY_APPROVED, STATUS_AGENT_STAMPED, STATUS_TENANT_SIGNED, tenantHasExecuted, landlordHasApproved, agentHasStamped } from "@/lib/agreement-text";
import { lockStagePhotos } from "@/lib/photo-lock";
import { agencyIdOf } from "@/lib/tenant";
import { and } from "drizzle-orm";

export const dynamic = "force-dynamic";

const normId = (s: any) => String(s || "").replace(/\D/g, "");
const isDataUrl = (s: any) => typeof s === "string" && /^data:(image\/(png|jpe?g|webp)|application\/pdf);base64,/.test(s);
const isTrue = (v: any) => v === true || v === "true" || v === 1 || v === "1";

/** Public: GET /api/agreements/sign?token=… → agreement for the signing screen (which party owns the token). */
export const GET = withApi(async (req: NextRequest) => {
  const token = new URL(req.url).searchParams.get("token") || "";
  if (!token) return jsonError("token required", 400);
  let rows = await db.select().from(agreements).where(eq(agreements.tenantToken, token));
  let party: "tenant" | "landlord" = "tenant";
  if (!rows.length) { rows = await db.select().from(agreements).where(eq(agreements.landlordToken, token)); party = "landlord"; }
  if (!rows.length) return jsonError("This signing link is invalid or has been regenerated. Ask Ambua Nest Realty for a new link.", 404);
  const a: any = rows[0];
  if (a.status === "Voided") return jsonError("This agreement has been voided.", 410);
  const { tenantToken, landlordToken, tenantIdNo, landlordIdNo, ...safe } = a;
  return jsonOk({
    ...safe, party,
    tenantIdHint: tenantIdNo ? `•••${String(tenantIdNo).slice(-3)}` : "",
    landlordIdHint: landlordIdNo ? `•••${String(landlordIdNo).slice(-3)}` : "",
    requiresIdVerification: false, // identity may be completed with signature OR National ID
    hasIdOnFile: !!tenantIdNo,
    tenantExecuted: tenantHasExecuted(a),
    canLandlordApprove: agentHasStamped(a) && !landlordHasApproved(a),
    landlordApproved: landlordHasApproved(a),
  });
});

/**
 * POST /api/agreements/sign — execution & one-tap approvals
 *  TENANT   { token|id, party:"tenant", agree:true, signature?|idNumber? }  — signature OR National ID (either works)
 *  WITNESS  { id, party:"caretaker", approved:true } | { notPresent:true }  — one tap, caretaker/admin only
 *  AGENT    { id, party:"agent", approved:true }                            — one tap stamp → routes to Landlord
 *  LANDLORD { id|token, party:"landlord", approved:true }                   — one tap final approval
 *  OFFLINE  { id, party:"offline", scanData, scanName, signedParties:[] }   — caretaker/admin upload of pen-signed scan
 */
export const POST = withApi(async (req: NextRequest) => {
  const body = await readJsonBody(req);
  const role = roleOf(req);
  const party = String(body.party || "").toLowerCase();
  let a: any = null;
  let viaToken: "tenant" | "landlord" | null = null;
  if (body.token) {
    const rows = await db.select().from(agreements).where(or(eq(agreements.tenantToken, String(body.token)), eq(agreements.landlordToken, String(body.token))));
    if (!rows.length) return jsonError("Invalid or expired signing link", 404);
    a = rows[0]; viaToken = a.tenantToken === String(body.token) ? "tenant" : "landlord";
  } else if (body.id) {
    a = (await db.select().from(agreements).where(eq(agreements.id, String(body.id))))[0];
    if (!a) return jsonError("Agreement not found", 404);
  } else return jsonError("id or token required", 400);
  if (a.status === "Voided") return jsonError("Agreement is voided", 410);
  // Public (token) requests are never Admin, even without an x-role header
  const isAdmin = role === "admin" && !viaToken && (req.headers.get("x-role") || "").toLowerCase() === "admin";
  const agencyId = a.agencyId as string;
  const now = new Date();
  const patch: any = { updatedAt: now };
  const notify = async (recipientRole: "admin" | "caretaker" | "landlord", title: string, message: string) => {
    try { await db.insert(notifications).values({ agencyId, type: "agreement", title, message, recipientRole, plotName: a.plotName, houseNo: a.houseNo, tenantName: a.tenantName, phone: a.tenantPhone || "", tenantId: a.tenantId, status: "unread" }); } catch {}
  };
  const finish = async (extra: any = {}) => {
    const next = { ...a, ...patch };
    patch.status = deriveStatus(next);
    const [row] = await db.update(agreements).set(patch).where(eq(agreements.id, a.id)).returning();
    const { tenantToken, landlordToken, ...safe } = row as any;
    return jsonOk({ ...(viaToken ? safe : row), ...extra });
  };

  /* ---------------- 1. TENANT — drawn signature AND/OR National ID ---------------- */
  if (party === "tenant") {
    if (viaToken !== "tenant" && !isAdmin) return jsonError("Tenant executes via their agreement link (or Admin/Caretaker records it in office)", 403);
    if (tenantHasExecuted(a) && !isAdmin) return jsonError("This agreement has already been executed by the tenant", 409);
    if (!isTrue(body.agree)) return jsonError('Please tick "I have read and agree to all terms and condition photos of this agreement"', 400);
    const sig = isDataUrl(body.signature) ? body.signature : "";
    const idTyped = normId(body.idNumber || body.nationalId || body.passportNo);
    if (!sig && idTyped.length < 5) return jsonError("Provide a drawn signature OR your National ID / Passport number — either one is enough.", 400);
    if (idTyped) {
      if (a.tenantIdNo && normId(a.tenantIdNo) !== idTyped) return jsonError("National ID does not match the ID on this agreement. Contact Ambua Nest Realty if it was recorded incorrectly.", 403);
      patch.tenantIdNo = a.tenantIdNo || idTyped;
      patch.tenantIdVerified = true;
    }
    if (sig) patch.tenantSignature = sig;
    patch.tenantSignedAt = now;
    patch.tenantSignedVia = sig && idTyped ? "both" : sig ? "signature" : "national_id";
    patch.tenantSignMode = viaToken === "tenant" ? "online" : "recorded in office";
    patch.status = deriveStatus({ ...a, ...patch });
    // Signing approves + locks the Before Move-In condition photos recorded so far
    const locked = await lockStagePhotos({ ...a, ...patch }, "move_in", {
      approvedName: a.tenantName, approvedIdNo: patch.tenantIdNo || a.tenantIdNo || "",
      mode: viaToken === "tenant" ? "at signing (online)" : "at signing (recorded by Agent)",
    });
    await notify("admin", `✍️ Tenant execution recorded — ${a.refNo}`, `${a.tenantName} executed the agreement for House ${a.houseNo}, ${a.plotName} (${patch.tenantSignedVia}).${locked ? ` Move-In condition photos locked (${locked.locked}).` : ""} Next: Agent stamp.`);
    await notify("caretaker", `✍️ ${a.tenantName} signed ${a.refNo}`, `House ${a.houseNo}, ${a.plotName} — awaiting Agent stamp${locked ? " • move-in photos locked" : ""}. You may confirm as witness.`);
    return finish({ lockedPhotos: locked?.locked || 0, manifestHash: locked?.manifestHash || null });
  }

  /* ---------------- 2. CARETAKER WITNESS — one tap ---------------- */
  if (party === "caretaker") {
    if (viaToken) return jsonError("Caretaker witness is confirmed in the app", 403);
    if (role === "landlord") return jsonError("Landlord cannot confirm as caretaker witness", 403);
    if (!tenantHasExecuted(a) && !isTrue(body.notPresent)) return jsonError("The tenant executes first — you can still mark 'Caretaker Not Present'", 409);
    if (isTrue(body.notPresent)) { patch.caretakerNotPresent = true; patch.caretakerApprovedAt = null; patch.caretakerSignature = ""; }
    else { patch.caretakerNotPresent = false; patch.caretakerApprovedAt = now; patch.caretakerSignature = ""; }
    if (body.caretakerName) patch.caretakerName = String(body.caretakerName).trim().slice(0, 80);
    patch.status = deriveStatus({ ...a, ...patch });
    return finish();
  }

  /* ---------------- 3a. ADMIN APPROVAL — automatic official stamp + routing ---------------- */
  if (party === "approve" || (party === "agent" && isTrue(body.auto)) ) {
    if (!isAdmin) return jsonError("Only Admin/Manager can approve & stamp", 403);
    if (!tenantHasExecuted(a)) return jsonError("The tenant must execute the agreement first", 409);
    const already = agentHasStamped(a);
    if (already && !isTrue(body.restamp)) {
      // Already stamped → just make sure it is routed; no duplicate stamp.
      return finish({ alreadyStamped: true, routedToLandlord: true });
    }
    patch.agentStampedAt = now;
    patch.agentName = String(body.agentName || a.agentName || "").slice(0, 80);
    if (isDataUrl(body.signature)) patch.agentSignature = body.signature;
    patch.status = deriveStatus({ ...a, ...patch });
    await notify("landlord", `🔏 STAMPED & APPROVED — ${a.refNo} awaits your one-tap approval`, `${a.plotName} — House ${a.houseNo}, tenant ${a.tenantName}. Ambua Nest Realty applied the official stamp (${a.refNo}). Open your Landlord view → Agreements → ✅ Approved and tap "Approved".`);
    await notify("caretaker", `🔏 ${a.refNo} stamped & approved by Admin`, `${a.plotName} — House ${a.houseNo}. Awaiting Landlord one-tap approval.`);
    await notify("admin", `🔏 ${a.refNo} stamped & routed to Landlord`, `Official stamp applied ${now.toLocaleString("en-KE")} • forwarded to ${a.landlordName || "the Landlord"}'s dashboard.`);
    return finish({ stamped: true, routedToLandlord: true, agentName: patch.agentName, agentStampedAt: now });
  }

  /* ---------------- 3. AGENT — one tap stamp, then route to Landlord ---------------- */
  if (party === "agent") {
    if (!isAdmin) return jsonError("Only Admin/Agent can apply the official stamp", 403);
    if (!tenantHasExecuted(a)) return jsonError("The tenant must execute the agreement first", 409);
    const re = isTrue(body.restamp);
    if (agentHasStamped(a) && !re) return jsonError("Already stamped — it has been routed to the Landlord", 409);
    patch.agentStampedAt = now;
    patch.agentName = String(body.agentName || a.agentName || "").slice(0, 80);
    patch.agentSignature = isDataUrl(body.signature) ? body.signature : "";
    patch.status = deriveStatus({ ...a, ...patch });
    await notify("landlord", `🔏 ${a.refNo} stamped & routed for your approval`, `House ${a.houseNo}, ${a.plotName} — tenant ${a.tenantName}. Ambua Nest Realty has applied the official stamp. Open your Landlord view and tap "Approve Agreement".`);
    await notify("caretaker", `🔏 ${a.refNo} stamped — awaiting Landlord`, `House ${a.houseNo}, ${a.plotName}.`);
    return finish();
  }

  /* ---------------- 4. LANDLORD — one tap final approval ---------------- */
  if (party === "landlord") {
    if (viaToken === "tenant") return jsonError("This link belongs to the tenant", 403);
    if (!agentHasStamped(a) && !(isAdmin && isTrue(body.override))) return jsonError("Awaiting the Agent's official stamp — the agreement is routed to you after Ambua Nest Realty stamps it.", 409);
    if (landlordHasApproved(a) && !isAdmin) return jsonError("You have already approved this agreement", 409);
    if (!isTrue(body.approved) && !isTrue(body.agree)) return jsonError("Tap Approve to confirm", 400);
    patch.landlordApprovedAt = now;
    patch.landlordSignedAt = now;
    patch.landlordSignMode = viaToken === "landlord" ? "online (one tap)" : "one tap";
    patch.landlordSignature = isDataUrl(body.signature) ? body.signature : "";
    patch.status = STATUS_FULLY_APPROVED;
    await notify("admin", `✅ ${a.refNo} FULLY APPROVED & EXECUTED`, `${a.landlordName || "Landlord"} approved House ${a.houseNo}, ${a.plotName} (tenant ${a.tenantName}). Download the PDF for filing.`);
    await notify("caretaker", `✅ ${a.refNo} fully executed`, `House ${a.houseNo}, ${a.plotName} — all parties approved.`);
    return finish();
  }

  /* ---------------- 5. OFFLINE pen-signed scan ---------------- */
  if (party === "offline") {
    if (viaToken || role === "landlord") return jsonError("Offline scans are uploaded by Caretaker or Admin", 403);
    if (!isDataUrl(body.scanData)) return jsonError("Upload a photo (PNG/JPG) or PDF of the signed agreement", 400);
    if (String(body.scanData).length > 7_000_000) return jsonError("Scan too large — keep under ~5 MB (take a smaller photo)", 413);
    patch.offlineScanData = body.scanData; patch.offlineScanName = String(body.scanName || "signed-agreement").slice(0, 120);
    patch.offlineScanUploadedBy = role; patch.offlineScanUploadedAt = now;
    const parts: string[] = Array.isArray(body.signedParties) ? body.signedParties : [];
    if (parts.includes("tenant") && !a.tenantSignedAt) { patch.tenantSignMode = "offline"; patch.tenantSignedAt = now; patch.tenantSignedVia = "offline scan"; }
    if (parts.includes("caretaker")) { patch.caretakerApprovedAt = now; patch.caretakerNotPresent = false; }
    if (parts.includes("landlord") && !landlordHasApproved(a)) { patch.landlordApprovedAt = now; patch.landlordSignedAt = now; patch.landlordSignMode = "offline"; }
    patch.status = deriveStatus({ ...a, ...patch });
    await notify("admin", `📎 Signed scan uploaded for ${a.refNo}`, `${role} uploaded the pen-signed agreement for House ${a.houseNo}, ${a.plotName}. Review and apply the official stamp.`);
    await notify("landlord", `📎 Signed agreement scan for ${a.refNo}`, `A pen-signed copy for House ${a.houseNo}, ${a.plotName} was uploaded.`);
    return finish();
  }

  return jsonError("party must be tenant|caretaker|landlord|agent|offline", 400);
});
