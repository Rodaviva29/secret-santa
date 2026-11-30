import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, requireAdmin } from "@/lib/api";
import { getMessageSettings, setMessageSettings } from "@/lib/settings";

export async function GET() {
  const forbidden = await requireAdmin();
  if (forbidden) return forbidden;
  return NextResponse.json(await getMessageSettings());
}

const bodySchema = z.object({
  whatsappMode: z.enum(["text", "template"]).optional(),
  whatsappBody: z.string().min(1).optional(),
  whatsappTemplateParam: z.string().min(1).optional(),
  emailSubject: z.string().min(1).optional(),
  emailBody: z.string().min(1).optional(),
  pushTitle: z.string().min(1).optional(),
  pushBody: z.string().min(1).optional(),
});

export async function PUT(req: NextRequest) {
  const forbidden = await requireAdmin();
  if (forbidden) return forbidden;

  const parsed = bodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return badRequest("Invalid message templates — fields cannot be empty.");
  }

  await setMessageSettings(parsed.data);
  return NextResponse.json(await getMessageSettings());
}
