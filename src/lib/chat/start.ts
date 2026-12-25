import { isJourneyId } from '../discovery/model';
import type { ChatConversation, ChatCursor, ChatPort } from './types';

// Starting a chat from someone's profile: reuse an existing conversation with them when there is one.
// There is no "find by person" RPC, so this pages the two folders (capped). v1 limit: a very old chat
// beyond the cap opens as a new chat; the server still keeps one conversation per pair.
export async function findChatWithPeer(port: Pick<ChatPort, 'list'>, peerId: string, signal: AbortSignal, maxPages = 3): Promise<ChatConversation | null> {
  if (!isJourneyId(peerId)) return null;
  for (const folder of ['chats', 'requests'] as const) {
    let cursor: ChatCursor | null = null;
    for (let page = 0; page < maxPages; page++) {
      const result = await port.list(folder, cursor, signal);
      const hit = result.items.find(item => item.peer.id === peerId);
      if (hit) return hit;
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }
  }
  return null;
}

// The conversation behind a chat screen, to learn who it is with (same bounded pages).
export async function findChatById(port: Pick<ChatPort, 'list'>, conversationId: string, signal: AbortSignal, maxPages = 3): Promise<ChatConversation | null> {
  for (const folder of ['chats', 'requests'] as const) {
    let cursor: ChatCursor | null = null;
    for (let page = 0; page < maxPages; page++) {
      const result = await port.list(folder, cursor, signal);
      const hit = result.items.find(item => item.id === conversationId);
      if (hit) return hit;
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }
  }
  return null;
}

// Text placed in the composer by "Send in chat": the title, then the public link on its own line
// (the chat screen turns that link into a postcard). The person still taps Send.
export function journeyShareDraft(title: string, url: string | null): string | null {
  if (!url) return null;
  const name = title.replace(/\s+/g, ' ').trim().slice(0, 120);
  return (name ? name + '\n' : '') + url;
}
