import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/components/discovery/ui';
import { loadPublicJourneyCard } from '@/lib/discovery/queries';
import { timeLabel, type ThreadMessage } from '@/lib/chat/thread';
import { darkPilotStyles } from '@/theme/dark-pilot';
import type { PublicJourney } from '@/types/journey';

// Route-logbook chat: one route line down the left, a pin where each run of messages starts
// (circle = the other traveler, diamond = me). Shared public journeys show as postcards.

const peerPin = '#C1ADFF', minePin = '#F2B25C';

function Rail({ pin, mine, hollow = false }: { pin: boolean; mine: boolean; hollow?: boolean }) {
  const s = styles;
  return <View accessible={false} style={s.rail}>
    <View style={s.line} />
    {pin && <View style={[s.pin, mine ? s.diamond : s.circle, hollow && s.hollow]} />}
  </View>;
}

export function DayBreak({ label }: { label: string }) {
  const s = styles;
  return <View accessibilityRole="header" accessibilityLabel={label} style={s.dayRow}>
    <Rail pin={false} mine={false} />
    <View style={s.day}><View style={s.dayRule} /><Text style={s.dayText}>{label}</Text><View style={s.dayRule} /></View>
  </View>;
}

export function LogbookEntry({ entry, peerName, onRetry, onDiscard }: { entry: ThreadMessage; peerName: string; onRetry: (key: string) => void; onDiscard: (key: string) => void }) {
  const s = styles;
  const { message, mine, first, last, seen, journeyId, note } = entry;
  const who = mine ? 'You' : message.local ? 'You' : message.senderDeleted ? 'Deleted traveler' : peerName;
  const local = message.local ? message : null;
  return <View style={s.row}>
    <Rail pin={first} mine={mine} />
    {/* Run spacing lives inside the content so the route line keeps running through it. */}
    <View style={[s.content, mine && s.contentMine, last && s.runEnd]}>
      {first && <Text style={s.meta}>{who} · {timeLabel(message.createdAt)}</Text>}
      {note ? <View accessible accessibilityLabel={who + ': ' + note} style={[s.note, mine && s.noteMine, local && s.noteLocal]}>
        <Text selectable style={s.noteText}>{note}</Text>
      </View> : null}
      {journeyId && <JourneyPostcard id={journeyId} sentAt={message.createdAt} />}
      {local && local.status !== 'failed' && <Text style={s.status}>{local.status === 'sending' ? 'Sending…' : 'Waiting to send…'}</Text>}
      {local && local.status === 'failed' && <View style={s.failed}>
        <Text style={s.failedText}>{local.error || 'Not sent.'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Send again" onPress={() => onRetry(local.key)} style={s.smallButton}><Text style={s.smallButtonText}>Send again</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Remove unsent message" onPress={() => onDiscard(local.key)} style={s.smallButton}><Text style={s.smallButtonText}>Remove</Text></Pressable>
      </View>}
      {seen && <Text accessibilityLabel="Seen" style={s.seen}>Seen ✓✓</Text>}
    </View>
  </View>;
}

// Hollow pin that pulses gently while the other traveler types. Still when reduce-motion is on.
export function TypingPin({ peerName }: { peerName: string }) {
  const s = styles;
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null, cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (cancelled || reduce) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 0.35, duration: 600, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]));
      loop.start();
    }).catch(() => {});
    return () => { cancelled = true; loop?.stop(); };
  }, [pulse]);
  return <View accessibilityLiveRegion="polite" accessibilityLabel={peerName + ' is typing'} style={s.row}>
    <View accessible={false} style={s.rail}><View style={s.line} /><Animated.View style={[s.pin, s.circle, s.hollow, { opacity: pulse }]} /></View>
    <View style={s.content}><Text style={s.typing}>{peerName} is on the way…</Text></View>
  </View>;
}

// Small per-session cache: the same journey link in many messages loads once.
const cards = new Map<string, Promise<PublicJourney | null>>();
function loadCard(id: string) {
  let pending = cards.get(id);
  if (!pending) {
    pending = loadPublicJourneyCard(id, new AbortController().signal).catch(reason => { cards.delete(id); throw reason; });
    cards.set(id, pending);
  }
  return pending;
}

const postmark = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · ' + timeLabel(value);

