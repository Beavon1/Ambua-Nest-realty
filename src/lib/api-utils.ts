import { NextResponse } from "next/server";
import { computeEffectiveBilling, type AgencyRow } from "./tenant";

export function jsonError(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, error: message, ...(extra || {}) }, { status });
}

export function assertWritableAgency(agency: AgencyRow | null): NextResponse | null {
  if (!agency) {
    return jsonError("Authentication required. Please log in to your agency workspace.", 401);
  }
  const billing = computeEffectiveBilling(agency);
  if (billing.isWriteLocked) {
    return jsonError(
      "Your subscription has expired. Pay via M-Pesa Buy Goods — Till Number: 9597373 (Till Name: Beavon Atambo) and paste your M-Pesa SMS to auto-renew.",
      402,
      { billingLocked: true, tillNumber: "9597373", tillName: "Beavon Atambo" }
    );
  }
  return null;
}
