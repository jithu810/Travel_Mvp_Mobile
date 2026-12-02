// Chat v1 client contract. Mirrors the live RPCs (get_chat_summary, list_chat_conversations,
// list_chat_messages, mutate_chat) and the Realtime signals (ids + seq only, never message text).

export type ChatFolder = 'chats' | 'requests';
// 'request' = someone asked me; 'pending' = I asked and wait; 'declined' only comes back from a decline.
export type ChatState = 'active' | 'request' | 'pending' | 'blocked' | 'declined' | 'none';

export type ChatPeer = { id: string | null; username: string | null; displayName: string; avatar: string | null; deleted: boolean };
export type ChatSummary = { unreadChats: number; unreadMessages: number; pendingRequests: number };
export type ChatPreview = { seq: number; mine: boolean; preview: string; createdAt: string };
export type ChatConversation = {
  id: string; peer: ChatPeer; state: ChatState; canSend: boolean; lastSeq: number; lastMessageAt: string | null;
  unreadCount: number; lastReadSeq: number; peerReadSeq: number | null; lastMessage: ChatPreview | null;
};
export type ChatCursor = { time: string; id: string };
export type ChatPage = { items: ChatConversation[]; nextCursor: ChatCursor | null; summary: ChatSummary };

export type ChatMessage = {
  id: string; seq: number; mine: boolean; senderDeleted: boolean; body: string; createdAt: string; clientMsgId: string | null;
};
export type ChatMessagePage = {
  conversationId: string; state: ChatState; items: ChatMessage[]; hasMore: boolean;
  lastSeq: number; lastReadSeq: number; peerReadSeq: number | null;
};
export type ChatPageRequest = { before?: number | null; after?: number | null; limit?: number };

export type ChatReportReason = 'spam' | 'harassment' | 'inappropriate' | 'other';
// A first message to someone uses targetId; everything inside a chat uses conversationId.
export type ChatTarget = { conversationId: string; targetId?: never } | { targetId: string; conversationId?: never };
export type ChatCommand =
  | (ChatTarget & { action: 'send'; clientMsgId: string; body: string })
  | { action: 'accept' | 'decline'; conversationId: string }
  | { action: 'read'; conversationId: string; upToSeq: number }
  | (ChatTarget & { action: 'block' | 'unblock' })
  | { action: 'report'; conversationId: string; reason: ChatReportReason; details?: string | null; messageIds?: string[] };

export type ChatSendResult = { conversationId: string; state: ChatState; replayed: boolean; message: ChatMessage };
export type ChatMutationResult =
  | { kind: 'send'; value: ChatSendResult }
  | { kind: 'state'; conversationId: string | null; state: ChatState }
  | { kind: 'read'; conversationId: string; lastReadSeq: number; lastSeq: number }
  | { kind: 'report'; conversationId: string };

export type ChatPort = {
  summary(signal: AbortSignal): Promise<ChatSummary>;
  list(folder: ChatFolder, cursor: ChatCursor | null, signal: AbortSignal): Promise<ChatPage>;
  messages(conversationId: string, page: ChatPageRequest, signal: AbortSignal): Promise<ChatMessagePage>;
  mutate(command: ChatCommand, signal: AbortSignal): Promise<ChatMutationResult>;
};

export type ChatSignalEvent = 'chat.message' | 'chat.read' | 'chat.state';
export type ChatSignal = { event: ChatSignalEvent; conversationId: string; seq: number };
export type ChatChannelStatus = 'connecting' | 'live' | 'offline';

// Unsent messages kept on this phone only, keyed by clientMsgId so a retry is never a second message.
export type OutboxStatus = 'queued' | 'sending' | 'failed';
export type OutboxItem = ChatTarget & {
  clientMsgId: string; body: string; createdAt: string; status: OutboxStatus; attempts: number; error: string | null;
};
