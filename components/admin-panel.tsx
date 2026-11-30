"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FolderPlus,
  Link2 as LinkIcon,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Switch } from "@/components/ui/switch";
import { DateTimePicker } from "@/components/ui/datetime-picker";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  Draw,
  Exclusion,
  Magnet,
  Participant,
  ParticipantGroup,
} from "@/lib/db/schema";
import type { OgSettings } from "@/lib/settings";
import type { MessageSettings } from "@/lib/messages";
import type { DrawPairs } from "@/lib/pairings";
import { OgSettingsForm } from "@/components/og-settings";
import { MessageSettingsForm } from "@/components/message-settings";
import { DrawHistory } from "@/components/draw-history";
import { PhoneInput } from "@/components/phone-input";
import { formatPhone } from "@/lib/phone";
import {
  parseParticipantsFile,
  participantsToCsv,
} from "@/lib/participants-io";
import { cn } from "@/lib/utils";

interface UserOption {
  id: string;
  name: string;
  email: string;
}

interface Integrations {
  whatsapp: boolean;
  email: boolean;
  push: boolean;
}

interface Props {
  groups: ParticipantGroup[];
  participants: Participant[];
  exclusions: Exclusion[];
  magnets: Magnet[];
  pairings: DrawPairs[];
  users: UserOption[];
  og: OgSettings;
  messages: MessageSettings;
  integrations: Integrations;
}

type DrawDelivery = {
  whatsapp: { sent: number; failed: number; errors: string[] } | null;
  email: { sent: number; failed: number } | null;
  push: { sent: number; failed: number } | null;
};

type DrawResponse = {
  draw: Draw;
  assignments?: number;
  delivery?: DrawDelivery;
  revealLinks?: { giver: string; url: string }[];
  scheduled?: boolean;
  scheduledAt?: string;
};