export function JourneyPostcard({ id, sentAt }: { id: string; sentAt: string }) {
  const s = styles;
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const key = id + ':' + attempt;
  // A result only counts for the id/attempt it was loaded for; anything else is still loading.
  const [loaded, setLoaded] = useState<{ key: string; status: 'ready' | 'gone' | 'error'; journey: PublicJourney | null } | null>(null);
  useEffect(() => {
    let live = true;
    loadCard(id).then(journey => { if (live) setLoaded({ key, status: journey ? 'ready' : 'gone', journey }); },
      () => { if (live) setLoaded({ key, status: 'error', journey: null }); });
    return () => { live = false; };
  }, [id, key]);
  const card = loaded?.key === key ? loaded : { status: 'loading' as const, journey: null };
  const journey = card.journey;
  if (card.status === 'gone') return <View style={[s.postcard, s.postcardMuted]}><Text style={s.mutedText}>This journey isn’t public any more.</Text></View>;
  if (card.status === 'error') return <Pressable accessibilityRole="button" accessibilityLabel="Load shared journey again" onPress={() => setAttempt(n => n + 1)} style={[s.postcard, s.postcardMuted]}>
    <Text style={s.mutedText}>Couldn’t load this journey. Tap to retry.</Text>
  </Pressable>;
  const facts = journey ? [journey.creatorName ? 'By ' + journey.creatorName : null,
    journey.durationDays ? journey.durationDays + (journey.durationDays === 1 ? ' day' : ' days') : null,
    journey.stops.length ? journey.stops.length + (journey.stops.length === 1 ? ' stop' : ' stops') : null].filter(Boolean).join(' · ') : '';
  // The place on the postcard is the journey's own destination, never anyone's location.
  return <Pressable accessibilityRole="button" disabled={!journey}
    accessibilityLabel={journey ? 'Shared journey: ' + journey.title + (journey.destination ? ', ' + journey.destination : '') + '. Open journey' : 'Loading shared journey'}
    onPress={() => journey && router.push({ pathname: '/journey/[id]', params: { id: journey.id } })}
    style={({ pressed }) => [s.postcard, pressed && s.pressed]}>
    <View style={s.postcardTop}>
      <View style={s.postcardHead}>
        <Text style={s.eyebrow}>POSTCARD FROM</Text>
        <Text numberOfLines={1} style={s.place}>{journey ? journey.destination || 'Somewhere new' : 'Loading…'}</Text>
      </View>
      <View accessible={false} style={s.stamp}><Text style={s.stampText}>{(journey?.destination?.[0] || '✈').toUpperCase()}</Text></View>
    </View>
    {journey && <Text numberOfLines={2} style={s.title}>{journey.title}</Text>}
    {facts ? <Text numberOfLines={1} style={s.postcardSmall}>{facts}</Text> : null}
    <View style={s.postcardFoot}>
      <Text style={s.postmark}>~ {postmark(sentAt)} ~</Text>
      {journey && <Text style={s.open}>Open journey ›</Text>}
    </View>
  </Pressable>;
}

const styles = darkPilotStyles(StyleSheet.create({
  row: { flexDirection: 'row', paddingRight: 16 },
  runEnd: { paddingBottom: 14 },
  rail: { width: 36, alignItems: 'center' },
  line: { position: 'absolute', top: 0, bottom: 0, width: 2, borderRadius: 1, backgroundColor: colors.line },
  pin: { marginTop: 4, width: 12, height: 12 },
  circle: { borderRadius: 6, backgroundColor: peerPin },
  diamond: { borderRadius: 2, backgroundColor: minePin, transform: [{ rotate: '45deg' }] },
  hollow: { backgroundColor: colors.paper, borderWidth: 2, borderColor: peerPin },
  content: { flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 4, paddingBottom: 4 },
  contentMine: { alignItems: 'flex-end' },
  meta: { fontSize: 12, fontWeight: '600', color: colors.muted },
  note: { maxWidth: '88%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, borderTopLeftRadius: 4, backgroundColor: colors.pale },
  noteMine: { borderTopLeftRadius: 14, borderTopRightRadius: 4, backgroundColor: '#2A2440', borderWidth: 1, borderColor: '#4A3D6E' },
  noteLocal: { opacity: 0.7 },
  noteText: { fontSize: 15, lineHeight: 21, color: colors.ink },
  status: { fontSize: 11, color: colors.muted },
  failed: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8, maxWidth: '88%' },
  failedText: { fontSize: 12, color: '#F08A84' },
  smallButton: { minHeight: 32, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  smallButtonText: { fontSize: 12, fontWeight: '600', color: colors.ink },
  seen: { fontSize: 11, fontWeight: '600', color: minePin },
  typing: { fontSize: 13, fontStyle: 'italic', color: colors.muted, paddingTop: 1, paddingBottom: 8 },
  // Padding sits on the label, not the row, so the route line runs through unbroken.
  dayRow: { flexDirection: 'row', paddingRight: 16 },
  day: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  dayRule: { flex: 1, height: 1, backgroundColor: colors.line },
  dayText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: colors.muted },
  postcard: { width: 260, maxWidth: '88%', padding: 14, gap: 6, borderRadius: 16, backgroundColor: '#F6EFE2', borderWidth: 1, borderColor: '#E2D3B8' },
  postcardMuted: { backgroundColor: colors.pale, borderColor: colors.line },
  pressed: { opacity: 0.8 },
  postcardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  postcardHead: { flex: 1, minWidth: 0 },
  eyebrow: { fontSize: 9, fontWeight: '700', letterSpacing: 1.6, color: '#8A6D3B' },
  place: { fontSize: 18, fontWeight: '700', color: '#1E2A3D' },
  stamp: { width: 38, height: 44, borderWidth: 2, borderStyle: 'dashed', borderColor: '#B4553F', borderRadius: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FBE3D6' },
  stampText: { fontSize: 18, fontWeight: '800', color: '#B4553F' },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: '#1E2A3D' },
  postcardSmall: { fontSize: 12, color: '#5B6475' },
  mutedText: { fontSize: 12, color: colors.muted },
  postcardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  postmark: { fontSize: 11, fontStyle: 'italic', color: '#8A6D3B' },
  open: { fontSize: 13, fontWeight: '700', color: '#5A3FC0' },
}));
