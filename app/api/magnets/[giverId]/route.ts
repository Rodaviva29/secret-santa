import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { badRequest, requireAdmin } from "@/lib/api";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ giverId: string }> },
) {
  const forbidden = await requireAdmin();
  if (forbidden) return forbidden;

  const giverId = Number((await params).giverId);
  if (Number.isNaN(giverId)) return badRequest("Invalid giverId.");

  const targetParam = req.nextUrl.searchParams.get("targetId");
  if (targetParam !== null) {
    const targetId = Number(targetParam);
    if (Number.isNaN(targetId)) return badRequest("Invalid targetId.");
    await db
      .delete(schema.magnet)
      .where(
        and(
          eq(schema.magnet.giverId, giverId),
          eq(schema.magnet.targetId, targetId),
        ),
      );
  } else {
    await db
      .delete(schema.magnet)
      .where(eq(schema.magnet.giverId, giverId));
  }

  return NextResponse.json({ ok: true });
}
