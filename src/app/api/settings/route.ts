import { db } from "@/db";
import { settings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

export async function GET() {
  const rows = await db.select().from(settings).where(eq(settings.id, 1));
  if (!rows.length) {
    const [row] = await db.insert(settings).values({ id: 1 }).returning();
    return NextResponse.json(row);
  }
  return NextResponse.json(rows[0]);
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  const existing = await db.select().from(settings).where(eq(settings.id, 1));
  if (!existing.length) {
    const [row] = await db.insert(settings).values({
      id: 1,
      agencyName: body.agencyName || "Ambua Nest Realty Property Management",
      managerName: body.managerName || "Beavon Atambo",
      phone: body.phone || "0722712935",
      location: body.location || "Eldoret House Finder",
    }).returning();
    return NextResponse.json(row);
  }
  const [row] = await db.update(settings).set({
    agencyName: body.agencyName,
    managerName: body.managerName,
    phone: body.phone,
    location: body.location,
    messageTemplate: body.messageTemplate ?? existing[0].messageTemplate ?? "",
    reminderTemplate: body.reminderTemplate ?? (existing[0] as any).reminderTemplate ?? "",
    paybillBank: body.paybillBank ?? (existing[0] as any).paybillBank ?? "HFCB",
    paybillNumber: body.paybillNumber ?? (existing[0] as any).paybillNumber ?? "100400",
    paybillAccount: body.paybillAccount ?? (existing[0] as any).paybillAccount ?? "Benom",
    paybillName: body.paybillName ?? (existing[0] as any).paybillName ?? "Benom Enterprises",
    landlordBank: body.landlordBank ?? (existing[0] as any).landlordBank ?? "Equity Bank",
    landlordPaybill: body.landlordPaybill ?? (existing[0] as any).landlordPaybill ?? "247247",
    landlordAccount: body.landlordAccount ?? (existing[0] as any).landlordAccount ?? "407352",
    landlordName: body.landlordName ?? (existing[0] as any).landlordName ?? "Beavon Atambo",
    managementFeePercent: Number(body.managementFeePercent ?? (existing[0] as any).managementFeePercent ?? 10) || 0,
    caretakerPin: body.caretakerPin ?? (existing[0] as any).caretakerPin ?? "1234",
    adminPin: body.adminPin ?? (existing[0] as any).adminPin ?? "1234",
    landlordPin: body.landlordPin ?? (existing[0] as any).landlordPin ?? "1234",
    logoData: body.logoData ?? (existing[0] as any).logoData ?? "",
    stampData: body.stampData ?? (existing[0] as any).stampData ?? "",
    updatedAt: new Date(),
  }).where(eq(settings.id, 1)).returning();
  return NextResponse.json(row);
}
