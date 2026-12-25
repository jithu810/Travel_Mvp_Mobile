import { supabase } from '../supabase/client';
import { isJourneyId } from '../discovery/model';
import { messageProblem, normalizeChatMessagePage, normalizeChatPage, normalizeChatSummary, normalizeSendResult } from './model';
import type { ChatCommand, ChatCursor, ChatFolder, ChatMutationResult, ChatPort, ChatState } from './types';

const unavailable = 'Chat is not available in this build yet.';
const signIn = 'Sign in to use chat.';
const loadFailed = 'Couldn’t load chats. Please retry.';
const unconfirmed = 'Not sent yet. It will retry.';
const blockBusy = 'Couldn’t confirm that. Please retry.';
const states: ChatState[] = ['active', 'request', 'pending', 'blocked', 'declined', 'none'];
// Fixed server texts that are safe to show as-is (they never contain message text).
const serverMessages = ['Message is empty', 'Message is too long', 'Unblock to send a message', 'Cannot message yourself',
  'Cannot decline this chat', 'Chat unavailable', 'Message ID conflict', 'Message unavailable', 'Too many messages. Please slow down.',
  'Too many messages. Please try later.', 'Too many requests. Please try later.', 'Too many reports. Please try later.',
  'Wait for a reply before sending more messages.', 'Details are too long'];
const safeMessages = [unavailable, signIn, loadFailed, unconfirmed, 'Chat request cancelled. Please retry.', 'Invalid chat action.',
  'Couldn’t verify chat. Please retry.', blockBusy, ...serverMessages];

function validCommand(command: ChatCommand) {
  const target = 'targetId' in command && command.targetId !== undefined ? isJourneyId(command.targetId) && !('conversationId' in command && command.conversationId)
    : isJourneyId((command as { conversationId?: string }).conversationId ?? '');
  switch (command.action) {
    case 'send': return target && isJourneyId(command.clientMsgId) && messageProblem(command.body) === null;
    case 'block': case 'unblock': return target;
    case 'accept': case 'decline': return isJourneyId(command.conversationId);
    case 'read': return isJourneyId(command.conversationId) && Number.isSafeInteger(command.upToSeq) && command.upToSeq >= 0;
    case 'report': return isJourneyId(command.conversationId) && ['spam', 'harassment', 'inappropriate', 'other'].includes(command.reason)
      && (command.details == null || (typeof command.details === 'string' && command.details.length <= 500))
      && (command.messageIds === undefined || (command.messageIds.length <= 20 && command.messageIds.every(isJourneyId)));
    default: return false;
  }
}

