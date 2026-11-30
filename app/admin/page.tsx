import Link from "next/link";
import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { ShieldCheck } from "lucide-react";
import { db, schema } from "@/lib/db";
import { getCurrentUser, isAdmin } from "@/lib/session";
import { getMessageSettings, getOgSettings } from "@/lib/settings";
import { getAllPairings } from "@/lib/pairings";
import { isEmailConfigured } from "@/lib/email";
import { isPushConfigured } from "@/lib/push";
import { isWhatsAppConfigured } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { AdminPanel } from "@/components/admin-panel";

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!(await isAdmin())) redirect("/dashboard");

  const groups = await db
    .select()
    .from(schema.participantGroup)
    .orderBy(asc(schema.participantGroup.createdAt));
  const participants = await db.select().from(schema.participant);
  const exclusions = await db.select().from(schema.exclusion);
  const magnets = await db.select().from(schema.magnet);
  const users = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
    })
    .from(schema.user);
  const og = await getOgSettings();
  const messages = await getMessageSettings();
  const pairings = await getAllPairings();
  const integrations = {
    whatsapp: isWhatsAppConfigured(),
    email: isEmailConfigured(),
    push: isPushConfigured(),
  };

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-4 sm:p-8">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-6 text-primary" />
          <h1 className="text-xl font-semibold">Admin</h1>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard">Back</Link>
        </Button>
      </header>

      <AdminPanel
        groups={groups}
        participants={participants}
        exclusions={exclusions}
        magnets={magnets}
        pairings={pairings}
        users={users}
        og={og}
        messages={messages}
        integrations={integrations}
      />
    </main>
  );
}
