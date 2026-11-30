import "server-only";
import { randomBytes } from "crypto";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { Draw, Participant } from "@/lib/db/schema";
import { DrawError, runDraw } from "@/lib/draw";
import { isWhatsAppConfigured, sendBatch, type SendInput } from "@/lib/whatsapp";
import { isEmailConfigured, sendEmailBatch } from "@/lib/email";
import { isPushConfigured, pushToUsers } from "@/lib/push";
import { renderMessageTemplate } from "@/lib/messages";
import { getMessageSettings } from "@/lib/settings";

export interface DeliverySummary {
  whatsapp: { sent: number; failed: number; errors: string[] } | null;
  email: { sent: number; failed: number } | null;
  push: { sent: number; failed: number } | null;
}

export interface ExecuteResult {
  draw: Draw;
  assignments: number;
  delivery: DeliverySummary;
  /** reveal links keyed by giver name (handy for reveal-mode admins) */
  revealLinks: { giver: string; url: string }[];
}

export function appBaseUrl() {
  return (
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.BETTER_AUTH_URL ??
    "http://localhost:3000"
  );
}

/**
 * Execute an existing draft draw: compute the assignment, persist the
 * pairings, deliver via the draw's delivery mode (+ optional email/push),
 * and mark the draw executed. Shared by the admin route (immediate) and
 * the scheduler (due draws). Throws {@link DrawError} on infeasible draws.
 */
