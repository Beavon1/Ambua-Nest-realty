import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, denyRoles } from "@/lib/api-utils";
import { verifySmsPayments } from "@/lib/sms-verify";
import { agencyIdOf } from "@/lib/tenant";
import { db } from "@/db";
import { notifications } from "@/db/schema";

export const dynamic = "force-dynamic";

/**
 * POST /api/payments/sms-verify — paste raw SMS text, auto-match & verify.
 * Allowed: Landlord (Benedict Nyatangi) and Admin. Body: { text }
 * This is the ONLY payment-related write the Landlord may perform.
 */
export const POST = withApi(async (req: NextRequest) => {
  const role = denyRoles(req, ["caretaker", "tenant"], "verifying payments from SMS");
  const body = await readJsonBody(req);
  const text = String(body.text || body.sms || "").trim();
  if (!text) return jsonError("Paste at least one SMS message", 400);
  if (text.length > 60000) return jsonError("Too much text — paste up to ~60,000 characters at a time", 413);
  const agencyId = await agencyIdOf(req);
  const summary = await verifySmsPayments(text, role === "landlord" ? "landlord" : "admin", role === "landlord" ? "Benedict Nyatangi (Landlord)" : "Admin / Agent", agencyId);
  if (summary.verified > 0) {
    try {
      await db.insert(notifications).values({
        type: "sms_verified",
        title: `✓ ${summary.verified} payment${summary.verified > 1 ? "s" : ""} verified from SMS${role === "landlord" ? " by Landlord" : ""}`,
        message: `${summary.verified} exact match(es) auto-confirmed${summary.mismatches ? ` • ${summary.mismatches} amount mismatch(es)` : ""}${summary.unmatched ? ` • ${summary.unmatched} unmatched code(s)` : ""}.`,
        agencyId, recipientRole: "admin", status: "unread",
      });
    } catch {}
  }
  return jsonOk({ ok: true, ...summary });
});
