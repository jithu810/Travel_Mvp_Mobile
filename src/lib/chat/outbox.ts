import { isJourneyId } from '../discovery/model';
import { messageProblem } from './model';
import type { ChatMessage, ChatPort, OutboxItem } from './types';

type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>; removeItem(key: string): Promise<void> };
const keyFor = (userId: string) => 'chat-outbox:v1:' + userId;
const maxItems = 200;

function valid(item: unknown): item is OutboxItem {
  const row = item as OutboxItem | null;
  if (!row || typeof row !== 'object' || !isJourneyId(row.clientMsgId) || messageProblem(row.body) !== null) return false;
  const target = ('conversationId' in row && isJourneyId(String(row.conversationId))) !== ('targetId' in row && isJourneyId(String(row.targetId)));
  return target && ['queued', 'sending', 'failed'].includes(row.status) && Number.isSafeInteger(row.attempts) && typeof row.createdAt === 'string';
}

// Persistence for the outbox. A corrupt or foreign entry is dropped, never sent.
export function createOutboxStore(storage: Storage) {
  async function read(userId: string): Promise<OutboxItem[]> {
    if (!isJourneyId(userId)) return [];
    try {
      const parsed = JSON.parse((await storage.getItem(keyFor(userId))) ?? '[]');
      // After an app restart nothing is in flight any more.
      return Array.isArray(parsed) ? parsed.filter(valid).map(item => item.status === 'sending' ? { ...item, status: 'queued' as const } : item) : [];
    } catch { return []; }
  }
  async function write(userId: string, items: OutboxItem[]) {
    if (!isJourneyId(userId)) return;
    if (!items.length) { await storage.removeItem(keyFor(userId)); return; }
    await storage.setItem(keyFor(userId), JSON.stringify(items.slice(-maxItems)));
  }
  return { read, write, clearUser: (userId: string) => storage.removeItem(keyFor(userId)) };
}

export type OutboxStore = ReturnType<typeof createOutboxStore>;

// Sends queued items one by one with their own clientMsgId. A lost answer is safe to retry:
// the server replays the same message instead of storing a second one.
export function createOutboxSender(port: Pick<ChatPort, 'mutate'>, store: OutboxStore, userId: string,
  onChange: (items: OutboxItem[]) => void, onSent: (conversationId: string, clientMsgId: string, message: ChatMessage) => void) {
  let items: OutboxItem[] = [], running = false, loaded = false, stopped = false;
  const controller = new AbortController();
  const publish = async () => { onChange(items); await store.write(userId, items); };
  async function load() { if (!loaded) { items = [...await store.read(userId), ...items]; loaded = true; onChange(items); } }
  async function flush() {
    if (running || stopped) return;
    running = true;
    try {
      await load();
      for (const item of [...items]) {
        if (stopped) break;
        if (item.status === 'failed' || item.attempts >= 5) continue;
        items = items.map(i => i.clientMsgId === item.clientMsgId ? { ...i, status: 'sending', attempts: i.attempts + 1, error: null } : i);
        await publish();
        const target = 'conversationId' in item && item.conversationId ? { conversationId: item.conversationId } : { targetId: item.targetId! };
        try {
          const result = await port.mutate({ action: 'send', ...target, clientMsgId: item.clientMsgId, body: item.body }, controller.signal);
          if (result.kind !== 'send') throw new Error('Not sent yet. It will retry.');
          // Hand the stored message over first, so the screen never shows a gap between the two copies.
          onSent(result.value.conversationId, item.clientMsgId, result.value.message);
          items = items.filter(i => i.clientMsgId !== item.clientMsgId);
          await publish();
        } catch (reason) {
          const message = reason instanceof Error ? reason.message : 'Not sent yet. It will retry.';
          // Server said no (empty, blocked by me, rate limit…): stop and show it. Lost answer: keep for retry.
          const final = message !== 'Not sent yet. It will retry.' && message !== 'Chat request cancelled. Please retry.';
          items = items.map(i => i.clientMsgId === item.clientMsgId ? { ...i, status: final ? 'failed' : 'queued', error: message } : i);
          await publish();
          if (!final) break; // offline: keep order, try again on the next flush
        }
      }
    } finally { running = false; }
  }
  return {
    load,
    async add(item: OutboxItem) { await load(); items = [...items.filter(i => i.clientMsgId !== item.clientMsgId), item]; await publish(); void flush(); },
    // Retry after a failure the user chose to resend (same clientMsgId).
    async retry(clientMsgId: string) { items = items.map(i => i.clientMsgId === clientMsgId ? { ...i, status: 'queued', attempts: 0, error: null } : i); await publish(); void flush(); },
    async discard(clientMsgId: string) { items = items.filter(i => i.clientMsgId !== clientMsgId); await publish(); },
    flush,
    stop() { stopped = true; controller.abort(); },
  };
}
