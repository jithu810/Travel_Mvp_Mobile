import { isJourneyId, object } from '../discovery/model';
import type {
  ChatConversation, ChatCursor, ChatMessage, ChatMessagePage, ChatPage, ChatPeer, ChatPreview, ChatSendResult,
  ChatSignal, ChatState, ChatSummary, OutboxItem,
} from './types';

export const maxMessageLength = 2000;
const states: ChatState[] = ['active', 'request', 'pending', 'blocked', 'declined', 'none'];
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const uuid = (value: unknown): value is string => typeof value === 'string' && isJourneyId(value);
const date = (value: unknown): value is string => typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value));
const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;

// Same blank rule as the server: whitespace and invisible characters only = empty.
const invisible = new RegExp('^[\\u{9}-\\u{d}\\u{20}\\u{85}\\u{a0}\\u{ad}\\u{1680}\\u{180e}\\u{2000}-\\u{200f}\\u{2028}-\\u{202f}\\u{205f}-\\u{2064}\\u{2066}-\\u{2069}\\u{3000}\\u{feff}\\u{34f}\\u{61c}\\u{115f}-\\u{1160}\\u{3164}\\u{ffa0}\\u{2800}\\u{e0000}-\\u{e007f}]*$', 'u');
export function messageProblem(body: string): string | null {
  if (typeof body !== 'string' || invisible.test(body)) return 'Message is empty';
  if ([...body].length > maxMessageLength) return 'Message is too long';
  return null;
}

export function normalizeChatSummary(value: unknown): ChatSummary | null {
  const row = object(value);
  if (!row || !integer(row.unreadChats) || !integer(row.unreadMessages) || !integer(row.pendingRequests)) return null;
  return { unreadChats: row.unreadChats, unreadMessages: row.unreadMessages, pendingRequests: row.pendingRequests };
}

function normalizePeer(value: unknown): ChatPeer | null {
  const row = object(value);
  if (!row || typeof row.deleted !== 'boolean') return null;
  if (row.deleted) return row.id === null ? { id: null, username: null, displayName: 'Deleted traveler', avatar: null, deleted: true } : null;
  if (!uuid(row.id) || !(row.username === null || (typeof row.username === 'string' && /^[a-zA-Z0-9_]{3,30}$/.test(row.username)))
    || !text(row.displayName, 100) || !(row.avatar === null || text(row.avatar, 2048))) return null;
  let avatar = row.avatar as string | null;
  if (avatar && !avatar.startsWith('profile-avatars/' + row.id + '/') && !/^https:\/\/[^\s]+$/.test(avatar)) avatar = null;
  return { id: row.id, username: row.username as string | null, displayName: row.displayName.trim() || (row.username as string | null) || 'Traveler', avatar, deleted: false };
}

function normalizePreview(value: unknown): ChatPreview | null | undefined {
  if (value === null) return null;
  const row = object(value);
  if (!row || !integer(row.seq) || row.seq < 1 || typeof row.mine !== 'boolean' || !text(row.preview, 120) || !date(row.createdAt)) return undefined;
  return { seq: row.seq, mine: row.mine, preview: row.preview, createdAt: row.createdAt };
}

function normalizeConversation(value: unknown): ChatConversation | null {
  const row = object(value);
  if (!row || !uuid(row.id) || !states.includes(row.state as ChatState) || typeof row.canSend !== 'boolean'
    || !integer(row.lastSeq) || !(row.lastMessageAt === null || date(row.lastMessageAt)) || !integer(row.unreadCount)
    || !integer(row.lastReadSeq) || !(row.peerReadSeq === null || integer(row.peerReadSeq))) return null;
  const peer = normalizePeer(row.peer), lastMessage = normalizePreview(row.lastMessage);
  if (!peer || lastMessage === undefined) return null;
  return { id: row.id, peer, state: row.state as ChatState, canSend: row.canSend && !peer.deleted, lastSeq: row.lastSeq,
    lastMessageAt: row.lastMessageAt as string | null, unreadCount: row.unreadCount, lastReadSeq: row.lastReadSeq,
    peerReadSeq: row.peerReadSeq as number | null, lastMessage };
}

function normalizeCursor(value: unknown): ChatCursor | null | undefined {
  if (value === null) return null;
  const row = object(value);
  return row && date(row.time) && uuid(row.id) ? { time: row.time, id: row.id } : undefined;
}

