import { NextRequest, NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { z } from "zod";
import { db, first, schema } from "@/lib/db";
import { badRequest, requireAdmin } from "@/lib/api";

export async function GET() {
  const forbidden = await requireAdmin();
  if (forbidden) return forbidden;

  const rows = await db
    .select()
    .from(schema.participantGroup)
    .orderBy(asc(schema.participantGroup.createdAt));
  return NextResponse.json(rows);
}

const createSchema = z.object({
  name: z.string().trim().min(1),
});

export async function POST(req: NextRequest) {
  const forbidden = await requireAdmin();
  if (forbidden) return forbidden;

  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) return badRequest("Invalid group name.");

  const row = await first(
    db
      .insert(schema.participantGroup)
      .values({ name: parsed.data.name })
      .returning(),
  );

  return NextResponse.json(row, { status: 201 });
}
