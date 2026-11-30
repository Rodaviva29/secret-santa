import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { badRequest, requireAdmin } from "@/lib/api";

export async function GET() {
  const forbidden = await requireAdmin();
  if (forbidden) return forbidden;

  const rows = await db.select().from(schema.magnet);
  return NextResponse.json(rows);
}

const createSchema = z.object({
  giverId: z.number().int().positive(),
  targetIds: z.array(z.number().int().positive()).min(1),
});

export async function POST(req: NextRequest) {
  const forbidden = await requireAdmin();
  if (forbidden) return forbidden;

  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) return badRequest("Invalid magnet data.");

  const uniqueTargets = [...new Set(parsed.data.targetIds)];

  await db
    .insert(schema.magnet)
    .values(
      uniqueTargets.map((targetId) => ({
        giverId: parsed.data.giverId,
        targetId,
      })),
    )
    .onConflictDoNothing();

  const rows = await db
    .select()
    .from(schema.magnet)
    .where(eq(schema.magnet.giverId, parsed.data.giverId));

  return NextResponse.json(rows, { status: 201 });
}
