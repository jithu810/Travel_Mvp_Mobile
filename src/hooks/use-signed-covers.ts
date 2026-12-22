import { useEffect, useMemo, useRef, useState } from 'react';
import type { ListJourney } from '@/lib/discovery/model';
import { signCovers } from '@/lib/discovery/queries';

type Signed = { cover: string | null; coverThumbnail?: string | null };

// Reuse each journey object while its signed entry is unchanged, so memoised cards do not re-render.
const reuse = new WeakMap<object, { entry: Signed; out: object }>();

// Signatures last 60 min and the signed-URL cache holds them for 55 min. A forced re-sign is a free cache hit
// until the cache entry expires, then fetches a fresh URL, so checking every 2 min keeps held URLs under ~57 min
// (a few minutes of margin for late timers and slow image requests).
export const RENEW_CHECK_MS = 2 * 60 * 1000;
// A cover that failed to sign is not retried by ordinary slice changes for this long (forced runs still try).
export const FAIL_BACKOFF_MS = 60 * 1000;

// Per-field merge: a failed (null) field never replaces a working value; undefined keeps the old one.
function merge(previous: Signed | undefined, result: Signed): Signed {
  const cover = result.cover || previous?.cover || null;
  const thumbnail = result.coverThumbnail || previous?.coverThumbnail || (result.coverThumbnail === undefined && previous?.coverThumbnail === undefined ? undefined : null);
  return thumbnail === undefined ? { cover } : { cover, coverThumbnail: thumbnail };
}

// Signs only the covers of the journeys being rendered. Until a cover is signed (or if signing fails) the
// journey keeps cover: null, so cards show their existing fallback art. One abort controller lives for the
// whole mount: a changing slice never cancels earlier runs, their results merge by coverPath. A normal run
// signs only paths not yet held or in flight; the whole slice is re-signed (cache hits, renewed URLs after
// expiry) on a retry change, when the list data refreshed (same ids, new objects) and every 4 minutes.
export function useSignedCovers<T extends ListJourney>(journeys: T[], retry = 0): T[] {
  const [signed, setSigned] = useState<ReadonlyMap<string, Signed>>(() => new Map());
  const held = useRef(signed);
  const pending = useRef(new Set<string>());
  const failedAt = useRef(new Map<string, number>());
  const controller = useRef<AbortController | null>(null);
  const seen = useRef(new Map<string, object>());
  const lastRetry = useRef(retry);
  const current = useRef(journeys);
  const run = useMemo(() => (list: ListJourney[], force: boolean) => {
    const abort = controller.current;
    if (!abort || abort.signal.aborted) return;
    const targets = list.filter(journey => journey.coverPath && !pending.current.has(journey.coverPath)
      && (force || (!held.current.get(journey.coverPath)?.cover && Date.now() - (failedAt.current.get(journey.coverPath) ?? -Infinity) >= FAIL_BACKOFF_MS)));
    if (!targets.length) return;
    const paths = targets.map(journey => journey.coverPath as string);
    paths.forEach(path => pending.current.add(path));
    void signCovers(targets, abort.signal).then(results => {
      if (abort.signal.aborted) return;
      const next = new Map(held.current);
      let changed = false;
      for (const result of results) {
        const path = result.coverPath;
        if (!path) continue;
        if (result.cover) failedAt.current.delete(path); else failedAt.current.set(path, Date.now());
        const previous = next.get(path);
        const merged = merge(previous, { cover: result.cover, ...(result.coverThumbnail !== undefined ? { coverThumbnail: result.coverThumbnail } : {}) });
        if (previous && previous.cover === merged.cover && previous.coverThumbnail === merged.coverThumbnail) continue;
        next.set(path, merged);
        changed = true;
      }
      if (changed) { held.current = next; setSigned(next); }
    }, () => { /* Cancelled or unavailable: cards keep their fallback art. */ })
      .finally(() => paths.forEach(path => pending.current.delete(path)));
  }, []);
  useEffect(() => {
    const own = new AbortController(), inFlight = pending.current;
    controller.current = own;
    const timer = setInterval(() => run(current.current, true), RENEW_CHECK_MS);
    // A remount (StrictMode/Fast Refresh) must not inherit paths whose run was just aborted.
    return () => { clearInterval(timer); own.abort(); inFlight.clear(); };
  }, [run]);
  useEffect(() => {
    current.current = journeys;
    const refreshed = journeys.some(journey => { const before = seen.current.get(journey.id); return before !== undefined && before !== journey; });
    journeys.forEach(journey => seen.current.set(journey.id, journey));
    const retried = lastRetry.current !== retry;
    lastRetry.current = retry;
    run(journeys, refreshed || retried);
  }, [journeys, retry, run]);
  return useMemo(() => journeys.map(journey => {
    if (!journey.coverPath) return journey;
    const entry = signed.get(journey.coverPath);
    if (!entry) return journey;
    const cached = reuse.get(journey);
    if (cached && cached.entry === entry) return cached.out as T;
    const out: T = { ...journey, cover: entry.cover, ...(entry.coverThumbnail !== undefined ? { coverThumbnail: entry.coverThumbnail } : {}) };
    reuse.set(journey, { entry, out });
    return out;
  }), [journeys, signed]);
}
