"use client";

import React, { useState } from "react";
import { Download, MessageSquare, Printer, X } from "lucide-react";
import type { AgencyRecord, PaymentRecord, TenantRecord } from "@/lib/types";
import { AgencyStamp } from "./AgencyStamp";
import { buildFullPaymentMessage, buildWhatsAppUrl, formatKsh } from "@/lib/messages";
import { generateReceiptPdfBytes } from "@/lib/pdf-generator";

interface ReceiptModalProps {
  agency: AgencyRecord;
  payment: PaymentRecord;
  tenant?: TenantRecord;
  onClose: () => void;
}

export function ReceiptModal({ agency, payment, tenant, onClose }: ReceiptModalProps) {
  const [busy, setBusy] = useState(false);

  const isApproved = payment.status === "Approved";

  const whatsappSummary = tenant
    ? buildFullPaymentMessage({
        agency,
        tenant,
        forMonth: payment.forMonth,
        totalPaid: payment.amount,
        receiptCode: payment.receiptCode,
        txnCode: payment.txnCode,
      })
    : [
        `Hello ${payment.tenantName},`,
        `${agency.name} confirms payment of ${formatKsh(payment.amount)} for ${payment.plotName} - House ${payment.houseNo} (${payment.forMonth}).`,
        `Code: ${payment.txnCode} | Receipt: ${payment.receiptCode} | Status: ${payment.status}.`,
      ].join("\n");

  async function handleDownloadPdf() {
    setBusy(true);
    try {
      const bytes = await generateReceiptPdfBytes(agency, payment);
      const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${payment.receiptCode}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-xs overflow-y-auto p-3 sm:p-6">
      <div className="mx-auto max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-4">
        <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-5 py-3 flex items-center justify-between gap-2 print:hidden">
          <h3 className="text-sm font-bold text-slate-900">
            Payment Receipt — {payment.receiptCode}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-1.5 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              A4 PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-100 hover:bg-slate-200 p-1.5 text-slate-700"
              aria-label="Close receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              {agency.logoData && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={agency.logoData}
                  alt={agency.name}
                  className="h-11 w-11 rounded-xl object-contain border border-slate-200 p-0.5"
                />
              )}
              <div>
                <h2 className="text-base font-extrabold uppercase text-emerald-900">
                  {agency.name}
                </h2>
                <p className="text-xs text-slate-500">
                  {agency.tagline} • {agency.location} • {agency.phone}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="font-mono text-xs font-bold text-slate-900">
                {payment.receiptCode}
              </p>
              <span
                className={`inline-block mt-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  isApproved
                    ? "bg-emerald-100 text-emerald-800"
                    : payment.status === "Not Approved"
                    ? "bg-red-100 text-red-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {payment.status}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 rounded-xl border border-slate-200 p-4">
            <div>
              <span className="text-slate-500">Tenant</span>
              <p className="font-bold text-slate-900">{payment.tenantName}</p>
            </div>
            <div>
              <span className="text-slate-500">Plot &amp; Unit</span>
              <p className="font-bold text-slate-900">
                {payment.plotName} — {payment.houseNo}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Amount Paid</span>
              <p className="text-base font-extrabold tabular-nums text-emerald-700">
                {formatKsh(payment.amount)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">M-Pesa / Reference Code</span>
              <p className="font-mono font-bold text-slate-900">{payment.txnCode}</p>
            </div>
            <div>
              <span className="text-slate-500">Billing Month</span>
              <p className="font-semibold text-slate-800">{payment.forMonth}</p>
            </div>
            <div>
              <span className="text-slate-500">Date Paid</span>
              <p className="font-semibold text-slate-800">{payment.paidAt}</p>
            </div>
          </div>

          {payment.landlordSmsVerified && (
            <p className="text-xs font-semibold text-emerald-700">
              ✓ Verified by Landlord SMS Auto-Match
            </p>
          )}

          {/* Universal Official Stamp — Pending payments NEVER show the official stamp */}
          <div className="pt-1">
            <AgencyStamp
              agency={agency}
              refCode={payment.receiptCode}
              timestamp={payment.approvedAt || payment.paidAt}
              approved={isApproved}
              pendingLabel="AWAITING ADMIN APPROVAL"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 print:hidden">
            <a
              href={buildWhatsAppUrl(payment.phone, whatsappSummary)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-semibold"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Send Receipt via WhatsApp
            </a>
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(whatsappSummary)}
              className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
            >
              Copy Summary
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
