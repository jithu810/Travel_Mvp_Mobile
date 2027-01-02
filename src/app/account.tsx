import { theme as appTheme } from '@/theme/mobile-theme';
import { TravelPreferencesSettings } from '@/components/buddy/travel-preferences-settings';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, AppState, FlatList, Modal, Pressable, RefreshControl, ScrollView, Switch, Text, View } from 'react-native';
import { useBuddyGreetingsReset, useBuddyPreference, useBuddyScreen } from '@/hooks/use-journey-buddy';
import { useBuddyProtectedBounds, useBuddyScroll } from '@/hooks/use-buddy-geometry';
import { useDraftCovers } from '@/hooks/use-draft-covers';
import { loginName } from '@/lib/profile/login-name';
import { useCoverScroll } from '@/hooks/use-cover-scroll';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, colors, Message, ui } from '@/components/discovery/ui';
import { ProfileCollections, ProfileDraftCard, ProfileHeader, ProfileIdentity, ProfileJourneyCard, type ProfileCollection, profileStyles as s } from '@/components/profile/profile-ui';
import { useSessionState } from '@/hooks/session-context';
import { useActionIntent } from '@/hooks/action-intent';
import { useLoad } from '@/hooks/use-load';
import { loadPrivateDrafts, withDraftSources, type PrivateDraftSummary } from '@/lib/remix/queries';
import { useDraftCredits } from '@/hooks/use-draft-credits';
import { loadProfileStats, loadPublishedProfileJourneys } from '@/lib/profile/queries';
import { travellerLevel } from '@/lib/profile/badge';
import { loadOwnProfile } from '@/lib/profile/edit-queries';
import { accountProfile, recallAccount, rememberAccount } from '@/lib/profile/account-memory';
import { safePhoto } from '@/lib/discovery/model';
import { signOutAccount } from '@/lib/auth/queries';
import { clearPhotoCache } from '@/lib/media/photo-cache';
import { clearChatOutbox } from '@/lib/chat/outbox-store';
import { creationRecovery } from '@/lib/create/recovery-store';
import { tripPersistence } from '@/lib/journey/trip-recovery-store';
import { loadSavedJourneys } from '@/lib/social/saved-queries';
import { ProfileConnections } from '@/components/profile/profile-connections';
import { SettingsGroup, SettingsInfo, SettingsRow } from '@/components/profile/settings-list';
import type { PublicJourney } from '@/types/journey';
import { journeyFeedSessions } from '@/lib/discovery/journey-feed-session';
import { BuddyChatPanel } from '@/components/BuddyChatPanel';
import { buddyAiEnabled } from '@/lib/release-flags';
import { DeleteAccountRequest } from '@/components/profile/delete-account-request';
import { NotificationSettingsRow } from '@/components/notifications/notification-settings-row';
import { BlockedPeopleRow } from '@/components/safety/safety-settings';
import { PolicyRows } from '@/components/safety/policy-links';
import { StorySheet } from '@/components/journey/story-sheet';
import { useBlockedCreators, useBlockedHold } from '@/hooks/use-blocked-creators';
import { forgetBlocked } from '@/lib/safety/blocked-list';

