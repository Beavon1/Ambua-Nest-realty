import { db } from "@/db";
import { plots } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, denyRoles } from "@/lib/api-utils";
import { agencyIdOf } from "@/lib/tenant";
import { and } from "drizzle-orm";

export const dynamic = "force-dynamic";

export const GET = withApi(async (req: NextRequest) => {
  const agencyId = await agencyIdOf(req);
  const rows = await db.select().from(plots).where(eq(plots.agencyId, agencyId)).orderBy(plots.name);
  return jsonOk(rows);
});

export const POST = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "adding plots");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  const name = (body.name || "").trim();
  if (!name) return jsonError("Plot name required", 400);
  const existing = await db.select().from(plots).where(and(eq(plots.name, name), eq(plots.agencyId, agencyId)));
  if (existing.length) return jsonOk(existing[0]);
  const [row] = await db.insert(plots).values({
    agencyId,
    name,
    location: body.location || "Eldoret",
    landlordBank: body.landlordBank || "Equity Bank",
    landlordPaybill: body.landlordPaybill || "247247",
    landlordAccount: body.landlordAccount || "407352",
    landlordName: body.landlordName || "Benedict Nyatangi",
    managementFeePercent: Number(body.managementFeePercent) || 10,
    caretakerPin: body.caretakerPin || "1234",
    landlordIdNo: body.landlordIdNo || "",
    landlordPhone: body.landlordPhone || "",
    caretakerRoom: body.caretakerRoom === true || body.caretakerRoom === "true",
    caretakerName: body.caretakerName || "",
    caretakerPhone: body.caretakerPhone || "",
    caretakerRoomNotes: body.caretakerRoomNotes || "",
  }).returning();
  return jsonOk(row, 201);
});

export const DELETE = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "deleting plots");
  const agencyId = await agencyIdOf(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const name = searchParams.get("name");
  if (id) await db.delete(plots).where(and(eq(plots.id, id), eq(plots.agencyId, agencyId)));
  else if (name) await db.delete(plots).where(and(eq(plots.name, name), eq(plots.agencyId, agencyId)));
  else return jsonError("id or name required", 400);
  return jsonOk({ ok: true });
});

export const PUT = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "editing plots");
  const body = await readJsonBody(req);
  if (!body.id) return jsonError("id required", 400);
  if (!body.name?.trim()) return jsonError("Plot name required", 400);
  const name = body.name.trim();
  const agencyId = await agencyIdOf(req);
  const dup = await db.select().from(plots).where(sql`${plots.name} = ${name} AND ${plots.id} != ${body.id} AND ${plots.agencyId} = ${agencyId}`);
  if (dup.length) return jsonError(`Plot "${name}" already exists`, 409);
  const old = await db.select().from(plots).where(and(eq(plots.id, body.id), eq(plots.agencyId, agencyId)));
  if (!old.length) return jsonError("Plot not found", 404);
  const oldName = old[0].name;
  const [row] = await db.update(plots).set({
    name,
    location: body.location || "Eldoret",
    landlordBank: body.landlordBank ?? old[0].landlordBank ?? "Equity Bank",
    landlordPaybill: body.landlordPaybill ?? old[0].landlordPaybill ?? "247247",
    landlordAccount: body.landlordAccount ?? old[0].landlordAccount ?? "407352",
    landlordName: body.landlordName ?? old[0].landlordName ?? "Benedict Nyatangi",
    managementFeePercent: Number(body.managementFeePercent ?? old[0].managementFeePercent ?? 10) || 0,
    caretakerPin: body.caretakerPin ?? (old[0] as any).caretakerPin ?? "1234",
    landlordIdNo: body.landlordIdNo ?? (old[0] as any).landlordIdNo ?? "",
    landlordPhone: body.landlordPhone ?? (old[0] as any).landlordPhone ?? "",
    caretakerRoom: body.caretakerRoom === undefined ? ((old[0] as any).caretakerRoom ?? false) : (body.caretakerRoom === true || body.caretakerRoom === "true"),
    caretakerName: body.caretakerName ?? (old[0] as any).caretakerName ?? "",
    caretakerPhone: body.caretakerPhone ?? (old[0] as any).caretakerPhone ?? "",
    caretakerRoomNotes: body.caretakerRoomNotes ?? (old[0] as any).caretakerRoomNotes ?? "",
  }).where(eq(plots.id, body.id)).returning();
  if (oldName && oldName !== name) {
    await db.execute(sql`UPDATE tenants SET plot_name = ${name} WHERE plot_name = ${oldName} AND agency_id = ${agencyId}`);
    await db.execute(sql`UPDATE payments SET plot_name = ${name} WHERE plot_name = ${oldName} AND agency_id = ${agencyId}`);
    await db.execute(sql`UPDATE vacant_units SET plot_name = ${name} WHERE plot_name = ${oldName} AND agency_id = ${agencyId}`);
  }
  return jsonOk(row);
});
