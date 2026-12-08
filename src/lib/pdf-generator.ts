import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type {
  AgencyRecord,
  AgreementPhotoRecord,
  AgreementRecord,
  PaymentRecord,
  TenantRecord,
} from "./types";
import { formatKsh } from "./messages";

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN = 44;
const CONTENT_WIDTH = A4_WIDTH - MARGIN * 2;

const EMERALD = rgb(0.02, 0.45, 0.31);
const SLATE_900 = rgb(0.06, 0.09, 0.16);
const SLATE_600 = rgb(0.28, 0.33, 0.41);
const SLATE_200 = rgb(0.88, 0.91, 0.94);
const AMBER_700 = rgb(0.71, 0.33, 0.04);

interface PdfCursor {
  doc: PDFDocument;
  page: PDFPage;
  y: number;
  regular: PDFFont;
  bold: PDFFont;
  agencyName: string;
}

function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const paragraphs = (text || "").split("\n");
  const out: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${line} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
      } else {
        out.push(line);
        line = words[i];
      }
    }
    out.push(line);
  }
  return out;
}

function ensureSpace(ctx: PdfCursor, neededHeight: number): void {
  if (ctx.y - neededHeight < MARGIN + 34) {
    ctx.page = ctx.doc.addPage([A4_WIDTH, A4_HEIGHT]);
    ctx.y = A4_HEIGHT - MARGIN;
  }
}

function drawLines(
  ctx: PdfCursor,
  text: string,
  options?: {
    size?: number;
    bold?: boolean;
    color?: ReturnType<typeof rgb>;
    lineHeight?: number;
    indent?: number;
  }
): void {
  const size = options?.size ?? 9.5;
  const font = options?.bold ? ctx.bold : ctx.regular;
  const color = options?.color ?? SLATE_900;
  const lineHeight = options?.lineHeight ?? size * 1.42;
  const indent = options?.indent ?? 0;

  const lines = wrapLines(text, font, size, CONTENT_WIDTH - indent);
  for (const line of lines) {
    ensureSpace(ctx, lineHeight);
    if (line) {
      ctx.page.drawText(line, {
        x: MARGIN + indent,
        y: ctx.y,
        size,
        font,
        color,
      });
    }
    ctx.y -= lineHeight;
  }
}

function drawSectionHeader(ctx: PdfCursor, title: string): void {
  ensureSpace(ctx, 26);
  ctx.y -= 6;
  ctx.page.drawRectangle({
    x: MARGIN,
    y: ctx.y - 3,
    width: CONTENT_WIDTH,
    height: 17,
    color: rgb(0.94, 0.97, 0.96),
  });
  ctx.page.drawText(title, {
    x: MARGIN + 6,
    y: ctx.y + 1,
    size: 9.5,
    font: ctx.bold,
    color: EMERALD,
  });
  ctx.y -= 18;
}

function drawOfficialStampBox(
  ctx: PdfCursor,
  agency: Pick<AgencyRecord, "name" | "tagline" | "location">,
  refCode: string,
  stampedAt: string,
  approved: boolean
): void {
  ensureSpace(ctx, 74);
  const boxH = 66;
  const boxW = 240;
  const x = A4_WIDTH - MARGIN - boxW;
  const y = ctx.y - boxH;

  ctx.page.drawRectangle({
    x,
    y,
    width: boxW,
    height: boxH,
    borderColor: approved ? EMERALD : AMBER_700,
    borderWidth: 1.5,
    color: approved ? rgb(0.95, 0.99, 0.97) : rgb(1, 0.98, 0.93),
  });

  ctx.page.drawText(agency.name.toUpperCase(), {
    x: x + 10,
    y: y + boxH - 15,
    size: 9.5,
    font: ctx.bold,
    color: approved ? EMERALD : AMBER_700,
  });
  ctx.page.drawText(
    approved ? "APPROVED & STAMPED — OFFICIAL AGENCY SEAL" : "AWAITING ADMIN APPROVAL",
    {
      x: x + 10,
      y: y + boxH - 28,
      size: 7.8,
      font: ctx.bold,
      color: approved ? EMERALD : AMBER_700,
    }
  );
  ctx.page.drawText(`${agency.tagline || "Where every nest becomes a home"} (${agency.location})`, {
    x: x + 10,
    y: y + boxH - 40,
    size: 7.2,
    font: ctx.regular,
    color: SLATE_600,
  });
  ctx.page.drawText(`Ref: ${refCode} • ${stampedAt}`, {
    x: x + 10,
    y: y + boxH - 52,
    size: 7.2,
    font: ctx.regular,
    color: SLATE_600,
  });
  ctx.y = y - 10;
}

