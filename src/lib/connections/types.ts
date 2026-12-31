// V1 profile connections. No journey access or collaborative editing is granted.
export type FriendStatus = 'none' | 'incoming' | 'outgoing' | 'friends';
export type ConnectionSummary = {
  targetId: string;
  friendStatus: FriendStatus;
  requestId: string | null;
  requestRevision: number | null;
  following: boolean;
  followRevision: number;
  friendsCount: number;
  followingCount: number;
  unreadCount: number;
  /** Set when app notifications could not be counted: unreadCount then holds buddy notifications only. */
  unreadPartial?: true;
};
export type ConnectionPerson = {
  id: string;
  username: string | null;
  displayName: string;
  avatar: string | null;
};
export type ConnectionCollection = 'friends' | 'following' | 'incoming' | 'outgoing' | 'inbox';
export type ConnectionItem = {
  id: string;
  person: ConnectionPerson;
  requestId: string | null;
  revision: number | null;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'removed' | null;
  kind: 'friend_request' | 'friend_accepted' | null;
  readAt: string | null;
  createdAt: string;
};
// Welcome and announcement notifications come from the app itself: no person and nothing to answer.
export type AppNotification = {
  id: string;
  person: null;
  kind: 'welcome' | 'announcement';
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};
/** Only the inbox collection holds app notifications; the other collections hold people. */
export type InboxItem = ConnectionItem | AppNotification;
export type ConnectionPage = { items: InboxItem[]; nextCursor: string | null };
export type ConnectionCommand =
  | { action: 'request'; requestId: string }
  | { action: 'accept' | 'decline' | 'cancel'; requestId: string; expectedRevision: number }
  | { action: 'remove'; requestId: string }
  | { action: 'follow'; enabled: boolean; expectedRevision: number }
  | { action: 'read'; notificationIds: string[] };
export type ConnectionPort = {
  read: (signal: AbortSignal) => Promise<ConnectionSummary>;
  list: (collection: ConnectionCollection, cursor: string | null, signal: AbortSignal) => Promise<ConnectionPage>;
  // Target may be a person in the owner's lists, distinct from the viewed profile.
  write: (targetId: string, command: ConnectionCommand, signal: AbortSignal) => Promise<ConnectionSummary>;
};
