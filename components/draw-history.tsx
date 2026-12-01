"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  CalendarClock,
  ChevronRight,
  Coins,
  Download,
  Eye,
  EyeOff,
  Gift,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ParticipantGroup } from "@/lib/db/schema";
import type { DrawPairs } from "@/lib/pairings";
import { cn } from "@/lib/utils";

interface Props {
  pairings: DrawPairs[];
  groups: ParticipantGroup[];
}

export function DrawHistory({ pairings, groups }: Props) {
  const router = useRouter();
  const [historyOpenId, setHistoryOpenId] = useState<number | null>(null);
  const [revealedRows, setRevealedRows] = useState<Set<number>>(() => new Set());
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [chartMetric, setChartMetric] = useState<"participants" | "budget">(
    "participants",
  );
  const groupNameById = new Map(groups.map((g) => [g.id, g.name]));

  function openDrawModal(id: number) {
    setRevealedRows(new Set());
    setHistoryOpenId(id);
  }

  function toggleRevealRow(index: number) {
    setRevealedRows((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function exportDrawJson(entry: DrawPairs) {
    const d = entry.draw;
    const payload = {
      draw: {
        id: d.id,
        name: d.name,
        group: d.groupId != null ? (groupNameById.get(d.groupId) ?? null) : null,
        budget: d.budget,
        allowSelfDraw: d.allowSelfDraw,
        fullCircle: d.fullCircle,
        historyDepth: d.historyDepth,
        executedAt: d.executedAt ?? d.createdAt,
        pairsVisibleAt: d.pairsVisibleAt,
      },
      pairs: entry.pairs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const slug = d.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const a = document.createElement("a");
    a.href = url;
    a.download = `draw-${slug || d.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function deleteDraw(id: number, name: string) {
    if (
      !window.confirm(
        `Delete draw "${name}" and all its history/pairings? This cannot be undone.`,
      )
    ) {
      return;
    }
    setDeletingId(id);
    const res = await fetch(`/api/draw/${id}`, { method: "DELETE" });
    setDeletingId(null);
    if (res.ok) {
      if (historyOpenId === id) setHistoryOpenId(null);
      router.refresh();
    }
  }

  const now = Date.now();
  const completed = pairings.filter((p) => p.draw.status === "completed");
  const scheduled = pairings.filter(
    (p) => p.draw.status !== "completed" && p.draw.scheduledAt != null,
  );

  // Chronological order (oldest -> newest) for trend charts.
  const chronological = [...completed].reverse();

  const totalPairings = completed.reduce((acc, p) => acc + p.pairs.length, 0);
  const avgParticipants =
    completed.length > 0 ? totalPairings / completed.length : 0;

  const drawsWithBudget = completed.filter((p) => p.draw.budget != null);
  const avgBudget =
    drawsWithBudget.length > 0
      ? drawsWithBudget.reduce((acc, p) => acc + (p.draw.budget ?? 0), 0) /
        drawsWithBudget.length
      : null;

  // Delivery channel counts across completed draws.
  const channels = [
    {
      label: "Reveal link",
      count: completed.filter((p) => p.draw.deliverReveal).length,
      barClass: "bg-primary",
    },
    {
      label: "WhatsApp",
      count: completed.filter((p) => p.draw.deliverWhatsapp).length,
      barClass: "bg-emerald-500",
    },
    {
      label: "Email",
      count: completed.filter((p) => p.draw.deliverEmail).length,
      barClass: "bg-sky-500",
    },
    {
      label: "Push",
      count: completed.filter((p) => p.draw.deliverPush).length,
      barClass: "bg-amber-500",
    },
  ];

  // Participation count per person (safe: doesn't expose who drew whom).
  const participationMap = new Map<string, number>();
  for (const entry of completed) {
    const seenInDraw = new Set<string>();
    for (const pair of entry.pairs) {
      seenInDraw.add(pair.giver);
    }
    for (const name of seenInDraw) {
      participationMap.set(name, (participationMap.get(name) ?? 0) + 1);
    }
  }
  const topParticipants = [...participationMap.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8);
  const maxParticipation = topParticipants[0]?.[1] ?? 1;

  // Pairing repeat stats — ONLY from draws whose pairs are currently revealed.
  const revealedDraws = completed.filter(
    (p) =>
      p.draw.pairsVisibleAt != null &&
      new Date(p.draw.pairsVisibleAt).getTime() <= now,
  );
  const pairCounts = new Map<string, number>();
  for (const entry of revealedDraws) {
    for (const pair of entry.pairs) {
      const key = `${pair.giver} → ${pair.receiver}`;
      pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    }
  }
  const repeatedPairs = [...pairCounts.entries()]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6);

  // Trend chart series (last 10 completed draws).
  const trendSlice = chronological.slice(-10);
  const trendValues = trendSlice.map((p) =>
    chartMetric === "participants" ? p.pairs.length : (p.draw.budget ?? 0),
  );
  const maxTrend = Math.max(1, ...trendValues);

  return (
    <div className="space-y-6">
      {/* KPI summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          icon={<Gift className="size-4 text-primary" />}
          label="Draws"
          value={String(completed.length)}
          hint={
            scheduled.length > 0 ? `${scheduled.length} scheduled` : "completed"
          }
        />
        <StatCard
          icon={<Users className="size-4 text-primary" />}
          label="Total pairs"
          value={String(totalPairings)}
          hint={
            completed.length > 0
              ? `~${avgParticipants.toFixed(1)} / draw`
              : "no data"
          }
        />
        <StatCard
          icon={<Coins className="size-4 text-primary" />}
          label="Avg budget"
          value={avgBudget != null ? avgBudget.toFixed(0) : "—"}
          hint={
            drawsWithBudget.length > 0
              ? `across ${drawsWithBudget.length} draw${drawsWithBudget.length === 1 ? "" : "s"}`
              : "no budget set"
          }
        />
        <StatCard
          icon={<CalendarClock className="size-4 text-primary" />}
          label="Revealed"
          value={`${revealedDraws.length}/${completed.length}`}
          hint="public pairings"
        />
      </div>

      {/* Charts */}
      {completed.length > 0 && (
        <div className="grid gap-6 sm:grid-cols-2">
          {/* Trend bar chart */}
          <Card className="sm:col-span-2">
            <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <BarChart3 className="size-4 text-primary" />
                  Draws over time
                </CardTitle>
                <CardDescription>
                  {chartMetric === "participants"
                    ? "Participants per completed draw"
                    : "Budget per completed draw"}
                </CardDescription>
              </div>
              <div className="flex rounded-md border p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setChartMetric("participants")}
                  className={cn(
                    "rounded-sm px-2 py-1 font-medium transition-colors",
                    chartMetric === "participants"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Participants
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric("budget")}
                  className={cn(
                    "rounded-sm px-2 py-1 font-medium transition-colors",
                    chartMetric === "budget"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Budget
                </button>
              </div>
            </CardHeader>
            <CardContent>
              {chartMetric === "budget" && drawsWithBudget.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No budgets recorded in completed draws yet.
                </p>
              ) : (
                <div className="flex h-44 items-end gap-2 pt-4">
                  {trendSlice.map((entry, idx) => {
                    const val = trendValues[idx];
                    const pct = Math.max(4, Math.round((val / maxTrend) * 100));
                    const d = entry.draw;
                    const dateLabel = new Date(
                      d.executedAt ?? d.createdAt,
                    ).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    });
                    return (
                      <div
                        key={d.id}
                        className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                        title={`${d.name} (${dateLabel}): ${val}`}
                      >
                        <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                          {chartMetric === "budget" && d.budget == null
                            ? "—"
                            : val}
                        </span>
                        <div className="flex w-full flex-1 items-end justify-center">
                          <div
                            className={cn(
                              "w-full max-w-10 rounded-t-sm transition-all",
                              chartMetric === "budget" && d.budget == null
                                ? "bg-muted"
                                : "bg-primary/85 hover:bg-primary",
                            )}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="w-full truncate text-center text-[11px] font-medium">
                          {d.name}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {dateLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Delivery channels breakdown */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Delivery channels</CardTitle>
              <CardDescription>
                Share of completed draws using each channel.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {channels.map((ch) => {
                const pct =
                  completed.length > 0
                    ? Math.round((ch.count / completed.length) * 100)
                    : 0;
                return (
                  <div key={ch.label} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{ch.label}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {ch.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn("h-full rounded-full transition-all", ch.barClass)}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* Top participants */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Participation</CardTitle>
              <CardDescription>
                Draws participated in (top {topParticipants.length}).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {topParticipants.length === 0 ? (
                <p className="text-sm text-muted-foreground">No data yet.</p>
              ) : (
                topParticipants.map(([name, count]) => {
                  const pct = Math.round((count / maxParticipation) * 100);
                  return (
                    <div key={name} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{name}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {count} {count === 1 ? "draw" : "draws"}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary/80 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Repeated pairings (only for revealed draws) */}
      {repeatedPairs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Repeated pairings</CardTitle>
            <CardDescription>
              Most frequent matches across publicly revealed draws.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {repeatedPairs.map(([label, count]) => (
                <li
                  key={label}
                  className="flex items-center justify-between rounded-md border px-3 py-1.5"
                >
                  <span className="truncate">{label}</span>
                  <span className="ml-2 shrink-0 rounded bg-secondary px-1.5 py-0.5 text-xs font-medium tabular-nums text-secondary-foreground">
                    {count}×
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Draw history list */}
      <Card>
        <CardHeader>
          <CardTitle>Draw history</CardTitle>
          <CardDescription>
            Past draws inform future pairings. Pairs show here once their reveal
            time has passed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pairings.length === 0 ? (
            <p className="text-sm text-muted-foreground">No draws yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {pairings.map(({ draw: d, pairs }) => {
                const pending =
                  d.status !== "completed" && d.scheduledAt != null;
                // Pairs are inspectable only once they're revealed (date
                // passed); never-revealed / future draws stay hidden.
                const visible =
                  d.pairsVisibleAt != null &&
                  new Date(d.pairsVisibleAt).getTime() <= now;
                const clickable = !pending && visible && pairs.length > 0;
                const meta = pending ? (
                  <>scheduled · {new Date(d.scheduledAt!).toLocaleString()}</>
                ) : (
                  <>
                    {[
                      d.deliverReveal && "reveal",
                      d.deliverWhatsapp && "WhatsApp",
                      d.deliverEmail && "email",
                      d.deliverPush && "push",
                    ]
                      .filter(Boolean)
                      .join(", ") || "no delivery"}
                    {d.budget != null ? ` · budget ${d.budget}` : ""} ·{" "}
                    {new Date(d.executedAt ?? d.createdAt).toLocaleDateString()}
                    {!pending &&
                      (d.pairsVisibleAt == null
                        ? " · pairs hidden"
                        : !visible
                          ? ` · pairs reveal ${new Date(
                              d.pairsVisibleAt,
                            ).toLocaleDateString()}`
                          : "")}
                  </>
                );
                const groupName =
                  d.groupId != null ? groupNameById.get(d.groupId) : undefined;
                const inner = (
                  <>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5 font-medium">
                        <span>{d.name}</span>
                        {groupName && (
                          <span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] font-normal text-secondary-foreground">
                            {groupName}
                          </span>
                        )}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {meta}
                      </span>
                    </span>
                    {clickable && (
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    )}
                  </>
                );
                return (
                  <li key={d.id} className="flex items-center gap-1.5">
                    {clickable ? (
                      <button
                        type="button"
                        onClick={() => openDrawModal(d.id)}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md border px-3 py-2 text-left hover:bg-accent"
                      >
                        {inner}
                      </button>
                    ) : (
                      <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md border px-3 py-2">
                        {inner}
                      </div>
                    )}
                    {!pending && pairs.length > 0 && (
                      <>
                        {!visible && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => openDrawModal(d.id)}
                            title="Preview draw (pairs hidden until clicked)"
                            aria-label={`Preview ${d.name}`}
                          >
                            <Eye className="size-4 text-muted-foreground" />
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => exportDrawJson({ draw: d, pairs })}
                          title="Export draw JSON (without viewing)"
                          aria-label={`Export ${d.name}`}
                        >
                          <Download className="size-4 text-muted-foreground" />
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={deletingId === d.id}
                      onClick={() => deleteDraw(d.id, d.name)}
                      aria-label={`Delete ${d.name}`}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* History pairs modal (spoiler-safe: pairs hidden by default) */}
      <Dialog
        open={historyOpenId !== null}
        onOpenChange={(o) => {
          if (!o) {
            setHistoryOpenId(null);
            setRevealedRows(new Set());
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          {(() => {
            const entry = pairings.find((p) => p.draw.id === historyOpenId);
            if (!entry) return null;
            const d = entry.draw;
            const allRevealed =
              entry.pairs.length > 0 &&
              revealedRows.size === entry.pairs.length;
            return (
              <>
                <DialogHeader>
                  <DialogTitle>{d.name}</DialogTitle>
                </DialogHeader>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>Click any row to reveal or hide the match.</span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() =>
                        setRevealedRows(
                          allRevealed
                            ? new Set()
                            : new Set(entry.pairs.map((_, i) => i)),
                        )
                      }
                    >
                      {allRevealed ? (
                        <>
                          <EyeOff className="mr-1 size-3.5" />
                          Hide all
                        </>
                      ) : (
                        <>
                          <Eye className="mr-1 size-3.5" />
                          Reveal all
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => exportDrawJson(entry)}
                    >
                      <Download className="mr-1 size-3.5" />
                      Export JSON
                    </Button>
                  </div>
                </div>
                <ul className="space-y-1.5 text-sm">
                  {entry.pairs.map((p, i) => {
                    const shown = revealedRows.has(i);
                    return (
                      <li key={i}>
                        <button
                          type="button"
                          onClick={() => toggleRevealRow(i)}
                          className="flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left transition-colors hover:bg-accent"
                        >
                          <span className="flex items-center gap-2">
                            <span className="font-medium">{p.giver}</span>
                            <span className="text-muted-foreground">→</span>
                            {shown ? (
                              <span>{p.receiver}</span>
                            ) : (
                              <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground select-none">
                                click to reveal
                              </span>
                            )}
                          </span>
                          {shown ? (
                            <EyeOff className="size-3.5 shrink-0 text-muted-foreground" />
                          ) : (
                            <Eye className="size-3.5 shrink-0 text-muted-foreground" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{label}</span>
          {icon}
        </div>
        <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </CardContent>
    </Card>
  );
}
