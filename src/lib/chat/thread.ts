import { isJourneyId } from '../discovery/model';
import type { DisplayMessage } from './model';

// Route-logbook layout for one chat: day breaks, pins that group a run of messages,
// the single "Seen" marker, and public journey links shown as postcards.

export type ThreadMessage = {
  kind: 'message'; key: string; message: DisplayMessage; mine: boolean;
  // first = this message starts a run (gets a pin); last = the run ends here (gets the time).
  first: boolean; last: boolean; seen: boolean;
  journeyId: string | null; note: string;
};
export type ThreadDay = { kind: 'day'; key: string; label: string };
export type ThreadEntry = ThreadDay | ThreadMessage;

const runGap = 5 * 60 * 1000; // a new pin after 5 minutes of quiet

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function dayLabel(value: string, now: Date): string {
  const date = new Date(value);
  if (sameDay(date, now)) return 'Today';
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

export function timeLabel(value: string): string {
  return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Only links to this app's own public site count, e.g. the one the Share button makes:
// https://<site>/journey/<uuid>. Anything else stays plain text.
export function journeyLink(body: string, origin: string | undefined): { journeyId: string; note: string } | null {
  let host: string;
  // "www." and the bare domain are the same site (one redirects to the other).
  const bare = (value: string) => value.toLowerCase().replace(/^www\./, '');
  try { const url = new URL(origin?.trim() || ''); if (url.protocol !== 'https:') return null; host = bare(url.host); } catch { return null; }
  const pattern = /https:\/\/([^\s/?#]+)\/journey\/([0-9a-fA-F-]{36})\/?(?=\s|$)/g;
  for (const match of body.matchAll(pattern)) {
    if (bare(match[1]) !== host || !isJourneyId(match[2])) continue;
    const note = (body.slice(0, match.index) + body.slice((match.index ?? 0) + match[0].length)).trim();
    return { journeyId: match[2].toLowerCase(), note };
  }
  return null;
}

const isMine = (message: DisplayMessage) => message.local || message.mine;
const keyOf = (message: DisplayMessage) => message.local ? 'local:' + message.key : message.id;

// Oldest first in, oldest first out. The screen reverses it for an inverted list.
export function buildThread(messages: DisplayMessage[], peerReadSeq: number | null, origin: string | undefined, now: Date): ThreadEntry[] {
  // "Seen" goes on my newest stored message the other traveler has read.
  let seenSeq = -1;
  if (peerReadSeq !== null) for (const m of messages) if (!m.local && m.mine && m.seq <= peerReadSeq && m.seq > seenSeq) seenSeq = m.seq;
  const entries: ThreadEntry[] = [];
  messages.forEach((message, index) => {
    const previous = messages[index - 1], next = messages[index + 1];
    const at = new Date(message.createdAt);
    const newDay = !previous || !sameDay(new Date(previous.createdAt), at);
    if (newDay) entries.push({ kind: 'day', key: 'day:' + at.toDateString(), label: dayLabel(message.createdAt, now) });
    const joinsPrevious = (other: DisplayMessage | undefined, a: DisplayMessage, b: DisplayMessage) => Boolean(other)
      && isMine(a) === isMine(b) && sameDay(new Date(a.createdAt), new Date(b.createdAt))
      && Math.abs(Date.parse(b.createdAt) - Date.parse(a.createdAt)) <= runGap;
    const first = !joinsPrevious(previous, previous ?? message, message);
    const last = !joinsPrevious(next, message, next ?? message);
    const link = message.local || !message.senderDeleted ? journeyLink(message.body, origin) : null;
    entries.push({ kind: 'message', key: keyOf(message), message, mine: isMine(message), first, last,
      seen: !message.local && message.mine && message.seq === seenSeq,
      journeyId: link?.journeyId ?? null, note: link ? link.note : message.body });
  });
  return entries;
}
