import { usePilotColor, darkPilotStyles } from '@/theme/dark-pilot';
import { JourneyActionIcon } from './journey-action-icon';
import { JourneyShareSheet } from './journey-share-sheet';
import { createShareArtwork, type ShareArtwork } from '@/lib/social/share-artwork';
import { useFocusEffect, useRouter } from 'expo-router';
import { useActionIntent } from '@/hooks/action-intent';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, findNodeHandle, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import type { PublicJourney } from '@/types/journey';
import { StorySheet } from './story-sheet';
import { colors } from '@/components/discovery/ui';
import { useJourneySocial } from '@/hooks/use-journey-social';
import { publicJourneyUrl, sharePublicJourney } from '@/lib/social/sharing';
import { ShareToChatSheet } from '@/components/chat/share-to-chat-sheet';
import { journeyShareDraft } from '@/lib/chat/start';
import { messagesEnabled } from '@/lib/release-flags';

export function SocialActions({ journey, compact = false, selectedMemoryId, layout, saveFirst = false, onOverlayChange }: { journey: PublicJourney; compact?: boolean; selectedMemoryId?: string | null; layout?: 'rail'; saveFirst?: boolean; onOverlayChange?: (open: boolean) => void }) {
  const pilotColor = usePilotColor();
  const styles = lightStyles_styles;
  const rail = layout === 'rail';
  const overlayFeedback = compact || rail;
  const social = useJourneySocial(journey.id, journey.likes);
  const router = useRouter();
  const intent = useActionIntent();
  function act(action: 'like' | 'save') {
    if (!social.auth.session) { if (intent.begin(journey.id, action)) router.push('/auth'); }
    else void social.act(action);
  }
  useFocusEffect(useCallback(() => {
    if (social.auth.session && !social.auth.loading && social.state && !social.busy && intent.pending?.journeyId === journey.id && intent.pending.action !== 'remix') {
      const pending = intent.consume(intent.pending.token);
      if (pending && pending.action !== 'remix') void social.act(pending.action, true);
    }
  }, [social, intent, journey.id]));
  const [artwork, setArtwork] = useState<ShareArtwork | null>(null);
  useFocusEffect(useCallback(() => () => setArtwork(null), []));
  const [shareMessage, setShareMessage] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const shareLock = useRef(false);
  const shareButton = useRef<View>(null);
  const disabled = social.auth.loading || Boolean(social.auth.error) || Boolean(social.busy) || (!social.state && Boolean(social.auth.session));
  async function shareLink() {
    if (shareLock.current) return;
    shareLock.current = true; setSharing(true); setShareMessage(null);
    const result = await sharePublicJourney(journey.id, journey.title, process.env.EXPO_PUBLIC_SITE_URL, Platform.OS,
      content => Share.share(content, { dialogTitle: 'Share journey', anchor: Platform.OS === 'ios' && shareButton.current ? findNodeHandle(shareButton.current) ?? undefined : undefined }));
    if (result.kind === 'unavailable') setShareMessage(result.url ? 'Sharing isn’t supported here. Copy this public link:\n' + result.url : 'Sharing is not configured yet. The public website address is unavailable.');
    // No success claim: Android cannot distinguish a dismissed sheet from delivery.
    setSharing(false); shareLock.current = false;
  }
  // Share as it always worked: memory artwork when a memory is selected, otherwise the system sheet.
  function shareOutside() {
    const next = createShareArtwork(journey, selectedMemoryId, process.env.EXPO_PUBLIC_SITE_URL);
    if (next && selectedMemoryId !== undefined) setArtwork(next); else void shareLink();
  }
  // Signed in + a public link available + Messages on: Share first offers your chats, then "outside the app".
  const [chatSheet, setChatSheet] = useState(false);
  const outsideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (outsideTimer.current) clearTimeout(outsideTimer.current); }, []);
  const chatUrl = publicJourneyUrl(journey.id, process.env.EXPO_PUBLIC_SITE_URL);
  function onShare() {
    if (messagesEnabled() && social.auth.session && chatUrl) setChatSheet(true); else shareOutside();
  }
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const overlayOpen = !!artwork || feedbackOpen || sharing || chatSheet;
  useEffect(() => { onOverlayChange?.(overlayOpen); return () => onOverlayChange?.(false); }, [overlayOpen, onOverlayChange]);
  const likes = social.state?.likes;
  // A finished Like or Save already shows on its icon; the "!" is only for something the user must read.
  const notice = social.error || social.auth.error || (!social.auth.session && social.message) || shareMessage;
  const feedback = <View style={styles.feedback}>
    {(social.busy === 'load' || social.auth.loading) && <Text style={styles.note}>Checking your account actions…</Text>}
    {social.auth.error && <Text accessibilityRole="alert" style={styles.note}>Your session couldn’t be restored. Reopen the app to retry. Public browsing and sharing remain available.</Text>}
    {social.error && <View style={styles.feedback}><Text accessibilityRole="alert" style={styles.note}>{social.error}</Text>
      <Pressable accessibilityRole="button" onPress={() => { void social.load(); }} style={styles.retry}><Text style={styles.label}>Retry action state</Text></Pressable></View>}
    {social.message && <Text accessibilityLiveRegion="polite" style={styles.note}>{social.message}</Text>}
    {shareMessage && <Text selectable accessibilityLiveRegion="polite" style={styles.note}>{shareMessage}</Text>}
    {!social.auth.session && !social.auth.loading && !social.message && <Text style={styles.note}>Like and Save require sign-in. Public journeys can be shared without an account.</Text>}
  </View>;
  const saveButton = <Pressable accessibilityRole="button" accessibilityLabel={social.state?.saved ? 'Remove journey from Saved' : 'Save journey'}
        accessibilityState={{ disabled, selected: social.state?.saved ?? false }} disabled={disabled}
        onPress={() => { act('save'); }} style={({ pressed }) => [styles.button, compact && styles.compactButton, social.state?.saved && styles.active, rail && styles.railButton, disabled && styles.disabled, pressed && styles.pressed]}>
        {social.busy === 'save' ? <ActivityIndicator color={rail ? '#FFFFFF' : pilotColor(colors.ink)} /> : rail ? <JourneyActionIcon name="bookmark" selected={social.state?.saved} color="#FFFFFF" /> : <Text style={[styles.label, compact && styles.compactLabel]}>{social.state?.saved ? (compact ? 'Saved' : 'Saved ✓') : 'Save'}</Text>}
      </Pressable>;
  return <View style={[styles.section, compact && styles.compactSection, rail && styles.railSection]}>
    <View style={[styles.row, compact && styles.compactRow, rail && styles.railRow]}>
      {saveFirst && saveButton}
      <Pressable accessibilityRole="button" accessibilityLabel={social.state?.liked ? 'Unlike journey' : 'Like journey'}
        accessibilityState={{ disabled, selected: social.state?.liked ?? false }} disabled={disabled}
        onPress={() => { act('like'); }} style={({ pressed }) => [styles.button, compact && styles.compactButton, social.state?.liked && styles.active, rail && styles.railButton, disabled && styles.disabled, pressed && styles.pressed]}>
        {social.busy === 'like' ? <ActivityIndicator color={rail ? '#FFFFFF' : pilotColor(colors.ink)} /> : rail ? <View style={styles.iconCount}><JourneyActionIcon name="heart" selected={social.state?.liked} />{likes !== null && likes !== undefined && <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.count}>{likes}</Text>}</View> : <Text style={[styles.label, compact && styles.compactLabel]}>{(compact ? (social.state?.liked ? '♥ Like' : '♡ Like') : social.state?.liked ? '♥ Unlike' : '♡ Like') + (likes !== null && likes !== undefined ? ' · ' + likes : '')}</Text>}
      </Pressable>
      {!saveFirst && saveButton}
      <Pressable ref={shareButton} accessibilityRole="button" accessibilityLabel="Share public journey"
        accessibilityState={{ disabled: sharing }} disabled={sharing} onPress={onShare}
        style={({ pressed }) => [styles.button, compact && styles.compactButton, rail && styles.railButton, pressed && styles.pressed]}>
        {sharing ? <ActivityIndicator color={rail ? '#FFFFFF' : pilotColor(colors.ink)} /> : rail ? <JourneyActionIcon name="share" color="#FFFFFF" /> : <Text style={[styles.label, compact && styles.compactLabel]}>{compact ? 'Share' : 'Share ↗'}</Text>}
      </Pressable>
      {overlayFeedback && notice && <Pressable accessibilityRole="button" accessibilityLiveRegion="polite" accessibilityLabel={'View journey action feedback: ' + notice} onPress={() => setFeedbackOpen(true)} style={[styles.status, rail && styles.railStatus]}><Text style={styles.label}>!</Text></Pressable>}
    </View>
    {chatSheet && <ShareToChatSheet visible onClose={() => setChatSheet(false)}
      onPick={chat => { setChatSheet(false); const draft = journeyShareDraft(journey.title, chatUrl);
        router.push({ pathname: '/chat/[id]', params: { id: chat.id, name: chat.peer.displayName, ...(draft ? { draft } : {}) } }); }}
      // Let this sheet close before the next one (artwork or system share) opens.
      onOutside={() => { setChatSheet(false);
        if (outsideTimer.current) clearTimeout(outsideTimer.current);
        outsideTimer.current = setTimeout(() => { outsideTimer.current = null; shareOutside(); }, 300); }} />}
    {artwork && <JourneyShareSheet key={artwork.memoryId || artwork.journeyId} artwork={artwork} message={shareMessage} onClose={() => setArtwork(null)} onShareLink={shareLink} />}
    {overlayFeedback ? <StorySheet visible={feedbackOpen} title="Journey actions" onClose={() => setFeedbackOpen(false)}>{feedback}</StorySheet> : feedback}
  </View>;
}
const lightStyles_styles = darkPilotStyles(StyleSheet.create({
  iconCount: { alignItems: 'center' }, count: { color: '#FFFFFF', fontSize: 9, lineHeight: 11, fontWeight: '700' },
  railSection: { marginTop: 0, gap: 0 }, railRow: { flexDirection: 'column', flexWrap: 'nowrap', gap: 3, backgroundColor: 'transparent', borderRadius: 14 },
  railButton: { width: 48, minWidth: 48, minHeight: 48, flexBasis: 'auto', flexGrow: 0, paddingHorizontal: 2, paddingVertical: 3, borderRadius: 14, backgroundColor: 'transparent', borderWidth: 0 },
  railLabel: { fontSize: 10, lineHeight: 15, textAlign: 'center' }, railStatus: { position: 'absolute', right: 52, top: 0 },
  compactSection: { flex: 1, minWidth: 0, marginTop: 0 },
  compactRow: { flexWrap: 'wrap', gap: 3 },
  compactButton: { minWidth: 48, flexBasis: 48, paddingHorizontal: 3, paddingVertical: 4, backgroundColor: 'transparent', borderWidth: 0 },
  compactLabel: { fontSize: 12 },
  status: { width: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.pale, borderRadius: 22 },
  section: { gap: 10, marginTop: -8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 48, flexGrow: 1, flexBasis: 90, minWidth: 90, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  active: { backgroundColor: colors.pale, borderColor: colors.green },
  disabled: { opacity: 0.6 }, pressed: { opacity: 0.7 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  note: { color: colors.muted, fontSize: 12, lineHeight: 19, flexShrink: 1 },
  feedback: { gap: 8 },
  retry: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.pale },
}));
