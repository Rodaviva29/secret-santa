import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, first, schema } from "@/lib/db";
import { badRequest, requireAdmin } from "@/lib/api";

const updateSchema = z.object({
  name: z.string().trim().min(1),
});

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const forbidden = await requireAdmin();
  if (forbidden) return forbidden;

  const id = Number((await params).id);
  if (Number.isNaN(id)) return badRequest("Invalid id.");

  const parsed = updateSchema.safeParse(await req.json());
  if (!parsed.success) return badRequest("Invalid group name.");

  const updated = await first(
    db
      .update(schema.participantGroup)
      .set({ name: parsed.data.name })
      .where(eq(schema.participantGroup.id, id))
      .returning(),
  );

  if (!updated) return badRequest("Group not found.");
  return NextResponse.json(updated);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const forbidden = await requireAdmin();
  if (forbidden) return forbidden;

  const id = Number((await params).id);
  if (Number.isNaN(id)) return badRequest("Invalid id.");

  await db
    .delete(schema.participantGroup)
    .where(eq(schema.participantGroup.id, id));
  return NextResponse.json({ ok: true });
}