// Bound to one signed-in user. Message text is never logged here.
export function chatPort(userId: string): ChatPort {
  const client = supabase;
  if (!client || !isJourneyId(userId)) throw new Error(signIn);
  async function request<T>(signal: AbortSignal, write: boolean, operation: (inner: AbortSignal) => Promise<T>) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    // A different account signing in mid-request cancels it.
    const { data: { subscription } } = client!.auth.onAuthStateChange((_event, session) => { if (session?.user.id !== userId) cancel(); });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let rejectAbort: (() => void) | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      rejectAbort = () => reject(new Error(write ? unconfirmed : 'Chat request cancelled. Please retry.'));
      controller.signal.addEventListener('abort', rejectAbort, { once: true });
      timer = setTimeout(cancel, 15000);
      if (controller.signal.aborted) rejectAbort();
    });
    const check = () => { if (controller.signal.aborted) throw new Error('Chat request cancelled. Please retry.'); };
    async function verify() {
      check();
      const { data, error } = await client!.auth.getUser();
      check();
      if (error || data.user?.id !== userId) throw new Error(signIn);
    }
    try {
      return await Promise.race([(async () => { await verify(); const result = await operation(controller.signal); check(); return result; })(), deadline]);
    } catch (reason) {
      const message = reason instanceof Error && safeMessages.includes(reason.message) ? reason.message : write ? unconfirmed : loadFailed;
      throw new Error(message);
    } finally {
      clearTimeout(timer); subscription.unsubscribe(); signal.removeEventListener('abort', cancel);
      if (rejectAbort) controller.signal.removeEventListener('abort', rejectAbort);
      cancel();
    }
  }
  async function rpc(name: string, args: Record<string, unknown>, signal: AbortSignal, write: boolean) {
    const call = () => client!.rpc(name, args).abortSignal(signal);
    let { data, error } = await call();
    // A block can lose a database lock race (deadlock or lock timeout): try once more.
    const busy = () => args.action === 'block' && (error?.code === '40P01' || error?.code === '55P03');
    if (busy() && !signal.aborted) ({ data, error } = await call());
    if (error) {
      if (busy()) throw new Error(blockBusy);
      if (error.code === 'PGRST202' || error.code === '42883') throw new Error(unavailable);
      if (error.code === '28000') throw new Error(signIn);
      if (serverMessages.includes(error.message)) throw new Error(error.message);
      throw new Error(write ? unconfirmed : loadFailed);
    }
    return data;
  }
  const state = (value: unknown): ChatState | null => states.includes(value as ChatState) ? value as ChatState : null;
  return {
    summary: signal => request(signal, false, async inner => {
      const value = normalizeChatSummary(await rpc('get_chat_summary', {}, inner, false));
      if (!value) throw new Error('Couldn’t verify chat. Please retry.');
      return value;
    }),
    list: (folder: ChatFolder, cursor: ChatCursor | null, signal) => request(signal, false, async inner => {
      if (folder !== 'chats' && folder !== 'requests') throw new Error('Invalid chat action.');
      const page = normalizeChatPage(await rpc('list_chat_conversations', { folder, cursor: cursor ? JSON.stringify(cursor) : null, page_limit: 30 }, inner, false));
      if (!page) throw new Error('Couldn’t verify chat. Please retry.');
      return page;
    }),
    messages: (conversationId, page, signal) => request(signal, false, async inner => {
      const before = page.before ?? null, after = page.after ?? null;
      if (!isJourneyId(conversationId) || (before !== null && after !== null)) throw new Error('Invalid chat action.');
      const value = normalizeChatMessagePage(await rpc('list_chat_messages', { conversation_id: conversationId, before_seq: before, after_seq: after,
        page_limit: Math.min(Math.max(page.limit ?? 30, 1), 100) }, inner, false), conversationId);
      if (!value) throw new Error('Couldn’t verify chat. Please retry.');
      return value;
    }),
    mutate: (command, signal) => request(signal, true, async inner => {
      if (!validCommand(command)) throw new Error('Invalid chat action.');
      const args = {
        action: command.action,
        conversation_id: 'conversationId' in command ? command.conversationId ?? null : null,
        target_id: 'targetId' in command ? command.targetId ?? null : null,
        client_msg_id: command.action === 'send' ? command.clientMsgId : null,
        body: command.action === 'send' ? command.body : null,
        up_to_seq: command.action === 'read' ? command.upToSeq : null,
        reason: command.action === 'report' ? command.reason : null,
        details: command.action === 'report' ? command.details ?? null : null,
        message_ids: command.action === 'report' ? command.messageIds ?? null : null,
      };
      const data = await rpc('mutate_chat', args, inner, true) as Record<string, unknown> | null;
      let result: ChatMutationResult | null = null;
      if (command.action === 'send') {
        const value = normalizeSendResult(data, command.clientMsgId);
        if (value) result = { kind: 'send', value };
      } else if (command.action === 'read') {
        if (data && data.conversationId === command.conversationId && Number.isSafeInteger(data.lastReadSeq) && Number.isSafeInteger(data.lastSeq))
          result = { kind: 'read', conversationId: command.conversationId, lastReadSeq: data.lastReadSeq as number, lastSeq: data.lastSeq as number };
      } else if (command.action === 'report') {
        if (data && data.reported === true && data.conversationId === command.conversationId) result = { kind: 'report', conversationId: command.conversationId };
      } else if (data && (data.conversationId === null || isJourneyId(String(data.conversationId))) && state(data.state)) {
        result = { kind: 'state', conversationId: data.conversationId as string | null, state: state(data.state)! };
      }
      if (!result) throw new Error(unconfirmed);
      return result;
    }),
  };
}