export function normalizeChatPage(value: unknown): ChatPage | null {
  const row = object(value);
  if (!row || !Array.isArray(row.items) || row.items.length > 50) return null;
  const items = row.items.map(normalizeConversation), nextCursor = normalizeCursor(row.nextCursor), summary = normalizeChatSummary(row.summary);
  if (items.some(item => !item) || nextCursor === undefined || !summary || new Set(items.map(item => item?.id)).size !== items.length) return null;
  return { items: items as ChatConversation[], nextCursor, summary };
}

export function normalizeChatMessage(value: unknown): ChatMessage | null {
  const row = object(value);
  if (!row || !uuid(row.id) || !integer(row.seq) || row.seq < 1 || typeof row.mine !== 'boolean' || typeof row.body !== 'string'
    || [...row.body].length > maxMessageLength || !date(row.createdAt)) return null;
  const senderDeleted = row.senderDeleted === true;
  // clientMsgId is only ever returned for my own messages.
  const clientMsgId = row.mine && uuid(row.clientMsgId) ? row.clientMsgId : null;
  return { id: row.id, seq: row.seq, mine: row.mine, senderDeleted, body: row.body, createdAt: row.createdAt, clientMsgId };
}

export function normalizeChatMessagePage(value: unknown, conversationId: string): ChatMessagePage | null {
  const row = object(value);
  if (!row || row.conversationId !== conversationId || !states.includes(row.state as ChatState) || !Array.isArray(row.items)
    || row.items.length > 100 || typeof row.hasMore !== 'boolean' || !integer(row.lastSeq) || !integer(row.lastReadSeq)
    || !(row.peerReadSeq === null || integer(row.peerReadSeq))) return null;
  const items = row.items.map(normalizeChatMessage);
  if (items.some(item => !item)) return null;
  const sorted = (items as ChatMessage[]).every((item, index, all) => index === 0 || all[index - 1].seq < item.seq);
  if (!sorted) return null;
  return { conversationId, state: row.state as ChatState, items: items as ChatMessage[], hasMore: row.hasMore,
    lastSeq: row.lastSeq, lastReadSeq: row.lastReadSeq, peerReadSeq: row.peerReadSeq as number | null };
}

export function normalizeSendResult(value: unknown, clientMsgId: string): ChatSendResult | null {
  const row = object(value), message = normalizeChatMessage({ ...object(row?.message), senderDeleted: false });
  if (!row || !uuid(row.conversationId) || !states.includes(row.state as ChatState) || typeof row.replayed !== 'boolean'
    || !message || !message.mine || message.clientMsgId !== clientMsgId) return null;
  return { conversationId: row.conversationId, state: row.state as ChatState, replayed: row.replayed, message };
}

// Realtime payloads carry ids and a sequence number only.
export function normalizeChatSignal(event: unknown, payload: unknown): ChatSignal | null {
  const row = object(payload);
  if (!['chat.message', 'chat.read', 'chat.state'].includes(event as string) || !row || !uuid(row.conversationId) || !integer(row.seq)) return null;
  return { event: event as ChatSignal['event'], conversationId: row.conversationId, seq: row.seq };
}

// ---- Outbox (pure helpers; storage lives in outbox-store.ts) ----

export function outboxItem(target: { conversationId: string } | { targetId: string }, body: string, clientMsgId: string, now: Date): OutboxItem {
  return { ...target, clientMsgId, body, createdAt: now.toISOString(), status: 'queued', attempts: 0, error: null } as OutboxItem;
}

// Server rows win: once a stored message with my clientMsgId arrives, its outbox entry is done.
export function settleOutbox(outbox: OutboxItem[], server: ChatMessage[]): OutboxItem[] {
  const confirmed = new Set(server.filter(m => m.mine && m.clientMsgId).map(m => m.clientMsgId));
  return outbox.filter(item => !confirmed.has(item.clientMsgId));
}

export type DisplayMessage = (ChatMessage & { local: false }) | { local: true; key: string; body: string; createdAt: string; status: OutboxItem['status']; error: string | null };

// Server history first (ordered by seq), then my unsent messages in the order I wrote them.
export function displayMessages(server: ChatMessage[], outbox: OutboxItem[], conversationId: string | null): DisplayMessage[] {
  const pending = settleOutbox(outbox, server)
    .filter(item => item.conversationId === conversationId || (conversationId === null && 'targetId' in item))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return [
    ...server.map(message => ({ ...message, local: false as const })),
    ...pending.map(item => ({ local: true as const, key: item.clientMsgId, body: item.body, createdAt: item.createdAt, status: item.status, error: item.error })),
  ];
}

// A send that never got an answer is retried with the same clientMsgId (the server replays it).
export const retryable = (item: OutboxItem) => item.status !== 'sending' && item.attempts < 5;