function addPageFooters(doc: PDFDocument, font: PDFFont, agencyName: string, refCode: string): void {
  const pages = doc.getPages();
  const total = pages.length;
  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: MARGIN, y: 34 },
      end: { x: A4_WIDTH - MARGIN, y: 34 },
      thickness: 0.5,
      color: SLATE_200,
    });
    p.drawText(`${agencyName} • Official Document (${refCode})`, {
      x: MARGIN,
      y: 22,
      size: 7.5,
      font,
      color: SLATE_600,
    });
    const pgLabel = `Page ${idx + 1} of ${total}`;
    const w = font.widthOfTextAtSize(pgLabel, 7.5);
    p.drawText(pgLabel, {
      x: A4_WIDTH - MARGIN - w,
      y: 22,
      size: 7.5,
      font,
      color: SLATE_600,
    });
  });
}

async function tryEmbedImage(doc: PDFDocument, dataUrl: string) {
  if (!dataUrl || !dataUrl.startsWith("data:image/")) return null;
  try {
    const base64 = dataUrl.split(",")[1];
    if (!base64) return null;
    const binStr = atob(base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    if (dataUrl.startsWith("data:image/png")) return await doc.embedPng(bytes);
    if (dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg")) {
      return await doc.embedJpg(bytes);
    }
  } catch {
    return null;
  }
  return null;
}

export async function generateAgreementPdfBytes(
  agency: AgencyRecord,
  agreement: AgreementRecord,
  photos: AgreementPhotoRecord[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([A4_WIDTH, A4_HEIGHT]);

  const ctx: PdfCursor = {
    doc,
    page,
    y: A4_HEIGHT - MARGIN,
    regular,
    bold,
    agencyName: agency.name,
  };

  // Header
  drawLines(ctx, agency.name.toUpperCase(), { size: 15, bold: true, color: EMERALD });
  drawLines(ctx, `"${agency.tagline || "Where every nest becomes a home"}"`, {
    size: 9,
    color: SLATE_600,
  });
  drawLines(ctx, "RESIDENTIAL TENANCY AGREEMENT", { size: 13, bold: true, color: SLATE_900 });
  drawLines(ctx, "REPUBLIC OF KENYA - STANDARD RESIDENTIAL LEASE FRAMEWORK", {
    size: 8.5,
    bold: true,
    color: SLATE_600,
  });
  drawLines(
    ctx,
    `Agreement Ref: ${agreement.refCode}   |   Status: ${agreement.status}`,
    { size: 8.5, bold: true, color: EMERALD }
  );
  ctx.y -= 6;

  drawLines(
    ctx,
    `THIS AGREEMENT is made on ${agreement.agreementDate} between:`,
    { size: 9.5, bold: true }
  );
  drawLines(
    ctx,
    `LANDLORD / LESSOR: ${agreement.landlordName}   |   ID/Reg No: ${agreement.landlordIdNo || "N/A"}   |   Phone: ${agreement.landlordPhone || "N/A"}`
  );
  drawLines(
    ctx,
    `TENANT / LESSEE: ${agreement.tenantName}   |   National ID: ${agreement.tenantNationalId || "N/A"}   |   Phone: ${agreement.tenantPhone}`
  );

  drawSectionHeader(ctx, "1. THE PROPERTY");
  drawLines(
    ctx,
    `House / Unit No: ${agreement.unitNumber}   |   Unit Type: ${agreement.unitType}   |   Building / Estate: ${agreement.plotName}   |   Location: ${agreement.location}`
  );

  drawSectionHeader(ctx, "2. DURATION OF LEASE");
  drawLines(
    ctx,
    `This tenancy commences on ${agreement.startDate} and continues on a month-to-month basis. Either party may terminate by giving one (1) calendar month's written notice (latest by the 5th day of the month before 2:00 PM) or paying one month's rent in lieu of notice.`
  );

  drawSectionHeader(ctx, "3. RENT & PAYMENT TERMS");
  drawLines(
    ctx,
    `Monthly Rent: ${formatKsh(agreement.monthlyRent)}, payable in advance on or before the 5th day of every calendar month via ${agreement.paybillDetails}. Rent unpaid after the 10th day of the month may attract a late payment penalty fee.`
  );

  drawSectionHeader(ctx, "4. SECURITY DEPOSIT");
  drawLines(
    ctx,
    `Refundable Security Deposit of ${formatKsh(agreement.depositAmount)} payable upon signing, refundable within 30 days after vacating the property, subject to deductions for damages or outstanding financial obligations.`
  );

  drawSectionHeader(ctx, "5. UTILITIES (WATER & ELECTRICITY)");
  drawLines(
    ctx,
    `Water Billing Type: ${agreement.waterType}   |   Electricity Billing Type: ${agreement.powerType}. Tenant shall settle all utility consumption charges promptly and maintain meters without tampering.`
  );

  drawSectionHeader(ctx, "6. TENANT OBLIGATIONS");
  const tenantObligations = [
    "1. Pay monthly rent and applicable utility charges promptly on or before the 5th day of each month.",
    "2. Keep the interior of the unit, fixtures, sinks, and sanitary fittings clean and in good repair.",
    "3. Not sublet, assign, or part with possession of the premises without prior written consent of the Landlord/Agency.",
    "4. Not make structural alterations, drill walls, or install permanent fixtures without written approval.",
    "5. Use the unit strictly for residential purposes (or approved commercial retail for designated Shop units).",
    "6. Observe peaceful enjoyment; avoid excessive noise, nuisance, or illegal activities on the compound.",
    "7. Report water leaks, electrical faults, or structural issues immediately to the Caretaker or Agency.",
    "8. Allow Landlord/Agency/Caretaker inspection on reasonable prior notice and for move-out verification.",
    "9. Give written notice to vacate and hand over all keys latest by 2:00 PM on the agreed vacate date.",
  ];
  for (const item of tenantObligations) drawLines(ctx, item, { size: 8.8 });

  drawSectionHeader(ctx, "7. LANDLORD OBLIGATIONS");
  const landlordObligations = [
    "1. Maintain the main building structure, roof, external walls, and common plumbing/drainage lines.",
    "2. Ensure quiet enjoyment of the premises by the Tenant during lawful tenancy.",
    "3. Process refundable security deposit within 30 days after final vacating inspection and clearance.",
  ];
  for (const item of landlordObligations) drawLines(ctx, item, { size: 8.8 });

  drawSectionHeader(ctx, "8. BREACH, DEFAULT & LOCKOUT PENALTY");
  drawLines(
    ctx,
    "In the event rent remains unpaid past the 10th day or upon breach of tenancy terms, a KSh 1,000 unlock/administrative penalty applies. Failure to cure default within 14 days entitles the Landlord/Agency to terminate the lease, recover arrears, and require immediate surrender of the premises.",
    { size: 8.8 }
  );

  // Keep four signature blocks together cleanly
  ensureSpace(ctx, 210);
  drawSectionHeader(ctx, "EXECUTION & ONE-TAP APPROVAL BLOCKS");

  const sigLines = [
    `BLOCK 1 — TENANT SIGNATURE BLOCK: ${agreement.tenantName} (ID: ${agreement.tenantNationalId || "Pending"} | Tel: ${agreement.tenantPhone}) — ${agreement.tenantAgreed ? `SIGNED & AGREED (${agreement.tenantSignedAt ? new Date(agreement.tenantSignedAt).toLocaleString() : "Recorded"})` : "Pending Tenant Execution"}`,
    `BLOCK 2 — CARETAKER WITNESS BLOCK: ${agreement.caretakerName || "Caretaker"} — ${!agreement.caretakerPresent ? "Caretaker Not Present at Signing" : agreement.caretakerApproved ? `APPROVED (${agreement.caretakerApprovedAt ? new Date(agreement.caretakerApprovedAt).toLocaleString() : "Witnessed"})` : "Pending Witness Confirmation"}`,
    `BLOCK 3 — LANDLORD SIGNATURE BLOCK: ${agreement.landlordName} (ID: ${agreement.landlordIdNo || "N/A"}) — ${agreement.landlordApproved ? `APPROVED (${agreement.landlordApprovedAt ? new Date(agreement.landlordApprovedAt).toLocaleString() : "Approved"})` : "Awaiting Landlord Tick Approval"}`,
    `BLOCK 4 — AGENCY / AGENT & OFFICIAL STAMP BLOCK: ${agency.name} — Agent: ${agreement.agentName} — ${agreement.agentApproved ? `APPROVED & STAMPED (${agreement.agentApprovedAt ? new Date(agreement.agentApprovedAt).toLocaleString() : "Stamped"})` : "Pending Agency Stamp"}`,
  ];

  for (const line of sigLines) {
    ensureSpace(ctx, 26);
    drawLines(ctx, line, { size: 8.6, bold: line.includes("APPROVED") });
  }

  const sigImg = await tryEmbedImage(doc, agreement.tenantSignatureData);
  if (sigImg) {
    ensureSpace(ctx, 56);
    ctx.page.drawText("Tenant Drawn Signature:", {
      x: MARGIN,
      y: ctx.y,
      size: 8,
      font: bold,
      color: SLATE_600,
    });
    ctx.page.drawImage(sigImg, {
      x: MARGIN + 120,
      y: ctx.y - 34,
      width: 110,
      height: 40,
    });
    ctx.y -= 44;
  }

  drawOfficialStampBox(
    ctx,
    agency,
    agreement.refCode,
    agreement.agentApprovedAt
      ? new Date(agreement.agentApprovedAt).toLocaleDateString()
      : agreement.agreementDate,
    agreement.agentApproved
  );

  // Tamper-proof Condition Photos
  if (photos.length > 0) {
    drawSectionHeader(ctx, `MOVE-IN / MOVE-OUT CONDITION PHOTOS (${photos.length})`);
    for (const p of photos) {
      ensureSpace(ctx, 130);
      const img = await tryEmbedImage(doc, p.imageData);
      if (img) {
        ctx.page.drawImage(img, {
          x: MARGIN,
          y: ctx.y - 84,
          width: 120,
          height: 82,
        });
      }
      const metaX = img ? MARGIN + 132 : MARGIN;
      const metaW = CONTENT_WIDTH - (img ? 132 : 0);
      const info = [
        `${p.stage === "move_out" ? "MOVE-OUT" : "MOVE-IN"} • Unit ${p.unitLabel} • Uploaded by ${p.uploaderRole}`,
        `Timestamp: ${new Date(p.uploadedAt).toLocaleString()}`,
        `SHA-256: ${p.sha256Hash.slice(0, 32)}...`,
        p.lockedByTenant
          ? `LOCKED: Approved by Tenant (${p.tenantApprovedBy || agreement.tenantName}) on ${p.tenantApprovedAt ? new Date(p.tenantApprovedAt).toLocaleString() : ""}`
          : "Pending Tenant Condition Lock",
        p.caption ? `Note: ${p.caption}` : "",
      ].filter(Boolean);

      let localY = ctx.y - 10;
      for (const line of info) {
        const wrapped = wrapLines(line, regular, 8, metaW);
        for (const w of wrapped) {
          ctx.page.drawText(w, {
            x: metaX,
            y: localY,
            size: 8,
            font: line.startsWith("LOCKED") ? bold : regular,
            color: line.startsWith("LOCKED") ? EMERALD : SLATE_900,
          });
          localY -= 12;
        }
      }
      ctx.y -= img ? 96 : 64;
    }
  }

  addPageFooters(doc, regular, agency.name, agreement.refCode);
  return await doc.save();
}

export async function generateReceiptPdfBytes(
  agency: AgencyRecord,
  payment: PaymentRecord
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([A4_WIDTH, A4_HEIGHT]);

  const ctx: PdfCursor = {
    doc,
    page,
    y: A4_HEIGHT - MARGIN,
    regular,
    bold,
    agencyName: agency.name,
  };

  drawLines(ctx, agency.name.toUpperCase(), { size: 16, bold: true, color: EMERALD });
  drawLines(ctx, `${agency.tagline} • ${agency.location} • Tel: ${agency.phone}`, {
    size: 9,
    color: SLATE_600,
  });
  ctx.y -= 8;
  drawLines(ctx, "OFFICIAL RENT PAYMENT RECEIPT", { size: 13, bold: true });
  drawLines(ctx, `Receipt No: ${payment.receiptCode}   |   Status: ${payment.status.toUpperCase()}`, {
    size: 10,
    bold: true,
    color: payment.status === "Approved" ? EMERALD : AMBER_700,
  });
  ctx.y -= 8;

  drawSectionHeader(ctx, "PAYMENT DETAILS");
  drawLines(ctx, `Tenant Name: ${payment.tenantName}`, { size: 10, bold: true });
  drawLines(ctx, `Property / Plot: ${payment.plotName} — House / Unit ${payment.houseNo}`);
  drawLines(ctx, `Tenant Phone: ${payment.phone || "N/A"}`);
  drawLines(ctx, `Billing Month: ${payment.forMonth}`);
  drawLines(ctx, `Amount Paid: ${formatKsh(payment.amount)}`, { size: 11, bold: true, color: EMERALD });
  drawLines(ctx, `Payment Channel: ${payment.channel}`);
  drawLines(ctx, `M-Pesa / Transaction Code: ${payment.txnCode}`, { bold: true });
  drawLines(ctx, `Date Paid: ${payment.paidAt}`);
  if (payment.landlordSmsVerified) {
    drawLines(ctx, "Verification: Verified by Landlord SMS Auto-Match", { bold: true, color: EMERALD });
  }
  if (payment.notes) {
    drawLines(ctx, `Notes: ${payment.notes}`);
  }

  ctx.y -= 14;
  drawOfficialStampBox(
    ctx,
    agency,
    payment.receiptCode,
    payment.approvedAt
      ? new Date(payment.approvedAt).toLocaleString()
      : payment.paidAt,
    payment.status === "Approved"
  );

  addPageFooters(doc, regular, agency.name, payment.receiptCode);
  return await doc.save();
}

export async function generateLandlordStatementPdfBytes(opts: {
  agency: AgencyRecord;
  plotName: string;
  forMonth: string;
  payments: PaymentRecord[];
  commissionPct: number;
  payoutDetails: string;
}): Promise<Uint8Array> {
  const { agency, plotName, forMonth, payments, commissionPct, payoutDetails } = opts;
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([A4_WIDTH, A4_HEIGHT]);

  const ctx: PdfCursor = {
    doc,
    page,
    y: A4_HEIGHT - MARGIN,
    regular,
    bold,
    agencyName: agency.name,
  };

  const approvedPayments = payments.filter((p) => p.status === "Approved");
  const totalCollected = approvedPayments.reduce((s, p) => s + p.amount, 0);
  const pendingTotal = payments
    .filter((p) => p.status === "Pending")
    .reduce((s, p) => s + p.amount, 0);
  const agentFee = Math.round((totalCollected * commissionPct) / 100);
  const netToLandlord = totalCollected - agentFee;

  drawLines(ctx, agency.name.toUpperCase(), { size: 15, bold: true, color: EMERALD });
  drawLines(ctx, `${agency.tagline} • ${agency.location} • ${agency.phone}`, {
    size: 8.5,
    color: SLATE_600,
  });
  ctx.y -= 4;
  drawLines(ctx, "LANDLORD COLLECTION & REMITTANCE STATEMENT", { size: 12.5, bold: true });
  drawLines(ctx, `Plot: ${plotName}   |   Billing Month: ${forMonth}`, {
    size: 9.5,
    bold: true,
    color: EMERALD,
  });

  drawSectionHeader(ctx, "FINANCIAL SUMMARY (APPROVED COLLECTIONS)");
  drawLines(ctx, `Total Approved Collected: ${formatKsh(totalCollected)}`, { bold: true });
  drawLines(ctx, `Pending Admin Approval (Excluded from Remittance): ${formatKsh(pendingTotal)}`);
  drawLines(ctx, `Agency Commission (${commissionPct}%): ${formatKsh(agentFee)}`);
  drawLines(ctx, `Net Remittance Due to Landlord: ${formatKsh(netToLandlord)}`, {
    size: 11,
    bold: true,
    color: EMERALD,
  });
  drawLines(ctx, `Payout Account: ${payoutDetails}`);

  drawSectionHeader(ctx, `TENANT PAYMENT BREAKDOWN (${payments.length} ENTRIES)`);
  for (const p of payments) {
    ensureSpace(ctx, 18);
    drawLines(
      ctx,
      `${p.houseNo} | ${p.tenantName} | ${formatKsh(p.amount)} | Code: ${p.txnCode} | ${p.status} (${p.receiptCode})`,
      { size: 8.5 }
    );
  }

  ctx.y -= 10;
  drawOfficialStampBox(
    ctx,
    agency,
    `STMT-${forMonth}`,
    new Date().toLocaleDateString(),
    approvedPayments.length > 0
  );

  addPageFooters(doc, regular, agency.name, `STMT-${forMonth}`);
  return await doc.save();
}

export async function generateVacatePdfBytes(
  agency: AgencyRecord,
  tenant: TenantRecord
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([A4_WIDTH, A4_HEIGHT]);

  const ctx: PdfCursor = {
    doc,
    page,
    y: A4_HEIGHT - MARGIN,
    regular,
    bold,
    agencyName: agency.name,
  };

  drawLines(ctx, agency.name.toUpperCase(), { size: 15, bold: true, color: EMERALD });
  drawLines(ctx, "OFFICIAL VACATE NOTICE & CLEARANCE RECORD", { size: 12.5, bold: true });
  ctx.y -= 6;

  drawSectionHeader(ctx, "VACATE DETAILS");
  drawLines(ctx, `Tenant Name: ${tenant.fullName} (ID: ${tenant.nationalId || "N/A"})`, {
    bold: true,
  });
  drawLines(ctx, `Plot & Unit: ${tenant.plotName} — House ${tenant.unitNumber} (${tenant.unitType})`);
  drawLines(ctx, `Phone: ${tenant.phone}`);
  drawLines(ctx, `Expected Vacate Date: ${tenant.vacateDate || "Pending"} • Latest by ${tenant.vacateCutoff}`);
  drawLines(ctx, `Notice Received Via: ${tenant.vacateChannel || "Direct"} • Logged By: ${tenant.vacateLoggedBy || "Admin"}`);
  drawLines(ctx, `Vacate Status: ${tenant.vacateStatus}`);
  drawLines(
    ctx,
    `Landlord Notice Acknowledgment: ${tenant.landlordNoticeReceived ? `YES — ${tenant.landlordNoticeReceivedBy} (${tenant.landlordNoticeReceivedAt ? new Date(tenant.landlordNoticeReceivedAt).toLocaleString() : ""})` : "Pending"}`
  );
  drawLines(
    ctx,
    `Refundable Security Deposit (${formatKsh(tenant.depositAmount)}): Processed within 30 days after vacating subject to move-out inspection and clearance of damages or pending utility/rent balances.`
  );
  if (tenant.vacateNotes) drawLines(ctx, `Notes: ${tenant.vacateNotes}`);

  ctx.y -= 14;
  drawOfficialStampBox(
    ctx,
    agency,
    `VAC-${tenant.unitNumber}`,
    new Date().toLocaleDateString(),
    tenant.vacateStatus !== "none"
  );

  addPageFooters(doc, regular, agency.name, `VAC-${tenant.unitNumber}`);
  return await doc.save();
}
