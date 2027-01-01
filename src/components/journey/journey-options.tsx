import { usePilotColor, darkPilotStyles } from '@/theme/dark-pilot';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { JourneyActionIcon } from './journey-action-icon';
import { primaryControl } from '@/theme/mobile-theme';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Action, colors, ui as lightUi } from '../discovery/ui';
import { useSessionState } from '@/hooks/session-context';
import { useActionIntent } from '@/hooks/action-intent';
import { remixStore } from '@/lib/remix/model';
import { StorySheet } from './story-sheet';
import { PopupSheet } from '@/components/popup-sheet';
import { useTermsGate } from '@/components/safety/terms-gate';
import { remixJourney } from '@/lib/remix/queries';
export function JourneyOptions({ id, creatorId, onUse, inlineFeedback = false, menu, presentation, onAbout, onOverlayChange }: { id: string; creatorId?: string; onUse: () => void; inlineFeedback?: boolean; presentation?: 'rail'; onAbout?: () => void; onOverlayChange?: (open: boolean) => void; menu?: { visible: boolean; onClose: () => void; onAbout: () => void } }) {
  const pilotColor = usePilotColor();
  const styles = lightStyles_styles;
  const ui = lightUi;
  const router = useRouter();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [choiceOpen, setChoiceOpen] = useState(false);
  const auth = useSessionState();
  const userId = auth.session?.user.id;
  const terms = useTermsGate(userId);
  const requireTerms = terms.require, cancelTerms = terms.cancel;
  const overlayOpen = feedbackOpen || choiceOpen || terms.open || !!menu?.visible;
  useEffect(() => { onOverlayChange?.(overlayOpen); return () => onOverlayChange?.(false); }, [overlayOpen, onOverlayChange]);
  const focus = useRef({ active: false, generation: 0, userId: null as string | null });
  const intent = useActionIntent();
  const isOwner = !auth.loading && !!userId && userId === creatorId;
  const editJourney = () => { if (isOwner && focus.current.active && focus.current.userId === userId) { menu?.onClose(); router.push({ pathname: '/create', params: { editPublished: id } }); } };
  useFocusEffect(useCallback(() => {
    focus.current.active = true;
    focus.current.generation++;
    focus.current.userId = userId ?? null;
    // Leaving drops a pending terms check: no sheet over another screen and no late copy.
    return () => { focus.current.active = false; focus.current.generation++; cancelTerms(); };
  }, [userId, cancelTerms]));
  const key = id + ':' + (userId ?? 'anonymous');
  const get = useCallback(() => remixStore.get(key), [key]);
  const state = useSyncExternalStore(remixStore.subscribe, get, get);
  const copy = useCallback(() => {
    if (isOwner || auth.loading) return;
    if (!userId) { if (intent.begin(id, 'remix')) router.push('/auth'); return; }
    const generation = focus.current.generation;
    // Saving a copy creates content, so the terms are accepted first.
    requireTerms(() => {
      if (!focus.current.active || generation !== focus.current.generation) return;
      void remixStore.run(key, () => remixJourney(id, userId)).then(copyId => {
        if (copyId && focus.current.active && generation === focus.current.generation) router.push({ pathname: '/create', params: { draft: copyId } });
      });
    });
  }, [id, intent, key, router, userId, isOwner, auth.loading, requireTerms]);
  useFocusEffect(useCallback(() => {
    if (userId && !auth.loading && intent.pending?.journeyId === id && intent.pending.action === 'remix') {
      if (intent.consume(intent.pending.token)) copy();
    }
  }, [userId, auth.loading, id, intent, copy]));
  // Busy from the tap until the terms check and the copy have both finished.
  const busy = state.busy || terms.open;
  const remixDisabled = auth.loading || busy || (state.blocked && !state.copyId);
  // One entry point explains the choice: a temporary stop selection versus a saved private draft.
  if (presentation === 'rail') return <View style={styles.rail}>
    <Pressable accessibilityRole="button" accessibilityLabel={isOwner ? 'Edit journey' : 'Make it yours'} accessibilityHint={isOwner ? 'Edit your published journey, then republish your changes.' : 'Choose stops for this trip or save an editable copy.'} disabled={auth.loading} accessibilityState={{ busy: busy, disabled: auth.loading }} onPress={isOwner ? editJourney : () => setChoiceOpen(true)} style={styles.railButton}>{busy ? <ActivityIndicator color={pilotColor(colors.ink)} /> : <JourneyActionIcon name={isOwner ? 'edit' : 'remix'} />}<Text style={styles.railLabel}>{isOwner ? 'Edit journey' : 'Make it yours'}</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="About this journey" onPress={onAbout} style={styles.railButton}><JourneyActionIcon name="info" /><Text style={styles.railLabel}>About</Text></Pressable>
    {/* A rail item of its own, so it never covers the only route to Pick stops. */}
    {(state.error || state.blocked) && <Pressable accessibilityRole="button" accessibilityLabel={state.error || 'Check your Account drafts before saving another copy'} onPress={() => setFeedbackOpen(true)} style={styles.railFeedback}><Text accessibilityLiveRegion="polite" style={styles.remixLabel}>!</Text></Pressable>}
    <PopupSheet visible={choiceOpen} title="Make it yours" buddyLine="Going now? Pick your stops. Planning for later? Save a copy." onClose={() => setChoiceOpen(false)}>
      <Pressable accessibilityRole="button" accessibilityLabel="Pick stops" accessibilityHint="Choose stops for this trip. No draft is created." onPress={() => { setChoiceOpen(false); router.push({ pathname: '/customize/[id]', params: { id } }); }} style={({ pressed }) => [styles.choice, pressed && { opacity: 0.7 }]}>
        <View style={[styles.choiceIcon, styles.pickIcon]}><MaterialCommunityIcons name="map-marker-check" size={26} accessible={false} color="#FFFFFF" /></View>
        <View style={styles.choiceText}><Text style={styles.choiceTitle}>Pick stops</Text><Text style={ui.body}>For this trip. Nothing saved.</Text></View>
        <MaterialCommunityIcons name="chevron-right" size={22} accessible={false} color={pilotColor(colors.muted)} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={state.copyId ? 'Open my copy' : 'Save a copy'} accessibilityHint={(userId ? '' : 'Requires sign-in. ') + 'Creates or opens your private draft.'} disabled={remixDisabled} accessibilityState={{ disabled: remixDisabled, busy: busy }}
        onPress={() => { setChoiceOpen(false); if (state.copyId) router.push({ pathname: '/create', params: { draft: state.copyId } }); else copy(); }} style={({ pressed }) => [styles.choice, (remixDisabled || pressed) && { opacity: 0.6 }]}>
        <View style={[styles.choiceIcon, styles.copyIcon]}>{busy ? <ActivityIndicator color="#FFFFFF" /> : <MaterialCommunityIcons name="notebook-edit" size={25} accessible={false} color="#FFFFFF" />}</View>
        <View style={styles.choiceText}><Text style={styles.choiceTitle}>{state.copyId ? 'Open my copy' : 'Save a copy'}</Text><Text style={ui.body}>{state.copyId ? 'Your private draft to edit.' : 'A private draft you can edit.' + (userId ? '' : ' Requires sign-in.')}</Text></View>
        <MaterialCommunityIcons name="chevron-right" size={22} accessible={false} color={pilotColor(colors.muted)} />
      </Pressable>
      {state.error && <Text accessibilityRole="alert" style={ui.body}>{state.error}</Text>}
      {state.blocked && <Action label="Check Account drafts" onPress={() => { setChoiceOpen(false); router.push({ pathname: '/account', params: { collection: 'drafts' } }); }} />}
    </PopupSheet>
    <StorySheet visible={feedbackOpen} title="Save a copy" onClose={() => setFeedbackOpen(false)}>
      {state.error && <Text accessibilityRole="alert" style={ui.body}>{state.error}</Text>}
      {state.blocked && <Action label="Check Account drafts" onPress={() => { setFeedbackOpen(false); router.push({ pathname: '/account', params: { collection: 'drafts' } }); }} />}
    </StorySheet>
    {terms.sheet}
  </View>;
  const actions = <View style={styles.card}>
    <View style={styles.buttons}>
    <Pressable accessibilityRole="button" accessibilityLabel="Use This Journey" accessibilityHint="Use all stops. Opens Travel Mode. Begin Trip starts the timer and location tracking." onPress={onUse} style={({ pressed }) => [styles.use, pressed && { opacity: 0.7 }]}><Text style={styles.useLabel}>↗ Use all stops</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={auth.loading || busy || (state.blocked && !state.copyId)} accessibilityState={{ disabled: auth.loading || busy || (state.blocked && !state.copyId) }}
      onPress={() => { if (isOwner) editJourney(); else if (state.copyId) router.push({ pathname: '/create', params: { draft: state.copyId } }); else copy(); }} accessibilityLabel={isOwner ? 'Edit journey' : state.copyId ? "Open private copy" : "Remix This Journey"} accessibilityHint={isOwner ? 'Edit and republish your journey.' : 'Requires sign-in. Creates or opens your private draft.'} style={({ pressed }) => [styles.remix, (auth.loading || busy || (state.blocked && !state.copyId) || pressed) && { opacity: 0.65 }]}>
      {busy ? <ActivityIndicator color={pilotColor(colors.ink)} /> : <Text style={styles.remixLabel}>{isOwner ? 'Edit journey' : state.copyId ? 'My draft ↗' : '↻ Remix'}</Text>}
    </Pressable>
    {!inlineFeedback && (state.error || state.blocked) && <Pressable accessibilityRole="button" accessibilityLabel={state.error || 'Check your Account drafts before retrying Remix'} onPress={() => setFeedbackOpen(true)} style={styles.feedback}><Text accessibilityLiveRegion="polite" style={styles.remixLabel}>!</Text></Pressable>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Customize stops" accessibilityHint="Choose stops for this trip. No draft is created." onPress={() => { menu?.onClose(); router.push({ pathname: '/customize/[id]', params: { id } }); }} style={styles.menuAction}><Text style={styles.remixLabel}>Customize stops →</Text></Pressable>
    {inlineFeedback && <View style={{ gap: 10 }}>
      {state.error && <Text accessibilityRole="alert" style={ui.body}>{state.error}</Text>}
      {state.blocked && <Action label="Check Account drafts" onPress={() => router.push({ pathname: '/account', params: { collection: 'drafts' } })} />}
    </View>}
    <StorySheet visible={!inlineFeedback && feedbackOpen} title="Remix journey" onClose={() => setFeedbackOpen(false)}>
      {state.error && <Text accessibilityRole="alert" style={ui.body}>{state.error}</Text>}
      {state.blocked && <Action label="Check Account drafts" onPress={() => { setFeedbackOpen(false); router.push({ pathname: '/account', params: { collection: 'drafts' } }); }} />}
    </StorySheet>
    {terms.sheet}
  </View>;
  // Keep auth/deferred Remix hooks mounted even while native Modal hides children.
  if (!menu) return actions;
  return <Modal visible={menu.visible} transparent animationType="fade" onRequestClose={menu.onClose}>
    <View style={styles.menuOverlay}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close journey actions" onPress={menu.onClose} style={styles.menuBackdrop} />
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.menuPanel}><ScrollView contentContainerStyle={styles.menuContent}>
        <Text accessibilityRole="header" style={ui.sectionTitle}>Journey actions</Text>
        <Text style={ui.body}>Use opens Travel Mode. Remix creates a private copy and requires sign-in.</Text>
        {actions}
        <Pressable accessibilityRole="button" accessibilityLabel="About this journey" onPress={menu.onAbout} style={styles.menuAction}><Text style={styles.remixLabel}>About this journey</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Close journey menu" onPress={menu.onClose} style={styles.menuAction}><Text style={styles.remixLabel}>Cancel</Text></Pressable>
      </ScrollView></SafeAreaView>
    </View>
  </Modal>;
}