type Row = { kind: 'draft'; draft: PrivateDraftSummary } | { kind: 'published' | 'saved'; journey: PublicJourney };
export default function AccountScreen() {
  const router = useRouter(), auth = useSessionState(), intent = useActionIntent();
  const params = useLocalSearchParams<{ collection?: string | string[] }>();
  const requested = params.collection === 'drafts' || params.collection === 'saved' || params.collection === 'published' ? params.collection : null;
  const [selectedTab, setTab] = useState<ProfileCollection>(() => requested ?? 'published');
  if (requested && selectedTab !== requested) setTab(requested);
  const tab = requested ?? selectedTab;
  // A deep link is a one-time collection request. Consume it so a later View all
  // request can select Drafts again while normal Back keeps the chosen tab.
  useEffect(() => {
    if (params.collection === undefined) return;
    router.setParams({ collection: undefined });
  }, [params.collection, router]);
  const userId = auth.session?.user.id;
  const accessToken = auth.session?.access_token;
  const metadata = auth.session?.user.user_metadata;
  const blockList = useBlockedCreators(userId ?? null), blockedCreators = blockList.ids;
  const blockHold = useBlockedHold(userId ?? null, blockList.ready);

  const loader = useCallback((signal: AbortSignal) => userId ? loadPrivateDrafts(userId, signal, { lineage: true }) : Promise.resolve([]), [userId]);
  const drafts = useLoad(loader);
  // The list shows at once; parent titles/authors fill in as they resolve.
  const credits = useDraftCredits(drafts.data);
  const publicLoader = useCallback(async (signal: AbortSignal) => {
    if (!userId) return { profile: null, journeys: [] as PublicJourney[] };
    const [own, journeys] = await Promise.all([loadOwnProfile(userId, signal), loadPublishedProfileJourneys(userId, signal)]);
    const profile = accountProfile(own);
    if (!signal.aborted) rememberAccount(userId, { profile, journeys });
    return { profile, journeys };
  }, [userId]);
  const published = useLoad(publicLoader);
  // Private Saved is loaded only when selected and the current session is settled.
  // Loader replacement hides old results immediately on account/token changes.
  const savedLoader = useCallback((signal: AbortSignal) => {
    void blockedCreators; // A changed block list reloads Saved.
    if (tab !== 'saved' || blockHold || auth.loading || auth.error || !userId || !accessToken) return Promise.resolve([] as PublicJourney[]);
    return loadSavedJourneys(userId, signal);
  }, [tab, auth.loading, auth.error, userId, accessToken, blockedCreators, blockHold]);
  const saved = useLoad(savedLoader);
  // Follower counts: fail-soft (null shows a dash), refreshed with the profile.
  const statsLoader = useCallback(async (signal: AbortSignal) => {
    const counts = userId ? await loadProfileStats(userId, signal) : null;
    if (userId && counts && !signal.aborted) rememberAccount(userId, { stats: counts });
    return counts;
  }, [userId]);
  const stats = useLoad(statsLoader), refreshStats = stats.refresh;
  const [settings, setSettings] = useState(false), [busy, setBusy] = useState(false);
  const signOutLock = useRef(false);
  const [deleteMessage, setDeleteMessage] = useState('');
  const [preferences, setPreferences] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buddy = useBuddyPreference();
  const resetBuddyGreetings = useBuddyGreetingsReset();
  const scroll = useBuddyScroll(true, tab), footerProtection = useBuddyProtectedBounds();
  const { onCoverScroll, coverShown } = useCoverScroll(scroll.onScroll, tab === 'drafts' ? 'drafts' : 'grid');
  // Only a loaded draft is offered; nothing is written and no copy is made from here.
  // A failed or running refresh may hold a deleted draft in the last-known list, so offer only a settled, successful load.
  const resumeDraft = drafts.error || drafts.refreshing ? undefined : drafts.data?.[0];
  // Buddy stays off the profile; preference and resume context stay intact.
  useBuddyScreen({ floating: true, suppressed: true, resume: resumeDraft ? { id: resumeDraft.id, title: resumeDraft.title } : undefined });
  const refreshDrafts = drafts.refresh, refreshPublished = published.refresh, refreshSaved = saved.refresh;
  const activeTab = useRef(tab);
  useEffect(() => { activeTab.current = tab; }, [tab]);
  useFocusEffect(useCallback(() => {
    refreshDrafts(); refreshPublished(); refreshStats();
    if (activeTab.current === 'saved') refreshSaved();
    const listener = AppState.addEventListener('change', next => {
      if (next !== 'active') return;
      if (activeTab.current === 'drafts') refreshDrafts();
      else if (activeTab.current === 'saved') refreshSaved();
      else { refreshPublished(); refreshStats(); }
    });
    // Leaving (a tapped notification) also closes the settings sheet, which would cover the next screen.
    return () => { listener.remove(); setSettings(false); setPreferences(false); };
  }, [refreshDrafts, refreshPublished, refreshSaved, refreshStats]));
  async function signOut() {
    if (signOutLock.current) return;
    signOutLock.current = true;
    setBusy(true); setError(null); intent.cancel();
    // Unsaved Create work and unfinished-trip copies on this device belong to the signed-out account only.
    try { await signOutAccount(); void clearPhotoCache(); if (userId) { void creationRecovery.clearUser(userId); void tripPersistence.clearUser(userId); void clearChatOutbox(userId); void forgetBlocked(userId); } setSettings(false); } catch { setError('Couldn’t sign out. Please retry.'); } finally { signOutLock.current = false; setBusy(false); }
  }
  // The last loaded details show at once and are refreshed behind. Login details (often an older name and photo) are
  // never shown while the profile loads, only when it is settled and has none.
  const remembered = recallAccount(userId);
  const profile = remembered.profile ?? published.data?.profile, journeys = published.data?.journeys ?? remembered.journeys;
  const counts = stats.data ?? remembered.stats, pending = !profile && published.loading;
  const name = profile?.displayName || (!pending && loginName(metadata)) || 'Traveler';
  const metadataAvatar = safePhoto(metadata?.avatar_url);
  const avatar = profile?.avatar || (!pending && !profile?.hasPhoto && metadataAvatar?.startsWith('https:') ? metadataAvatar : null);
  const bio = profile ? profile.bio : !pending && typeof metadata?.bio === 'string' ? metadata.bio : null;
  const coverOf = useDraftCovers(drafts.data, userId);
  const savedVisible = !auth.loading && !auth.error && userId && accessToken;
  const rows: Row[] = tab === 'drafts' ? withDraftSources(drafts.data || [], credits, blockedCreators).map(draft => ({ kind: 'draft', draft }))
    : tab === 'saved' ? (savedVisible ? saved.data || [] : []).filter(journey => !journey.creatorId || !blockedCreators.has(journey.creatorId)).map(journey => ({ kind: 'saved', journey }))
      : (journeys || []).map(journey => ({ kind: 'published', journey }));
  const collection = tab === 'drafts' ? drafts : tab === 'saved' ? saved : published;
  const loading = collection.loading || (tab === 'saved' && blockHold);
  const collectionError = tab === 'saved' && !savedVisible ? auth.error || 'Sign in again to see your saved journeys.' : collection.error;
  const refresh = () => { collection.refresh(); refreshStats(); }, retry = collection.retry;
  const collectionTitle = tab === 'drafts' ? 'Private drafts' : tab === 'saved' ? 'Saved journeys' : 'My journeys';
  const grid = tab === 'published' || tab === 'saved';
  const openJourney = (id: string) => {
    const ids = rows.flatMap(row => row.kind === 'draft' ? [] : [row.journey.id]);
    const session = journeyFeedSessions.create(ids, id, userId || 'anonymous', { fullCollection: true });
    if (session) router.push({ pathname: '/journey-feed', params: { session } });
  };
  const emptyCollection = loading ? <ActivityIndicator color={appTheme.accent} accessibilityLabel={'Loading ' + collectionTitle.toLowerCase()} /> : collectionError ? <Message title="Couldn’t load this collection" body={collectionError} retry={retry} />
          : tab === 'saved' ? <Message title="No saved journeys yet" body="Save a journey you love and find it here when you are ready to explore." retry={() => router.push('/search')} action="Explore journeys" />
            : <Message title={tab === 'drafts' ? 'No private drafts yet' : 'No public journeys yet'} body={tab === 'drafts' ? 'Start with a place and a title, then save your journey privately. You can return here to add stops and memories before publishing.' : 'Journeys you choose to publish will appear here. You can start a private draft and share it when you are ready.'} retry={() => router.push('/create')} action="Start a journey" />;
  return <SafeAreaView edges={['left', 'right', 'bottom']} style={ui.safe}><View style={ui.page}>
    <ProfileHeader onSettings={() => setSettings(true)} cover={!auth.loading && Boolean(auth.session)} />
    <View style={{ flex: 1, minHeight: 0 }}>
    {auth.loading ? <ActivityIndicator color={appTheme.accent} accessibilityLabel="Loading account" /> : !auth.session ? <View style={s.content}><Message title="Your next chapter" body="Sign in to Like, Save, and create private journey copies." retry={() => router.push('/auth')} action="Sign in or register" />{auth.error && <Text accessibilityRole="alert" style={ui.body}>{auth.error}</Text>}</View>
      : <FlatList {...scroll} onScroll={onCoverScroll} key={tab === 'drafts' ? 'draft-list' : 'journey-grid-3'} numColumns={tab === 'drafts' ? 1 : 3} columnWrapperStyle={grid ? s.seamlessGridRow : undefined}
        data={rows} keyExtractor={row => row.kind + ':' + (row.kind === 'draft' ? row.draft.id : row.journey.id)} contentContainerStyle={grid ? s.accountGridContent : s.content} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={collection.refreshing} onRefresh={refresh} tintColor={colors.ink} />}
        renderItem={({ item, index }) => item.kind === 'draft' ? <ProfileDraftCard draft={item.draft} cover={coverOf(item.draft)} onDeleted={() => { setDeleteMessage('Draft deleted.'); refreshDrafts(); }} /> : <ProfileJourneyCard journey={item.journey} edgeToEdge separators={{ left: index % 3 !== 0, top: index >= 3 }} onPress={() => openJourney(item.journey.id)} />}
        ListHeaderComponent={<View style={grid ? s.accountInset : undefined}>
          <ProfileIdentity pending={pending} coverActive={coverShown} name={name} username={profile?.username || null} bio={bio} avatar={avatar}
            badge={journeys ? travellerLevel(journeys) : null}
            connections={userId ? <ProfileConnections key={userId} targetId={userId} name={name} compact onChanged={refreshStats}
              stats={{ journeys: journeys ? journeys.length : null, friends: counts?.friends ?? null, followers: counts?.followers ?? null }} /> : null} />
          {deleteMessage ? <Text accessibilityLiveRegion="polite" style={s.notice}>{deleteMessage}</Text> : null}
          <ProfileCollections publishedCount={journeys ? journeys.length : null} draftCount={drafts.data ? drafts.data.length : null} savedCount={tab === 'saved' && savedVisible && saved.data ? saved.data.length : null} selected={tab} onSelect={setTab} />
          {tab !== 'published' && <View style={s.section}><View style={s.sectionTop}><Text accessibilityRole="header" style={s.heading}>{collectionTitle}</Text><Text style={s.sectionNote}>{tab === 'drafts' ? 'Only you · Continue editing' : 'Only you · For later'}</Text></View></View>}
          {(error || auth.error) && <Text accessibilityRole="alert" style={ui.body}>{error || auth.error}</Text>}
          {collectionError && rows.length > 0 && <Message title="Couldn’t refresh journeys" body={collectionError} retry={retry} />}
        </View>}
        ListEmptyComponent={grid ? <View style={s.accountInset}>{emptyCollection}</View> : emptyCollection}
        ListFooterComponentStyle={grid ? s.accountInset : undefined}
        ListFooterComponent={<Pressable {...footerProtection} accessibilityRole="button" accessibilityLabel={'Refresh ' + collectionTitle.toLowerCase()} onPress={refresh} style={s.close}><Text style={ui.body}>↻ Refresh {tab === 'drafts' ? 'drafts' : tab === 'saved' ? 'saved journeys' : 'journeys'}</Text></Pressable>} />}
    {buddyAiEnabled() && <BuddyChatPanel accessToken={accessToken} userAvatar={avatar} userName={name} />}
    </View>
    <Modal visible={settings} transparent animationType="none" onRequestClose={() => { if (!busy) setSettings(false); }}>
      <View style={s.shade}><SafeAreaView edges={['bottom', 'left', 'right']} style={s.sheet}><ScrollView keyboardShouldPersistTaps="handled">
        <View style={s.settingsRow}><Text accessibilityRole="header" style={s.heading}>Account settings</Text><Pressable accessibilityRole="button" accessibilityLabel="Close account settings" disabled={busy} onPress={() => setSettings(false)} style={s.close}><Text style={s.heading}>×</Text></Pressable></View>
        {auth.session ? <SettingsGroup title="Account">
          {auth.session.user.email && <SettingsInfo first icon="mail" label={auth.session.user.email} />}
          <BlockedPeopleRow userId={auth.session.user.id} first={!auth.session.user.email} />
          <NotificationSettingsRow />
        </SettingsGroup> : <View style={{ marginBottom: 16 }}><Action label="Sign in or register" onPress={() => { setSettings(false); router.push('/auth'); }} /></View>}
        <SettingsGroup title="Buddy">
          <SettingsInfo first icon="smile" label="Show Buddy" hint="A tiny explorer for your adventures">
            <Switch trackColor={{ false: appTheme.border, true: appTheme.navigation }} thumbColor={appTheme.white} ios_backgroundColor={appTheme.border} accessibilityLabel="Buddy" accessibilityHint="Show or hide your little journey helper" style={{ minWidth: 48, minHeight: 48 }} disabled={!buddy.loaded} value={buddy.enabled} onValueChange={buddy.setEnabled} />
          </SettingsInfo>
          {auth.session && <SettingsRow icon="sliders" label="Travel preferences" onPress={() => setPreferences(true)} />}
          <SettingsRow icon="compass" label="Guide me" onPress={() => { setSettings(false); router.navigate({ pathname: '/discover', params: { guide: '1' } }); }} />
          <SettingsRow icon="rotate-ccw" label="Show Buddy greetings again" end="none" onPress={resetBuddyGreetings} />
        </SettingsGroup>
        {buddy.error && <Text accessibilityRole="alert" style={ui.body}>{buddy.error}</Text>}
        <SettingsGroup title="About"><PolicyRows /></SettingsGroup>
        {auth.session && <View style={{ gap: 12 }}>
          <Action disabled={busy} label={busy ? 'Signing out…' : 'Sign out'} secondary onPress={() => { void signOut(); }} />
          {error && <Text accessibilityRole="alert" style={ui.body}>{error}</Text>}
          <DeleteAccountRequest />
        </View>}
        <StorySheet visible={preferences && Boolean(auth.session)} title="Travel preferences" onClose={() => setPreferences(false)}><TravelPreferencesSettings /></StorySheet>
      </ScrollView></SafeAreaView></View>
    </Modal>
  </View></SafeAreaView>;
}
