"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  MESSAGE_DEFAULTS,
  TEMPLATE_PLACEHOLDERS,
  renderMessageTemplate,
  type MessageSettings,
} from "@/lib/messages";

const SAMPLE_VARS = {
  giver: "Alice",
  receiver: "Bob",
  draw: "Xmas 2026",
  budget: 20,
  revealUrl: "https://example.com/reveal/abc123",
};

const textareaClass =
  "flex min-h-[76px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base md:text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export function MessageSettingsForm({ initial }: { initial: MessageSettings }) {
  const router = useRouter();
  const [form, setForm] = useState<MessageSettings>(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof MessageSettings>(
    key: K,
    value: MessageSettings[K],
  ) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  function resetDefaults() {
    setForm({ ...MESSAGE_DEFAULTS });
    setSaved(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setSaved(false);
    setError(null);
    const res = await fetch("/api/settings/messages", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setBusy(false);
    if (res.ok) {
      setSaved(true);
      router.refresh();
    } else {
      const json = await res.json().catch(() => ({}));
      setError(json.error ?? "Could not save message templates.");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Delivery messages</CardTitle>
        <CardDescription>
          Customize the text sent via WhatsApp, Email, and Web Push when a draw
          runs.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-5">
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Variables: </span>
            <span className="inline-flex flex-wrap gap-1.5 align-middle">
              {TEMPLATE_PLACEHOLDERS.map((p) => (
                <code
                  key={p}
                  className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground border"
                >
                  {p}
                </code>
              ))}
            </span>
          </div>

          {/* WhatsApp */}
          <div className="space-y-3 rounded-md border p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">WhatsApp</span>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>Use Meta template</span>
                <Switch
                  checked={form.whatsappMode === "template"}
                  onCheckedChange={(checked) =>
                    set("whatsappMode", checked ? "template" : "text")
                  }
                />
              </label>
            </div>
            {form.whatsappMode === "text" ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="msg-wa-body">Message</Label>
                <textarea
                  id="msg-wa-body"
                  className={textareaClass}
                  value={form.whatsappBody}
                  onChange={(e) => set("whatsappBody", e.target.value)}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Preview:{" "}
                  <span className="text-foreground">
                    {renderMessageTemplate(form.whatsappBody, SAMPLE_VARS)}
                  </span>
                </p>
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  Note: Meta Cloud API only delivers free-form text if the
                  recipient messaged your WhatsApp number in the last 24h. Turn
                  on &quot;Use Meta template&quot; to initiate messages anytime.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="msg-wa-param">
                  Template 2nd parameter ({"{{2}}"})
                </Label>
                <Input
                  id="msg-wa-param"
                  value={form.whatsappTemplateParam}
                  onChange={(e) => set("whatsappTemplateParam", e.target.value)}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Uses <code>WA_TEMPLATE_NAME</code> with {"{{1}}"} = giver and{" "}
                  {"{{2}}"} ={" "}
                  <span className="text-foreground">
                    {renderMessageTemplate(
                      form.whatsappTemplateParam,
                      SAMPLE_VARS,
                    )}
                  </span>
                </p>
              </div>
            )}
          </div>

          {/* Email */}
          <div className="space-y-3 rounded-md border p-3">
            <span className="block text-sm font-medium">Email</span>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="msg-email-subject">Subject</Label>
              <Input
                id="msg-email-subject"
                value={form.emailSubject}
                onChange={(e) => set("emailSubject", e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="msg-email-body">Body</Label>
              <textarea
                id="msg-email-body"
                className={textareaClass}
                value={form.emailBody}
                onChange={(e) => set("emailBody", e.target.value)}
                required
              />
              <p className="text-xs text-muted-foreground">
                Preview:{" "}
                <span className="font-medium text-foreground">
                  {renderMessageTemplate(form.emailSubject, SAMPLE_VARS)}
                </span>{" "}
                —{" "}
                <span className="text-foreground">
                  {renderMessageTemplate(form.emailBody, SAMPLE_VARS)}
                </span>
              </p>
            </div>
          </div>

          {/* Web Push */}
          <div className="space-y-3 rounded-md border p-3">
            <span className="block text-sm font-medium">Push notification</span>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="msg-push-title">Title</Label>
              <Input
                id="msg-push-title"
                value={form.pushTitle}
                onChange={(e) => set("pushTitle", e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="msg-push-body">Body</Label>
              <textarea
                id="msg-push-body"
                className={textareaClass}
                value={form.pushBody}
                onChange={(e) => set("pushBody", e.target.value)}
                required
              />
              <p className="text-xs text-muted-foreground">
                Preview:{" "}
                <span className="font-medium text-foreground">
                  {renderMessageTemplate(form.pushTitle, SAMPLE_VARS)}
                </span>{" "}
                —{" "}
                <span className="text-foreground">
                  {renderMessageTemplate(form.pushBody, SAMPLE_VARS)}
                </span>
              </p>
            </div>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={busy}>
              {saved ? "Saved ✓" : busy ? "Saving…" : "Save messages"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={resetDefaults}
              disabled={busy}
            >
              Reset defaults
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
