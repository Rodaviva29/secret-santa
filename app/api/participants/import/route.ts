import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { badRequest, requireAdmin } from "@/lib/api";
import { digitsOnly } from "@/lib/phone";

const importSchema = z.object({
  groupId: z.number().int().positive().nullable().optional(),
  participants: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        phone: z.string().trim().nullable().optional(),
      }),
    )
    .min(1)
    .max(500),
});

export async function POST(req: NextRequest) {
  const forbidden = await requireAdmin();
  if (forbidden) return forbidden;

  const parsed = importSchema.safeParse(await req.json());
  if (!parsed.success) {
    return badRequest("Invalid import payload.");
  }

  const existing = await db.select().from(schema.participant);
  const existingPhones = new Set(
    existing
      .map((p) => (p.phone ? digitsOnly(p.phone) : ""))
      .filter(Boolean),
  );
  const existingNames = new Set(existing.map((p) => p.name.trim().toLowerCase()));

  const targetGroupId = parsed.data.groupId ?? null;
  const toInsert: Array<{
    name: string;
    phone: string | null;
    groupId: number | null;
  }> = [];
  let skipped = 0;

  for (const item of parsed.data.participants) {
    const name = item.name.trim();
    const phone = item.phone ? digitsOnly(item.phone) || null : null;
    const nameKey = name.toLowerCase();

    const dupPhone = phone != null && existingPhones.has(phone);
    const dupName = existingNames.has(nameKey);
    if (dupPhone || dupName) {
      skipped++;
      continue;
    }

    toInsert.push({ name, phone, groupId: targetGroupId });
    existingNames.add(nameKey);
    if (phone) existingPhones.add(phone);
  }

  if (toInsert.length > 0) {
    await db.insert(schema.participant).values(toInsert);
  }

  return NextResponse.json(
    { imported: toInsert.length, skipped },
    { status: 201 },
  );
}