const lightStyles_styles = darkPilotStyles(StyleSheet.create({
  rail: { gap: 3, flexDirection: 'row' }, railLabel: { color: colors.ink, fontSize: 10, lineHeight: 14, fontWeight: '600', textAlign: 'center' }, railButton: { minWidth: 56, minHeight: 54, paddingHorizontal: 3, borderRadius: 14, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' }, railFeedback: { alignSelf: 'center', width: 48, minHeight: 48, borderRadius: 22, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  choiceIcon: { width: 50, height: 50, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  pickIcon: { backgroundColor: '#6546CD', experimental_backgroundImage: 'linear-gradient(135deg, #9344C8 0%, #4F55D6 100%)' },
  copyIcon: { backgroundColor: '#0F7B78', experimental_backgroundImage: 'linear-gradient(135deg, #0F7F72 0%, #1B6A98 100%)' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 48, padding: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  choiceText: { flex: 1, minWidth: 0, gap: 4 }, choiceTitle: { color: colors.ink, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  menuOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  menuBackdrop: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
  menuPanel: { maxHeight: '80%', backgroundColor: colors.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  menuContent: { padding: 22, gap: 12 },
  menuAction: { minHeight: 48, justifyContent: 'center', paddingVertical: 8 },
  feedback: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  card: { width: '100%', maxWidth: 300, padding: 6, borderRadius: 32, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, shadowColor: colors.ink, shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 7 },
  buttons: { flexDirection: 'row', gap: 6 },
  use: { ...primaryControl, flex: 1, minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  useLabel: { color: colors.white, fontSize: 13, lineHeight: 19, fontWeight: '600', textAlign: 'center' },
  remix: { flex: 1, minHeight: 48, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 24, borderWidth: 1, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.pale },
  remixLabel: { color: colors.ink, fontSize: 13, lineHeight: 19, fontWeight: '600', textAlign: 'center' },
}));