export function AdminPanel({
  groups,
  participants,
  exclusions,
  magnets,
  pairings,
  users,
  og,
  messages,
  integrations,
}: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"santa" | "draw" | "history" | "technical">(
    "santa",
  );
  const nameById = new Map(participants.map((p) => [p.id, p.name]));
  const userById = new Map(users.map((u) => [u.id, u]));

  // Accounts not yet tied to any participant — candidates for linking.
  const linkedUserIds = new Set(
    participants.map((p) => p.userId).filter((id): id is string => !!id),
  );
  const linkableUsers = users.filter((u) => !linkedUserIds.has(u.id));

  async function linkParticipant(id: number, userId: string | null) {
    const res = await fetch(`/api/participants/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (res.ok) {
      router.refresh();
    } else {
      const json = await res.json().catch(() => ({}));
      alert(json.error ?? "Could not update the link.");
    }
  }

  /* -------- groups -------- */
  const [newGroupName, setNewGroupName] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    () => new Set(),
  );

  function toggleGroup(key: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function addGroup(e: React.FormEvent) {
    e.preventDefault();
    const name = newGroupName.trim();
    if (!name) return;
    const res = await fetch("/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      setNewGroupName("");
      router.refresh();
    }
  }

  async function delGroup(g: ParticipantGroup) {
    if (
      !window.confirm(
        `Delete group "${g.name}"? Participants in it will become ungrouped.`,
      )
    ) {
      return;
    }
    const res = await fetch(`/api/groups/${g.id}`, { method: "DELETE" });
    if (res.ok) router.refresh();
  }

  /* -------- add participant -------- */
  const [pName, setPName] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [pGroup, setPGroup] = useState("none");

  async function addParticipant(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/participants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: pName,
        phone: pPhone || undefined,
        groupId: pGroup === "none" ? null : Number(pGroup),
      }),
    });
    if (res.ok) {
      setPName("");
      setPPhone("");
      router.refresh();
    }
  }

  async function delParticipant(id: number) {
    const res = await fetch(`/api/participants/${id}`, { method: "DELETE" });
    if (res.ok) router.refresh();
  }

  /* -------- edit participant -------- */
  const [editing, setEditing] = useState<Participant | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editGroup, setEditGroup] = useState("none");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  function openEdit(p: Participant) {
    setEditing(p);
    setEditName(p.name);
    setEditPhone(p.phone ?? "");
    setEditGroup(p.groupId != null ? String(p.groupId) : "none");
    setEditError(null);
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setEditBusy(true);
    setEditError(null);
    const res = await fetch(`/api/participants/${editing.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: editName.trim(),
        phone: editPhone || null,
        groupId: editGroup === "none" ? null : Number(editGroup),
      }),
    });
    setEditBusy(false);
    if (res.ok) {
      setEditing(null);
      router.refresh();
    } else {
      const json = await res.json().catch(() => ({}));
      setEditError(json.error ?? "Could not update participant.");
    }
  }

  /* -------- export / import participants -------- */
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportScope, setExportScope] = useState("all");
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importGroup, setImportGroup] = useState("none");
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  function downloadCsvForScope(scope: string) {
    const filtered =
      scope === "all"
        ? participants
        : scope === "none"
          ? participants.filter((p) => p.groupId == null)
          : participants.filter((p) => p.groupId === Number(scope));

    const csv = participantsToCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const groupSlug =
      scope === "all"
        ? ""
        : scope === "none"
          ? "-ungrouped"
          : `-${(groups.find((g) => g.id === Number(scope))?.name ?? "group")
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "")}`;
    a.download = `participants${groupSlug}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportDialogOpen(false);
  }

  function onExportClick() {
    if (groups.length === 0) {
      downloadCsvForScope("all");
    } else {
      setExportScope("all");
      setExportDialogOpen(true);
    }
  }

  function onImportClick() {
    if (groups.length === 0) {
      setImportGroup("none");
      fileInputRef.current?.click();
    } else {
      setImportDialogOpen(true);
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImportDialogOpen(false);
    setImportStatus(null);
    setImporting(true);
    try {
      const text = await file.text();
      const items = parseParticipantsFile(text);
      if (items.length === 0) {
        setImportStatus({
          kind: "error",
          text: "No valid participants found in file.",
        });
        return;
      }

      const res = await fetch("/api/participants/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: importGroup === "none" ? null : Number(importGroup),
          participants: items,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setImportStatus({
          kind: "error",
          text: json.error ?? "Import failed.",
        });
        return;
      }
      const imported = Number(json.imported ?? 0);
      const skipped = Number(json.skipped ?? 0);
      setImportStatus({
        kind: "ok",
        text:
          skipped > 0
            ? `Imported ${imported} participant${imported === 1 ? "" : "s"} (${skipped} duplicate${skipped === 1 ? "" : "s"} skipped).`
            : `Imported ${imported} participant${imported === 1 ? "" : "s"}.`,
      });
      router.refresh();
    } catch (err) {
      setImportStatus({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not read file.",
      });
    } finally {
      setImporting(false);
    }
  }

  /* -------- exclusions -------- */
  const [exA, setExA] = useState("");
  const [exB, setExB] = useState("");

  async function addExclusion(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/exclusions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aId: Number(exA), bId: Number(exB) }),
    });
    if (res.ok) {
      setExA("");
      setExB("");
      router.refresh();
    }
  }

  async function delExclusion(id: number) {
    const res = await fetch(`/api/exclusions/${id}`, { method: "DELETE" });
    if (res.ok) router.refresh();
  }

  /* -------- magnets -------- */
  const magnetsByGiver = new Map<number, number[]>();
  for (const m of magnets) {
    const list = magnetsByGiver.get(m.giverId) ?? [];
    list.push(m.targetId);
    magnetsByGiver.set(m.giverId, list);
  }
  const magnetEntries = [...magnetsByGiver.entries()];

  const [magGiver, setMagGiver] = useState("");
  const [magTargets, setMagTargets] = useState<number[]>([]);
  const [magOpen, setMagOpen] = useState(false);

  function toggleMagTarget(id: number) {
    setMagTargets((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function addMagnet(e: React.FormEvent) {
    e.preventDefault();
    if (!magGiver || magTargets.length === 0) return;
    const res = await fetch("/api/magnets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        giverId: Number(magGiver),
        targetIds: magTargets,
      }),
    });
    if (res.ok) {
      setMagGiver("");
      setMagTargets([]);
      setMagOpen(false);
      router.refresh();
    }
  }

  async function delMagnet(giverId: number, targetId?: number) {
    const url =
      targetId != null
        ? `/api/magnets/${giverId}?targetId=${targetId}`
        : `/api/magnets/${giverId}`;
    const res = await fetch(url, { method: "DELETE" });
    if (res.ok) router.refresh();
  }

  /* -------- run draw -------- */
  const [drawName, setDrawName] = useState("");
  const [drawGroup, setDrawGroup] = useState("all");
  const [budget, setBudget] = useState("");
  // Delivery channels (any combination). The reveal page is always generated.
  const [deliverWhatsapp, setDeliverWhatsapp] = useState(false);
  const [deliverEmail, setDeliverEmail] = useState(false);
  const [deliverPush, setDeliverPush] = useState(false);
  const [allowSelfDraw, setAllowSelfDraw] = useState(false);
  const [fullCircle, setFullCircle] = useState(false);
  const [historyDepth, setHistoryDepth] = useState("0");
  // datetime-local strings ("" = unset)
  const [scheduledAt, setScheduledAt] = useState("");
  const [pairsVisibleAt, setPairsVisibleAt] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DrawResponse | null>(null);
  const [drawError, setDrawError] = useState<string | null>(null);

  async function runDraw(e: React.FormEvent) {
    e.preventDefault();
    setRunning(true);
    setDrawError(null);
    setResult(null);
    const res = await fetch("/api/draw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: drawName || "Secret Santa",
        groupId: drawGroup === "all" ? null : Number(drawGroup),
        budget: budget ? Number(budget) : null,
        // Reveal page is always generated; channels below are opt-in.
        deliverReveal: true,
        deliverWhatsapp,
        deliverEmail,
        deliverPush,
        allowSelfDraw,
        fullCircle,
        historyDepth: Number(historyDepth) || 0,
        // datetime-local has no timezone; interpret as local, send ISO.
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        pairsVisibleAt: pairsVisibleAt
          ? new Date(pairsVisibleAt).toISOString()
          : null,
      }),
    });
    setRunning(false);
    const json = await res.json();
    if (!res.ok) {
      setDrawError(json.error ?? "Draw failed.");
      return;
    }
    setResult(json);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="flex gap-1 rounded-md border p-1 text-sm">
        <button
          type="button"
          onClick={() => setTab("santa")}
          className={cn(
            "flex-1 rounded-sm px-3 py-1.5 font-medium transition-colors",
            tab === "santa"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Participants
        </button>
        <button
          type="button"
          onClick={() => setTab("draw")}
          className={cn(
            "flex-1 rounded-sm px-3 py-1.5 font-medium transition-colors",
            tab === "draw"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Draw
        </button>
        <button
          type="button"
          onClick={() => setTab("history")}
          className={cn(
            "flex-1 rounded-sm px-3 py-1.5 font-medium transition-colors",
            tab === "history"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          History
        </button>
        <button
          type="button"
          onClick={() => setTab("technical")}
          className={cn(
            "flex-1 rounded-sm px-3 py-1.5 font-medium transition-colors",
            tab === "technical"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Technical
        </button>
      </div>

      {tab === "technical" && (
        <div className="space-y-6">
          <MessageSettingsForm initial={messages} />
          <OgSettingsForm initial={og} />

          {/* Integrations status */}
          <Card>
            <CardHeader>
              <CardTitle>Integrations</CardTitle>
              <CardDescription>
                Configured via environment variables. Delivery/notifications
                only fire for enabled channels.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1 text-sm">
                <li>
                  WhatsApp: <IntegrationBadge on={integrations.whatsapp} />{" "}
                  (WA_API_TOKEN…)
                </li>
                <li>
                  Email (Resend): <IntegrationBadge on={integrations.email} />{" "}
                  (RESEND_API_KEY, RESEND_FROM)
                </li>
                <li>
                  Push (Web Push): <IntegrationBadge on={integrations.push} />{" "}
                  (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
                </li>
              </ul>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "santa" && (
        <>
      {/* Participants */}
      <Card>
        <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>Participants ({participants.length})</CardTitle>
            <CardDescription>
              People sign up themselves; you can also add, edit, or import them
              here.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={importing}
              onClick={onImportClick}
            >
              <Upload className="mr-1.5 size-3.5" />
              {importing ? "Importing…" : "Import"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={participants.length === 0}
              onClick={onExportClick}
            >
              <Download className="mr-1.5 size-3.5" />
              Export
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {importStatus && (
            <p
              className={cn(
                "rounded-md border px-3 py-2 text-xs",
                importStatus.kind === "error"
                  ? "border-destructive/40 text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {importStatus.text}
            </p>
          )}
          {/* Create group */}
          <form onSubmit={addGroup} className="flex gap-2">
            <Input
              placeholder="New group name (e.g. Family, Work)…"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
            />
            <Button type="submit" variant="outline" disabled={!newGroupName.trim()}>
              <FolderPlus className="mr-1.5 size-4" />
              Add group
            </Button>
          </form>

          {(() => {
            const renderRow = (p: Participant) => {
              const linkedUser = p.userId ? userById.get(p.userId) : undefined;
              return (
                <li
                  key={p.id}
                  className="flex flex-col gap-2 rounded-md border px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <span>
                      {p.name}
                      {p.phone ? (
                        <span className="text-muted-foreground">
                          {" "}
                          · {formatPhone(p.phone)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          {" "}
                          · no phone
                        </span>
                      )}
                    </span>
                    <div className="mt-0.5 flex items-center gap-1 text-xs">
                      {linkedUser ? (
                        <>
                          <LinkIcon className="size-3 text-primary" />
                          <span className="text-muted-foreground">
                            {linkedUser.email}
                          </span>
                          <button
                            type="button"
                            className="ml-1 underline text-muted-foreground hover:text-foreground"
                            onClick={() => linkParticipant(p.id, null)}
                          >
                            unlink
                          </button>
                        </>
                      ) : p.userId ? (
                        <span className="text-muted-foreground">
                          linked account (not found)
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          no account
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {!p.userId && (
                      <Select
                        value=""
                        onValueChange={(v) => linkParticipant(p.id, v)}
                        disabled={linkableUsers.length === 0}
                      >
                        <SelectTrigger className="h-8 w-40 text-xs">
                          <SelectValue
                            placeholder={
                              linkableUsers.length === 0
                                ? "No free accounts"
                                : "Link account…"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {linkableUsers.map((u) => (
                            <SelectItem key={u.id} value={u.id}>
                              {u.name} ({u.email})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEdit(p)}
                      aria-label="Edit"
                    >
                      <Pencil className="size-4 text-muted-foreground" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => delParticipant(p.id)}
                      aria-label="Remove"
                    >
                      <Trash2 className="text-destructive" />
                    </Button>
                  </div>
                </li>
              );
            };

            if (groups.length === 0) {
              return (
                <ul className="space-y-2">{participants.map(renderRow)}</ul>
              );
            }

            const ungrouped = participants.filter((p) => p.groupId == null);
            return (
              <div className="space-y-3">
                {groups.map((g) => {
                  const key = `group-${g.id}`;
                  const collapsed = collapsedGroups.has(key);
                  const members = participants.filter(
                    (p) => p.groupId === g.id,
                  );
                  return (
                    <div key={g.id} className="rounded-md border">
                      <div className="flex items-center justify-between gap-2 bg-muted/40 px-3 py-2">
                        <button
                          type="button"
                          onClick={() => toggleGroup(key)}
                          className="flex flex-1 items-center gap-2 text-left text-sm font-medium"
                        >
                          {collapsed ? (
                            <ChevronRight className="size-4 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="size-4 text-muted-foreground" />
                          )}
                          <span>{g.name}</span>
                          <span className="rounded bg-background px-1.5 py-0.5 text-xs font-normal text-muted-foreground border">
                            {members.length}
                          </span>
                        </button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          onClick={() => delGroup(g)}
                          aria-label={`Delete group ${g.name}`}
                        >
                          <Trash2 className="size-3.5 text-destructive" />
                        </Button>
                      </div>
                      {!collapsed && (
                        <div className="p-2">
                          {members.length === 0 ? (
                            <p className="px-2 py-1 text-xs text-muted-foreground">
                              No participants in this group.
                            </p>
                          ) : (
                            <ul className="space-y-2">
                              {members.map(renderRow)}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                {ungrouped.length > 0 && (() => {
                  const collapsed = collapsedGroups.has("ungrouped");
                  return (
                    <div className="rounded-md border">
                      <div className="flex items-center justify-between gap-2 bg-muted/40 px-3 py-2">
                        <button
                          type="button"
                          onClick={() => toggleGroup("ungrouped")}
                          className="flex flex-1 items-center gap-2 text-left text-sm font-medium"
                        >
                          {collapsed ? (
                            <ChevronRight className="size-4 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="size-4 text-muted-foreground" />
                          )}
                          <span className="text-muted-foreground">
                            Ungrouped
                          </span>
                          <span className="rounded bg-background px-1.5 py-0.5 text-xs font-normal text-muted-foreground border">
                            {ungrouped.length}
                          </span>
                        </button>
                      </div>
                      {!collapsed && (
                        <div className="p-2">
                          <ul className="space-y-2">
                            {ungrouped.map(renderRow)}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })()}

          <form onSubmit={addParticipant} className="flex flex-col gap-2 sm:flex-row">
            <Input
              className="sm:flex-1"
              placeholder="Name"
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              required
            />
            <div className="sm:flex-1">
              <PhoneInput value={pPhone} onChange={setPPhone} />
            </div>
            {groups.length > 0 && (
              <Select value={pGroup} onValueChange={setPGroup}>
                <SelectTrigger className="sm:w-36">
                  <SelectValue placeholder="Group" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Ungrouped</SelectItem>
                  {groups.map((g) => (
                    <SelectItem key={g.id} value={String(g.id)}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button type="submit">Add</Button>
          </form>
        </CardContent>
      </Card>

      {/* Edit participant modal */}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit participant</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveEdit} className="space-y-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="edit-p-name">Name</Label>
              <Input
                id="edit-p-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label>Phone</Label>
                {editPhone && (
                  <button
                    type="button"
                    onClick={() => setEditPhone("")}
                    className="text-xs text-muted-foreground underline hover:text-foreground"
                  >
                    Clear phone
                  </button>
                )}
              </div>
              <PhoneInput value={editPhone} onChange={setEditPhone} />
            </div>
            {groups.length > 0 && (
              <div className="flex flex-col gap-2">
                <Label>Group</Label>
                <Select value={editGroup} onValueChange={setEditGroup}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Ungrouped</SelectItem>
                    {groups.map((g) => (
                      <SelectItem key={g.id} value={String(g.id)}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {editError && <p className="text-sm text-destructive">{editError}</p>}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
                disabled={editBusy}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={editBusy || !editName.trim()}>
                {editBusy ? "Saving…" : "Save"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Import group picker modal */}
      <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import participants</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex flex-col gap-2">
              <Label>Destination group</Label>
              <Select value={importGroup} onValueChange={setImportGroup}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Ungrouped</SelectItem>
                  {groups.map((g) => (
                    <SelectItem key={g.id} value={String(g.id)}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Accepts CSV (comma or semicolon) and JSON files.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setImportDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="mr-1.5 size-4" />
                Choose file…
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Export group picker modal */}
      <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Export participants</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex flex-col gap-2">
              <Label>Which participants to export</Label>
              <Select value={exportScope} onValueChange={setExportScope}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    All participants ({participants.length})
                  </SelectItem>
                  {participants.some((p) => p.groupId == null) && (
                    <SelectItem value="none">
                      Ungrouped (
                      {participants.filter((p) => p.groupId == null).length})
                    </SelectItem>
                  )}
                  {groups.map((g) => {
                    const count = participants.filter(
                      (p) => p.groupId === g.id,
                    ).length;
                    return (
                      <SelectItem key={g.id} value={String(g.id)}>
                        {g.name} ({count})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setExportDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => downloadCsvForScope(exportScope)}
              >
                <Download className="mr-1.5 size-4" />
                Download CSV
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
        </>
      )}

      {tab === "draw" && (
        <>
      {/* Run draw */}
      <Card>
        <CardHeader>
          <CardTitle>Run the draw</CardTitle>
          <CardDescription>
            Assigns everyone respecting exclusions and magnets, avoids repeating
            past pairings when possible, and delivers results.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={runDraw} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {groups.length > 0 && (
                <div className="flex flex-col gap-2 sm:col-span-2">
                  <Label>Group</Label>
                  <Select
                    value={drawGroup}
                    onValueChange={(v) => {
                      setDrawGroup(v);
                      setExA("");
                      setExB("");
                      setMagGiver("");
                      setMagTargets([]);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">
                        All participants ({participants.length})
                      </SelectItem>
                      {groups.map((g) => {
                        const count = participants.filter(
                          (p) => p.groupId === g.id,
                        ).length;
                        return (
                          <SelectItem key={g.id} value={String(g.id)}>
                            {g.name} ({count})
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Only participants in this group are included, and past
                    pairings are checked against this group&apos;s history.
                  </p>
                </div>
              )}
              <div className="flex flex-col gap-2">
                <Label>Draw name</Label>
                <Input
                  placeholder="Xmas 2026"
                  value={drawName}
                  onChange={(e) => setDrawName(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Budget (optional)</Label>
                <Input
                  type="number"
                  min={0}
                  placeholder="20"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <Label>Delivery channels</Label>
                  <button
                    type="button"
                    onClick={() => setTab("technical")}
                    className="text-xs text-muted-foreground underline hover:text-foreground"
                  >
                    Customize texts →
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <DeliveryCheckbox
                    label="WhatsApp"
                    hint={
                      integrations.whatsapp
                        ? "Sends the match's name"
                        : "Not configured"
                    }
                    checked={deliverWhatsapp}
                    onChange={setDeliverWhatsapp}
                    disabled={!integrations.whatsapp}
                  />
                  <DeliveryCheckbox
                    label="Email"
                    hint={
                      integrations.email
                        ? "Sends the match's name"
                        : "Not configured"
                    }
                    checked={deliverEmail}
                    onChange={setDeliverEmail}
                    disabled={!integrations.email}
                  />
                  <DeliveryCheckbox
                    label="Push"
                    hint={
                      integrations.push
                        ? "Sends the match's name"
                        : "Not configured"
                    }
                    checked={deliverPush}
                    onChange={setDeliverPush}
                    disabled={!integrations.push}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Label>Avoid past pairings</Label>
                <Select value={historyDepth} onValueChange={setHistoryDepth}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">Off (allow repeats)</SelectItem>
                    <SelectItem value="1">Last draw</SelectItem>
                    <SelectItem value="2">Last 2 draws</SelectItem>
                    <SelectItem value="3">Last 3 draws</SelectItem>
                    <SelectItem value="5">Last 5 draws</SelectItem>
                    <SelectItem value="10">Last 10 draws</SelectItem>
                    <SelectItem value="50">All past draws</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Soft rule — relaxed automatically if no valid draw exists.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Label>Schedule (optional)</Label>
                <DateTimePicker
                  value={scheduledAt}
                  onChange={setScheduledAt}
                  placeholder="Run now"
                />
                <p className="text-xs text-muted-foreground">
                  Leave empty to run now. Future = runs + delivers
                  automatically then.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Label>Reveal pairs to everyone (optional)</Label>
                <DateTimePicker
                  value={pairsVisibleAt}
                  onChange={setPairsVisibleAt}
                  placeholder="Never"
                />
                <p className="text-xs text-muted-foreground">
                  When set, the full giver→receiver list becomes public (admin
                  history + everyone&apos;s dashboard) at this time. Empty =
                  never.
                </p>
              </div>
            </div>
            <label className="flex items-center justify-between gap-4 rounded-md border px-3 py-2.5">
              <span className="text-sm">
                <span className="font-medium">Allow self-draw</span>
                <span className="block text-xs text-muted-foreground">
                  A person may be matched to themselves. Incompatible with Full
                  Circle.
                </span>
              </span>
              <Switch
                checked={allowSelfDraw}
                onCheckedChange={(v) => {
                  setAllowSelfDraw(v);
                  if (v) setFullCircle(false);
                }}
              />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-md border px-3 py-2.5">
              <span className="text-sm">
                <span className="font-medium">Full Circle</span>
                <span className="block text-xs text-muted-foreground">
                  Everyone forms one continuous chain (A → B → … → A) with no
                  smaller separate loops.
                </span>
              </span>
              <Switch
                checked={fullCircle}
                onCheckedChange={(v) => {
                  setFullCircle(v);
                  if (v) setAllowSelfDraw(false);
                }}
              />
            </label>
            <Button type="submit" disabled={running}>
              {running ? "Drawing…" : "Run draw 🎲"}
            </Button>
          </form>

          {drawError && (
            <div
              role="alert"
              className="mt-4 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            >
              {drawError}
            </div>
          )}

          {result && (
            <div className="mt-4 space-y-3 rounded-md border p-4 text-sm">
              {result.scheduled ? (
                <p className="font-medium">
                  Draw &quot;{result.draw.name}&quot; scheduled for{" "}
                  {result.scheduledAt
                    ? new Date(result.scheduledAt).toLocaleString()
                    : "later"}
                  . It will run + deliver automatically.
                </p>
              ) : (
                <p className="font-medium">
                  Draw &quot;{result.draw.name}&quot; — {result.assignments}{" "}
                  pairs.
                </p>
              )}
              {result.delivery?.whatsapp && (
                <p>
                  WhatsApp: {result.delivery.whatsapp.sent} sent,{" "}
                  {result.delivery.whatsapp.failed} failed.
                  {result.delivery.whatsapp.errors.length > 0 && (
                    <ul className="mt-1 list-disc pl-5 text-destructive">
                      {result.delivery.whatsapp.errors.map((er, i) => (
                        <li key={i}>{er}</li>
                      ))}
                    </ul>
                  )}
                </p>
              )}
              {result.delivery?.email && (
                <p>
                  Email: {result.delivery.email.sent} sent,{" "}
                  {result.delivery.email.failed} failed.
                </p>
              )}
              {result.delivery?.push && (
                <p>
                  Push: {result.delivery.push.sent} sent,{" "}
                  {result.delivery.push.failed} failed.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {(() => {
        const scopedParticipants =
          drawGroup === "all"
            ? participants
            : participants.filter((p) => p.groupId === Number(drawGroup));
        const scopedIds = new Set(scopedParticipants.map((p) => p.id));
        const scopedExclusions = exclusions.filter(
          (ex) => scopedIds.has(ex.aId) && scopedIds.has(ex.bId),
        );
        const scopedMagnets = magnetEntries.filter(([giverId]) =>
          scopedIds.has(giverId),
        );
        const activeGroupName =
          drawGroup === "all"
            ? null
            : groups.find((g) => g.id === Number(drawGroup))?.name ?? null;

        return (
          <>
            {/* Exclusions */}
            <Card>
              <CardHeader>
                <CardTitle>
                  Exclusions{activeGroupName ? ` · ${activeGroupName}` : ""}
                </CardTitle>
                <CardDescription>
                  Forbidden pairs, neither person will draw the other.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-2">
                  {scopedExclusions.length === 0 && (
                    <li className="text-sm text-muted-foreground">
                      No exclusions.
                    </li>
                  )}
                  {scopedExclusions.map((ex) => (
                    <li
                      key={ex.id}
                      className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
                    >
                      <span>
                        {nameById.get(ex.aId) ?? `#${ex.aId}`} ⇄{" "}
                        {nameById.get(ex.bId) ?? `#${ex.bId}`}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => delExclusion(ex.id)}
                        aria-label="Remove"
                      >
                        <Trash2 className="text-destructive" />
                      </Button>
                    </li>
                  ))}
                </ul>
                <form
                  onSubmit={addExclusion}
                  className="flex flex-col gap-2 sm:flex-row"
                >
                  <Select value={exA} onValueChange={setExA}>
                    <SelectTrigger>
                      <SelectValue placeholder="Person A" />
                    </SelectTrigger>
                    <SelectContent>
                      {scopedParticipants.map((p) => (
                        <SelectItem key={p.id} value={String(p.id)}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={exB} onValueChange={setExB}>
                    <SelectTrigger>
                      <SelectValue placeholder="Person B" />
                    </SelectTrigger>
                    <SelectContent>
                      {scopedParticipants.map((p) => (
                        <SelectItem key={p.id} value={String(p.id)}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button type="submit" disabled={!exA || !exB}>
                    Add
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Magnets */}
            <Card>
              <CardHeader>
                <CardTitle>
                  Magnets{activeGroupName ? ` · ${activeGroupName}` : ""}
                </CardTitle>
                <CardDescription>
                  Force a person to only draw one of the selected targets.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-2">
                  {scopedMagnets.length === 0 && (
                    <li className="text-sm text-muted-foreground">
                      No magnets.
                    </li>
                  )}
                  {scopedMagnets.map(([giverId, targetIds]) => (
                    <li
                      key={giverId}
                      className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">
                          {nameById.get(giverId) ?? `#${giverId}`}
                        </span>
                        <span className="text-muted-foreground">→</span>
                        {targetIds.map((tId) => (
                          <span
                            key={tId}
                            className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
                          >
                            {nameById.get(tId) ?? `#${tId}`}
                            <button
                              type="button"
                              onClick={() => delMagnet(giverId, tId)}
                              className="rounded-sm text-muted-foreground hover:text-foreground"
                              aria-label={`Remove ${nameById.get(tId) ?? `#${tId}`}`}
                            >
                              <X className="size-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => delMagnet(giverId)}
                        aria-label="Remove magnet"
                      >
                        <Trash2 className="text-destructive" />
                      </Button>
                    </li>
                  ))}
                </ul>
                <form
                  onSubmit={addMagnet}
                  className="flex flex-col gap-2 sm:flex-row"
                >
                  <Select value={magGiver} onValueChange={setMagGiver}>
                    <SelectTrigger className="sm:w-44 sm:shrink-0">
                      <SelectValue placeholder="Person" />
                    </SelectTrigger>
                    <SelectContent>
                      {scopedParticipants.map((p) => (
                        <SelectItem key={p.id} value={String(p.id)}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Popover open={magOpen} onOpenChange={setMagOpen}>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className={cn(
                          "flex h-9 w-full min-w-0 sm:flex-1 items-center justify-between rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs ring-offset-background focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                          magTargets.length === 0 && "text-muted-foreground",
                        )}
                      >
                        <span className="truncate">
                          {magTargets.length === 0
                            ? "Can draw…"
                            : magTargets.length <= 2
                              ? magTargets
                                  .map((id) => nameById.get(id) ?? `#${id}`)
                                  .join(", ")
                              : `${magTargets
                                  .slice(0, 2)
                                  .map((id) => nameById.get(id) ?? `#${id}`)
                                  .join(", ")} +${magTargets.length - 2}`}
                        </span>
                        <ChevronDown className="ml-2 size-4 shrink-0 opacity-50" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-64 p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Search people…" />
                        <CommandList>
                          <CommandEmpty>No participants.</CommandEmpty>
                          <CommandGroup>
                            {scopedParticipants.map((p) => {
                              const selected = magTargets.includes(p.id);
                              const isSelf =
                                magGiver !== "" && p.id === Number(magGiver);
                              return (
                                <CommandItem
                                  key={p.id}
                                  value={`${p.name} ${p.id}`}
                                  onSelect={() => toggleMagTarget(p.id)}
                                >
                                  <span
                                    className={cn(
                                      "flex size-4 items-center justify-center rounded-sm border",
                                      selected
                                        ? "border-primary bg-primary text-primary-foreground"
                                        : "border-muted-foreground/40",
                                    )}
                                  >
                                    {selected && <Check className="size-3" />}
                                  </span>
                                  <span className="truncate">{p.name}</span>
                                  {isSelf && (
                                    <span className="ml-auto text-xs text-muted-foreground">
                                      self
                                    </span>
                                  )}
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <Button
                    type="submit"
                    className="shrink-0"
                    disabled={!magGiver || magTargets.length === 0}
                  >
                    Add
                  </Button>
                </form>
              </CardContent>
            </Card>
          </>
        );
      })()}
        </>
      )}

      {tab === "history" && (
        <DrawHistory pairings={pairings} groups={groups} />
      )}
    </div>
  );
}

function DeliveryCheckbox({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        "flex items-center justify-between gap-3 rounded-md border px-3 py-2",
        disabled && "opacity-50",
      )}
    >
      <span className="text-sm">
        <span className="font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <Switch
        checked={checked && !disabled}
        onCheckedChange={onChange}
        disabled={disabled}
      />
    </label>
  );
}

function IntegrationBadge({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-xs font-medium",
        on
          ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
          : "bg-muted text-muted-foreground",
      )}
    >
      {on ? "enabled" : "not configured"}
    </span>
  );
}