export async function executeDraw(draw: Draw): Promise<ExecuteResult> {
  const participants =
    draw.groupId != null
      ? await db
          .select()
          .from(schema.participant)
          .where(eq(schema.participant.groupId, draw.groupId))
      : await db.select().from(schema.participant);
  if (participants.length < 2) {
    throw new DrawError(
      draw.groupId != null
        ? "Need at least 2 participants in this group to run a draw."
        : "Need at least 2 participants to run a draw.",
    );
  }

  const participantIdSet = new Set(participants.map((p) => p.id));
  const exclusions = (await db.select().from(schema.exclusion)).filter(
    (e) => participantIdSet.has(e.aId) && participantIdSet.has(e.bId),
  );
  const magnets = (await db.select().from(schema.magnet)).filter((m) =>
    participantIdSet.has(m.giverId),
  );

  // History soft-constraint: avoid pairings from the most recent
  // `historyDepth` completed draws in the SAME group. 0 = disabled.
  let history: Array<[number, number]> = [];
  if (draw.historyDepth > 0) {
    const recentDraws = await db
      .select({
        id: schema.draw.id,
        groupId: schema.draw.groupId,
        status: schema.draw.status,
      })
      .from(schema.draw)
      .orderBy(desc(schema.draw.createdAt));
    const recentIds = new Set(
      recentDraws
        .filter(
          (d) =>
            d.id !== draw.id &&
            d.status === "completed" &&
            (d.groupId ?? null) === (draw.groupId ?? null),
        )
        .slice(0, draw.historyDepth)
        .map((d) => d.id),
    );
    if (recentIds.size > 0) {
      const assignments = await db.select().from(schema.assignment);
      history = assignments
        .filter((h) => recentIds.has(h.drawId))
        .map((h) => [h.giverId, h.receiverId] as [number, number]);
    }
  }

  const result = runDraw(
    participants.map((p) => p.id),
    exclusions.map((e) => [e.aId, e.bId] as [number, number]),
    history,
    {
      allowSelfDraw: draw.allowSelfDraw,
      fullCircle: draw.fullCircle,
      magnets: magnets.map((m) => [m.giverId, m.targetId] as [number, number]),
    },
  );

  const byId = new Map(participants.map((p) => [p.id, p]));
  const rows = [...result.pairs.entries()].map(([giverId, receiverId]) => ({
    drawId: draw.id,
    giverId,
    receiverId,
    revealToken: randomBytes(24).toString("hex"),
  }));
  await db.insert(schema.assignment).values(rows);

  const base = appBaseUrl();
  const messages = await getMessageSettings();
  const delivery: DeliverySummary = { whatsapp: null, email: null, push: null };

  const varsFor = (r: (typeof rows)[number]) => {
    const giver = byId.get(r.giverId)!;
    const receiver = byId.get(r.receiverId)!;
    return {
      giver: giver.name,
      receiver: receiver.name,
      draw: draw.name,
      budget: draw.budget,
      revealUrl: `${base}/reveal/${r.revealToken}`,
    };
  };

  // ---- WhatsApp (channel-gated) ----
  if (draw.deliverWhatsapp) {
    if (!isWhatsAppConfigured()) {
      console.warn(
        `[draw #${draw.id}] WhatsApp delivery requested but not configured (missing WA_API_TOKEN or WA_PHONE_NUMBER_ID).`,
      );
    } else {
      const inputs: SendInput[] = [];
      const skipped: string[] = [];
      for (const r of rows) {
        const giver = byId.get(r.giverId)!;
        if (!giver.phone) {
          skipped.push(`${giver.name} has no phone number`);
          continue;
        }
        const vars = varsFor(r);
        if (messages.whatsappMode === "template") {
          inputs.push({
            to: giver.phone,
            mode: "template",
            giverName: giver.name,
            secondParam: renderMessageTemplate(
              messages.whatsappTemplateParam,
              vars,
            ),
          });
        } else {
          inputs.push({
            to: giver.phone,
            mode: "text",
            text: renderMessageTemplate(messages.whatsappBody, vars),
          });
        }
      }
      const results = await sendBatch(inputs);
      delivery.whatsapp = {
        sent: results.filter((x) => x.ok).length,
        failed: results.filter((x) => !x.ok).length + skipped.length,
        errors: [
          ...skipped,
          ...results.filter((x) => !x.ok).map((x) => `${x.to}: ${x.error}`),
        ],
      };
      console.log(
        `[draw #${draw.id}] WhatsApp (${messages.whatsappMode}): ${delivery.whatsapp.sent} sent, ${delivery.whatsapp.failed} failed`,
      );
    }
  }

  // ---- Email (channel-gated) ----
  if (draw.deliverEmail && isEmailConfigured()) {
    const users = await db.select().from(schema.user);
    const emailByParticipant = new Map<number, string>();
    for (const p of participants) {
      if (!p.userId) continue;
      const u = users.find((x) => x.id === p.userId);
      if (u?.email) emailByParticipant.set(p.id, u.email);
    }
    const emails = rows
      .map((r) => {
        const to = emailByParticipant.get(r.giverId);
        if (!to) return null;
        const vars = varsFor(r);
        return {
          to,
          subject: renderMessageTemplate(messages.emailSubject, vars),
          text: renderMessageTemplate(messages.emailBody, vars),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    if (emails.length) {
      const res = await sendEmailBatch(emails);
      delivery.email = {
        sent: res.filter((x) => x.ok).length,
        failed: res.filter((x) => !x.ok).length,
      };
    }
  }

  // ---- Web Push (channel-gated) ----
  if (draw.deliverPush && isPushConfigured()) {
    let sent = 0;
    let failed = 0;
    for (const r of rows) {
      const giver = byId.get(r.giverId)!;
      if (!giver.userId) continue;
      const vars = varsFor(r);
      const res = await pushToUsers([giver.userId], {
        title: renderMessageTemplate(messages.pushTitle, vars),
        body: renderMessageTemplate(messages.pushBody, vars),
        url: "/dashboard",
      });
      sent += res.sent;
      failed += res.failed;
    }
    delivery.push = { sent, failed };
  }

  // Mark executed + completed.
  const [updated] = await db
    .update(schema.draw)
    .set({ status: "completed", executedAt: new Date() })
    .where(eq(schema.draw.id, draw.id))
    .returning();

  return {
    draw: updated,
    assignments: rows.length,
    delivery,
    revealLinks: rows.map((r) => ({
      giver: byId.get(r.giverId)!.name,
      url: `${base}/reveal/${r.revealToken}`,
    })),
  };
}
