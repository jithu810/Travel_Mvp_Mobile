import type { ConnectionCollection, ConnectionCommand, ConnectionItem, ConnectionPage, ConnectionPort, ConnectionSummary, InboxItem } from './types';

export type ConnectionSnapshot = {
  summary: ConnectionSummary | null;
  loading: boolean;
  busy: ConnectionCommand['action'] | null;
  error: string | null;
  message: string | null;
  uncertain: boolean;
  collection: ConnectionCollection | null;
  items: InboxItem[];
  nextCursor: string | null;
  listLoading: boolean;
  listError: string | null;
};

const unavailable = 'Connections are not available in this build yet.';
function failure(reason: unknown, fallback: string) {
  return reason instanceof Error && reason.message === unavailable ? unavailable : fallback;
}
function validSummary(value: ConnectionSummary, targetId: string) {
  return value?.targetId === targetId && ['none', 'incoming', 'outgoing', 'friends'].includes(value.friendStatus)
    && typeof value.following === 'boolean'
    && [value.followRevision, value.friendsCount, value.followingCount, value.unreadCount].every(n => Number.isSafeInteger(n) && n >= 0)
    && (value.requestId === null || typeof value.requestId === 'string')
    && (value.requestRevision === null || (Number.isSafeInteger(value.requestRevision) && value.requestRevision >= 0));
}
function matchesResult(summary: ConnectionSummary, command: ConnectionCommand) {
  if (command.action === 'follow') return summary.following === command.enabled;
  if (command.action === 'request') return summary.friendStatus === 'outgoing' && summary.requestId === command.requestId;
  if (command.action === 'accept') return summary.friendStatus === 'friends' && summary.requestId === command.requestId;
  if (command.action === 'decline' || command.action === 'cancel' || command.action === 'remove') return summary.friendStatus === 'none';
  return true;
}

export const SEEN_MS = 1500;
/** Finds the unread rows that stayed on screen long enough and hands them over to be saved, at most 50 at a time. */
export function createSeenTracker(dwellMs = SEEN_MS) {
  let active = false, ready = false, unread = new Set<string>(), save: (ids: string[]) => void = () => {};
  // What each viewability rule reports as on screen now.
  const views = new Map<number, Set<string>>();
  // Rows that came on screen together share a timer, and so one save.
  const groups = new Set<{ ids: Set<string>; timer?: ReturnType<typeof setTimeout> }>();
  // Seen and waiting for the list to be ready; handed over, so a failed save is not repeated until a reload.
  const seen = new Set<string>(), sent = new Set<string>();
  const counts = (id: string) => active && unread.has(id) && [...views.values()].some(ids => ids.has(id));
  function flush() {
    if (!active || !ready) return;
    const ids = [...seen].filter(id => unread.has(id));
    ids.forEach(id => { seen.delete(id); sent.add(id); });
    for (let start = 0; start < ids.length; start += 50) save(ids.slice(start, start + 50));
  }
  function watch() {
    const timed = new Set<string>();
    groups.forEach(group => {
      group.ids.forEach(id => { if (counts(id)) timed.add(id); else group.ids.delete(id); });
      if (!group.ids.size) { clearTimeout(group.timer); groups.delete(group); }
    });
    const ids = new Set([...views.values()].flatMap(view => [...view]).filter(id => counts(id) && !timed.has(id) && !seen.has(id) && !sent.has(id)));
    if (ids.size) {
      const group: { ids: Set<string>; timer?: ReturnType<typeof setTimeout> } = { ids };
      group.timer = setTimeout(() => { groups.delete(group); group.ids.forEach(id => seen.add(id)); flush(); }, dwellMs);
      groups.add(group);
    }
    flush();
  }
  const forget = () => { seen.clear(); sent.clear(); };
  return {
    /** False while the screen is not focused or the app is not in front. */
    setActive(value: boolean) { active = value; if (!value) forget(); watch(); },
    /** `loaded` is false while the list is empty, so the next rows are a new load. */
    update(list: { loaded: boolean; ready: boolean; unread: string[]; save: (ids: string[]) => void }) {
      ready = list.ready; unread = new Set(list.unread); save = list.save;
      if (!list.loaded) forget();
      watch();
    },
    visible(rule: number, ids: string[]) { views.set(rule, new Set(ids)); watch(); },
  };
}

