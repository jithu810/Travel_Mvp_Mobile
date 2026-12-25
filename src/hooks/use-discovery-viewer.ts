import { useEffect, useState } from 'react';
import { useSessionState } from './session-context';
import { useBlockedCreators } from './use-blocked-creators';
import { discoveryViewer } from '@/lib/discovery/model';

// Discovery holds viewer-specific lists while the session restores (and until the
// viewer's block list is known), but never indefinitely: after this limit the
// viewer is treated as signed out (fail-open).
export const discoveryViewerPendingLimit = 4000;

export function useDiscoveryViewer(): ReturnType<typeof discoveryViewer> & { blocked?: ReadonlySet<string> } {
  const auth = useSessionState();
  // Who the limit ran out for: a later wait, or another account, is held again.
  const [expired, setExpired] = useState<string | null>(null);
  const id = !auth.loading && !auth.error && auth.session ? auth.session.user.id : null;
  const blocked = useBlockedCreators(id);
  const waiting = auth.loading || Boolean(id && !blocked.ready);
  const waitingFor = id ?? '';
  if (!waiting && expired !== null) setExpired(null);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setExpired(waitingFor), discoveryViewerPendingLimit);
    return () => clearTimeout(timer);
  }, [waiting, waitingFor]);
  const timedOut = waiting && expired === waitingFor;
  // timedOut only matters while waiting; a restored session and a loaded list always win.
  const viewer = discoveryViewer(auth, timedOut);
  const pending = viewer.pending || Boolean(id && !blocked.ready && !timedOut);
  return blocked.ids.size ? { ...viewer, pending, blocked: blocked.ids } : { ...viewer, pending };
}
