/**
 * Exclusion-aware secret-santa draw.
 *
 * Generalises the original Fisher-Yates cycle approach (old
 * routes/sorteio.js) into a constraint solver: produce a derangement
 * (nobody draws themselves) that also respects forbidden pairs, and —
 * when possible — avoids repeating pairings from previous draws.
 */

export interface DrawResult {
  /** giver id -> receiver id */
  pairs: Map<number, number>;
}

export class DrawError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DrawError";
  }
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pairKey(giver: number, receiver: number): string {
  return `${giver}->${receiver}`;
}

interface SolveOptions {
  /** participant ids taking part in this draw */
  ids: number[];
  /**
   * Forbidden ordered pairs as a set of `giver->receiver` keys.
   * Exclusions are symmetric, so callers should add both directions.
   */
  forbidden: Set<string>;
  /**
   * Optional per-giver whitelist of allowed receiver ids (magnets).
   * If a giver is present in this map, they may only draw a receiver
   * contained in their allowed set.
   */
  allowedByGiver: Map<number, Set<number>>;
  /** when true, a giver may be matched to themselves (self-draw). */
  allowSelfDraw?: boolean;
  /** how many random restarts before giving up */
  attempts?: number;
}

/**
 * Backtracking assignment. Each giver gets a distinct receiver that is
 * not forbidden, satisfies any magnet whitelist for that giver, and
 * (unless self-draw is allowed) is not themselves.
 * Returns null if this restart fails.
 */
function tryAssign(opts: SolveOptions): Map<number, number> | null {
  const { ids, forbidden, allowedByGiver, allowSelfDraw = false } = opts;

  const isAllowed = (giver: number, receiver: number) => {
    const allowed = allowedByGiver.get(giver);
    const selfAllowed = allowSelfDraw || Boolean(allowed?.has(giver));
    if (!selfAllowed && receiver === giver) return false;
    if (forbidden.has(pairKey(giver, receiver))) return false;
    if (allowed && !allowed.has(receiver)) return false;
    return true;
  };

  // Order most-constrained givers first (MRV) with random tie-breaking so
  // tight magnet/exclusion pools don't get stuck in dead ends.
  const degree = new Map<number, number>();
  for (const g of ids) {
    let count = 0;
    for (const r of ids) {
      if (isAllowed(g, r)) count++;
    }
    degree.set(g, count);
  }
  const givers = shuffle(ids).sort(
    (a, b) => (degree.get(a) ?? 0) - (degree.get(b) ?? 0),
  );

  const used = new Set<number>();
  const pairs = new Map<number, number>();

  const backtrack = (i: number): boolean => {
    if (i === givers.length) return true;
    const giver = givers[i];
    const candidates = shuffle(ids).filter(
      (r) => !used.has(r) && isAllowed(giver, r),
    );
    for (const receiver of candidates) {
      pairs.set(giver, receiver);
      used.add(receiver);
      if (backtrack(i + 1)) return true;
      used.delete(receiver);
      pairs.delete(giver);
    }
    return false;
  };

  return backtrack(0) ? pairs : null;
}

/** Options controlling how a draw is solved. */
export interface RunDrawOptions {
  /** when true, a participant may draw themselves. Default false. */
  allowSelfDraw?: boolean;
  /**
   * Directed magnet constraints `[giverId, targetId]`. Multiple entries for
   * the same giver form an OR pool (giver must draw one of those targets).
   */
  magnets?: Array<[number, number]>;
}

/**
 * Run a draw.
 *
 * @param ids        participant ids (need at least 2)
 * @param exclusions symmetric forbidden pairs `[a, b]`
 * @param history    previous `giver->receiver` pairs to avoid as a soft
 *                   constraint (relaxed automatically if unsatisfiable)
 * @param options    extra solve options (e.g. allowSelfDraw, magnets)
 */
export function runDraw(
  ids: number[],
  exclusions: Array<[number, number]> = [],
  history: Array<[number, number]> = [],
  options: RunDrawOptions = {},
): DrawResult {
  const allowSelfDraw = options.allowSelfDraw ?? false;
  const magnets = options.magnets ?? [];

  if (ids.length < 2) {
    throw new DrawError("Need at least 2 participants to run a draw.");
  }

  const hard = new Set<string>();
  for (const [a, b] of exclusions) {
    hard.add(pairKey(a, b));
    hard.add(pairKey(b, a));
  }

  const allowedByGiver = new Map<number, Set<number>>();
  for (const [giver, target] of magnets) {
    let set = allowedByGiver.get(giver);
    if (!set) {
      set = new Set<number>();
      allowedByGiver.set(giver, set);
    }
    set.add(target);
  }

  // Quick feasibility check: every giver must have >=1 allowed receiver.
  // Self is a candidate when self-draw is enabled OR explicitly listed in
  // that giver's magnet targets.
  for (const g of ids) {
    const allowed = allowedByGiver.get(g);
    const selfAllowed = allowSelfDraw || Boolean(allowed?.has(g));
    const ok = ids.some(
      (r) =>
        (selfAllowed || r !== g) &&
        !hard.has(pairKey(g, r)) &&
        (!allowed || allowed.has(r)),
    );
    if (!ok) {
      throw new DrawError(
        "No valid assignment exists — exclusions or magnets are too restrictive.",
      );
    }
  }

  const ATTEMPTS = 500;
  const histSet = new Set(history.map(([g, r]) => pairKey(g, r)));

  // Phase 1: try to satisfy hard + magnet + soft (history) constraints.
  if (histSet.size > 0) {
    const softForbidden = new Set([...hard, ...histSet]);
    for (let i = 0; i < ATTEMPTS; i++) {
      const pairs = tryAssign({
        ids,
        forbidden: softForbidden,
        allowedByGiver,
        allowSelfDraw,
      });
      if (pairs) return { pairs };
    }
  }

  // Phase 2: relax history, keep hard exclusions and magnets.
  for (let i = 0; i < ATTEMPTS; i++) {
    const pairs = tryAssign({
      ids,
      forbidden: hard,
      allowedByGiver,
      allowSelfDraw,
    });
    if (pairs) return { pairs };
  }

  throw new DrawError(
    "Could not find a valid assignment after many attempts — try relaxing exclusions or magnets.",
  );
}