// Every operation belongs to one focused session/target. No optimistic relationship
// state is published (only "mark as read" shows at once), and a timed-out mutation can only be reconciled by a read.
export function createConnectionsController(port: ConnectionPort | null, targetId: string, viewerId: string | null, uuid: () => string, timeoutMs = 15000) {
  let snapshot: ConnectionSnapshot = { summary: null, loading: false, busy: null, error: null, message: null, uncertain: false,
    collection: null, items: [], nextCursor: null, listLoading: false, listError: null };
  const listeners = new Set<() => void>(), pending = new Set<AbortController>();
  let active = false, disposed = false, generation = 0, listVersion = 0;
  let listCancel: AbortController | null = null;
  // Notifications marked read here: shown as read at once, also when the list reloads before the server has answered.
  const marked = new Map<string, string>(), unsent = new Set<string>();
  let readQueue: Promise<unknown> = Promise.resolve();
  const publish = (update: Partial<ConnectionSnapshot>) => {
    if (disposed) return;
    snapshot = { ...snapshot, ...update };
    listeners.forEach(listener => listener());
  };
  function invalidate() {
    generation++; listVersion++;
    pending.forEach(controller => controller.abort());
    pending.clear();
  }
  async function request<T>(operation: (signal: AbortSignal) => Promise<T>, list = false): Promise<T> {
    const controller = new AbortController(); pending.add(controller);
    if (list) { listCancel?.abort(); listCancel = controller; }
    let rejectAbort: (() => void) | undefined;
    const cancelled = new Promise<never>((_resolve, reject) => {
      rejectAbort = () => reject(new Error('Connection request cancelled.'));
      controller.signal.addEventListener('abort', rejectAbort, { once: true });
    });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try { return await Promise.race([operation(controller.signal), cancelled]); }
    finally {
      clearTimeout(timer); pending.delete(controller);
      if (listCancel === controller) listCancel = null;
      if (rejectAbort) controller.signal.removeEventListener('abort', rejectAbort);
      controller.abort();
    }
  }
  const current = (version: number) => active && !disposed && generation === version;
  async function loadCollection(collection: ConnectionCollection, more = false) {
    if (!active || !port || snapshot.busy || snapshot.listLoading || !snapshot.summary || targetId !== viewerId) return;
    const cursor = more ? snapshot.nextCursor : null;
    if (more && (!cursor || snapshot.collection !== collection)) return;
    const version = generation, list = ++listVersion;
    const previous = more ? snapshot.items : [];
    publish({ collection, items: previous, nextCursor: null, listLoading: true, listError: null });
    try {
      const page: ConnectionPage = await request(signal => port.list(collection, cursor, signal), true);
      if (!current(version) || list !== listVersion || snapshot.collection !== collection) return;
      if (!Array.isArray(page.items) || (page.nextCursor !== null && typeof page.nextCursor !== 'string')) throw new Error('Invalid collection.');
      const items = new Map(previous.map(item => [item.id, item]));
      page.items.forEach(item => { const readAt = item.readAt ?? marked.get(item.id); items.set(item.id, readAt ? { ...item, readAt } : item); });
      publish({ items: [...items.values()], nextCursor: page.nextCursor, listLoading: false });
      if (pendingRefresh) { pendingRefresh = false; void refresh(); }
    } catch (reason) {
      if (current(version) && list === listVersion && snapshot.collection === collection)
        publish({ items: previous, nextCursor: cursor, listLoading: false, listError: failure(reason, 'Couldn’t load this collection. Retry to check it again.') });
    }
  }
  // A push arrived while the list is open: read it again in place, without a loading state.
  // Older pages already loaded stay, and a failure changes nothing.
  let quiet = 0, saves = 0;
  // One reload waiting for the list to finish; a count read while a save was still unanswered is only an estimate.
  let pendingRefresh = false, estimated = false;
  const occupied = () => snapshot.loading || snapshot.listLoading || !!snapshot.busy;
  async function refresh(): Promise<void> {
    if (!active || !port || targetId !== viewerId || snapshot.collection !== 'inbox') return;
    if (occupied()) { pendingRefresh = true; return; }
    if (!snapshot.summary || snapshot.uncertain) return;
    const version = generation, list = listVersion, own = ++quiet, savesBefore = saves;
    try {
      const [summary, page] = await Promise.all([request(signal => port.read(signal)), request(signal => port.list('inbox', null, signal))]);
      if (!active || own !== quiet) return;
      // Anything the user started meanwhile wins.
      if (occupied()) { pendingRefresh = true; return; }
      if (!current(version)) return;
      // The list was loaded further meanwhile: read once more.
      if (list !== listVersion) return refresh();
      // A save finished meanwhile: this count may be from before it.
      if (saves !== savesBefore) return refresh();
      if (!validSummary(summary, targetId) || !Array.isArray(page.items) || (page.nextCursor !== null && typeof page.nextCursor !== 'string')) return;
      const items: InboxItem[] = page.items.map(item => { const readAt = item.readAt ?? marked.get(item.id); return readAt ? { ...item, readAt } : item; });
      const last = items[items.length - 1], at = last ? snapshot.items.findIndex(item => item.id === last.id) : -1;
      const older = page.nextCursor !== null && at >= 0 ? snapshot.items.slice(at + 1).filter(item => !items.some(fresh => fresh.id === item.id)) : [];
      if (unsent.size) estimated = true;
      publish({ summary: { ...summary, unreadCount: Math.max(0, summary.unreadCount - unsent.size) },
        items: [...items, ...older], nextCursor: older.length ? snapshot.nextCursor : page.nextCursor, listError: null });
    } catch { /* The list stays as it is. */ }
  }
  async function load() {
    if (!active || !port || snapshot.busy || snapshot.loading) return;
    invalidate(); const version = generation;
    publish({ summary: null, loading: true, error: null, message: null, listLoading: false, items: [], nextCursor: null, listError: null });
    try {
      const summary = await request(signal => port.read(signal));
      if (!current(version)) return;
      if (!validSummary(summary, targetId)) throw new Error('Invalid connection state.');
      // As in refresh: this count may still include notifications whose save is on its way.
      if (unsent.size) estimated = true;
      publish({ summary: { ...summary, unreadCount: Math.max(0, summary.unreadCount - unsent.size) }, loading: false, uncertain: false });
      if (snapshot.collection) void loadCollection(snapshot.collection);
    } catch (reason) {
      if (current(version)) publish({ summary: null, loading: false, error: failure(reason, 'Couldn’t check connections. Retry before making changes.') });
    }
  }
  function allowed(peerId: string, command: ConnectionCommand) {
    const summary = snapshot.summary;
    if (!summary || !viewerId || (peerId === viewerId && command.action !== 'read')) return false;
    if (command.action === 'read') return peerId === viewerId && targetId === viewerId && command.notificationIds.length > 0
      && command.notificationIds.every(id => snapshot.collection === 'inbox' && snapshot.items.some(item => item.id === id && item.readAt === null));
    if (peerId === targetId) {
      if (command.action === 'request') return summary.friendStatus === 'none';
      if (command.action === 'follow') return command.expectedRevision === summary.followRevision && command.enabled !== summary.following;
      if (command.action === 'remove') return summary.friendStatus === 'friends' && command.requestId === summary.requestId;
      return command.requestId === summary.requestId && command.expectedRevision === summary.requestRevision
        && (command.action === 'cancel' ? summary.friendStatus === 'outgoing' : summary.friendStatus === 'incoming');
    }
    if (targetId !== viewerId || snapshot.listLoading || snapshot.listError) return false;
    const item = snapshot.items.find((row): row is ConnectionItem => row.person !== null && row.person.id === peerId && (command.action === 'follow' || row.requestId === command.requestId));
    if (!item) return false;
    if (command.action === 'follow') return snapshot.collection === 'following' && !command.enabled && command.expectedRevision === item.revision;
    if (command.action === 'remove') return snapshot.collection === 'friends' && item.status === 'accepted';
    if (command.action === 'request') return false;
    return item.status === 'pending' && item.revision === command.expectedRevision
      && (command.action === 'cancel' ? snapshot.collection === 'outgoing' : snapshot.collection === 'incoming' || (snapshot.collection === 'inbox' && item.kind === 'friend_request'));
  }
  // Harmless to repeat and easy to undo, so the list and count change first and the save follows.
  // Saves run one after another and are not cancelled when the screen closes; the port keeps its own deadline and account check.
  function markRead(command: Extract<ConnectionCommand, { action: 'read' }>) {
    const ids = [...new Set(command.notificationIds)], now = new Date().toISOString();
    const show = (readAt: string | null, change: number) => publish({
      items: snapshot.items.map(item => ids.includes(item.id) ? { ...item, readAt } : item),
      summary: snapshot.summary && { ...snapshot.summary, unreadCount: Math.max(0, snapshot.summary.unreadCount + change) } });
    ids.forEach(id => { marked.set(id, now); unsent.add(id); });
    show(now, -ids.length);
    const save = readQueue.then(async () => {
      try {
        const result = await port!.write(viewerId!, { action: 'read', notificationIds: ids }, new AbortController().signal);
        if (!validSummary(result, viewerId!)) throw new Error('Invalid update.');
        saves++;
        ids.forEach(id => unsent.delete(id));
        // A reload overlapped the save, so either count may miss something: read once more after the last save.
        if (estimated) { if (!unsent.size) { estimated = false; await refresh(); } }
        // The server's count still includes the ones waiting behind this save.
        else if (active && snapshot.summary) publish({ summary: { ...snapshot.summary, unreadCount: Math.max(0, result.unreadCount - unsent.size), unreadPartial: undefined } });
        return true;
      } catch {
        saves++;
        ids.forEach(id => { unsent.delete(id); marked.delete(id); });
        // Silent: the rows are saved as they are seen, so nobody asked for this.
        if (active) show(null, ids.length);
      }
    });
    readQueue = save;
    return save;
  }
  async function act(peerId: string, command: ConnectionCommand) {
    if (!active || !port || snapshot.busy || snapshot.loading || snapshot.uncertain || !allowed(peerId, command)) return;
    if (command.action === 'read') return markRead(command);
    invalidate(); const version = generation;
    publish({ busy: command.action, error: null, message: null, listLoading: false });
    try {
      const peer = await request(signal => port.write(peerId, command, signal));
      if (!current(version)) return;
      if (!validSummary(peer, peerId)) throw new Error('Invalid update.');
      // The server may answer a request, accept or follow successfully without changing anything:
      // show the state it returned, with no message either way.
      const applied = matchesResult(peer, command);
      if (!applied && !(command.action === 'request' || command.action === 'accept' || (command.action === 'follow' && command.enabled))) throw new Error('Invalid update.');
      const root = peerId === targetId ? peer : await request(signal => port.read(signal));
      if (!current(version)) return;
      if (!validSummary(root, targetId)) throw new Error('Invalid connection state.');
      publish({ summary: root, busy: null, uncertain: false, message: applied ? 'Connection updated.' : null });
      if (snapshot.collection) void loadCollection(snapshot.collection);
      return true;
    } catch (reason) {
      if (current(version)) publish({ summary: null, busy: null, uncertain: true, items: [], nextCursor: null,
        error: failure(reason, 'The update couldn’t be confirmed. It may have reached the server. Retry to check the current state before changing it again.') });
    }
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    resume() { if (disposed) return; active = true; void load(); },
    suspend() {
      active = false; invalidate(); pendingRefresh = false; estimated = false;
      publish({ summary: null, items: [], nextCursor: null, loading: false, busy: null, listLoading: false, message: null });
    },
    dispose() { active = false; invalidate(); disposed = true; listeners.clear(); },
    load,
    refresh,
    select(collection: ConnectionCollection) {
      if (snapshot.busy || targetId !== viewerId) return;
      // Invalidate collection completion without cancelling an independent summary read.
      listVersion++; listCancel?.abort(); publish({ collection, items: [], nextCursor: null, listLoading: false, listError: null });
      void loadCollection(collection);
    },
    close() { listVersion++; listCancel?.abort(); publish({ collection: null, items: [], nextCursor: null, listLoading: false, listError: null }); },
    more() { if (snapshot.collection) void loadCollection(snapshot.collection, true); },
    retryList() { if (snapshot.collection) void loadCollection(snapshot.collection); },
    act,
    requestFriend() {
      if (!active || snapshot.busy || snapshot.loading || snapshot.uncertain || !snapshot.summary || snapshot.summary.friendStatus !== 'none' || viewerId === targetId) return;
      return act(targetId, { action: 'request', requestId: uuid() });
    },
  };
}
