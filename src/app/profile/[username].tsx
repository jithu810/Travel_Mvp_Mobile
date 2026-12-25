import { BrandedLoading } from '@/components/branded-loading';
import { useBuddyScreen } from '@/hooks/use-journey-buddy';
import { useBuddyScroll } from '@/hooks/use-buddy-geometry';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, Message, ui } from '@/components/discovery/ui';
import { ProfileCollections, ProfileHeader, ProfileIdentity, ProfileJourneyCard as JourneyCard, type ProfileCollection, profileStyles as s } from '@/components/profile/profile-ui';
import { useSessionState } from '@/hooks/session-context';
import { useProfileSafety } from '@/components/safety/profile-safety';
import { useLoad } from '@/hooks/use-load';
import { loadProfileStats, loadPublicProfile } from '@/lib/profile/queries';
import { travellerLevel } from '@/lib/profile/badge';
import { ProfileConnections } from '@/components/profile/profile-connections';
import { ProfileMemoryMap } from '@/components/profile/profile-memory-map';
import { journeyFeedSessions } from '@/lib/discovery/journey-feed-session';

// Visitors see the public collections only; the owner also gets links to their private Saved/Drafts on Account.
const visitorCollections = ['published', 'map'] as const;
const ownerCollections = ['published', 'saved', 'drafts', 'map'] as const;

export default function CreatorProfileScreen() {
  const params = useLocalSearchParams<{ username: string | string[] }>();
  const handle = typeof params.username === 'string' ? params.username : '';
  const router = useRouter(), auth = useSessionState();
  const loader = useCallback((signal: AbortSignal) => loadPublicProfile(handle, signal), [handle]);
  const state = useLoad(loader), value = state.data;
  const refresh = state.refresh;
  // Follower counts load beside the profile and fail soft: null shows a dash, never an error.
  const profileId = value?.profile.id;
  const safety = useProfileSafety(value?.profile);
  const statsLoader = useCallback((signal: AbortSignal) => {
    void safety.blocked; // A block or unblock changes the follower counts.
    return profileId ? loadProfileStats(profileId, signal) : Promise.resolve(null);
  }, [profileId, safety.blocked]);
  const stats = useLoad(statsLoader), refreshStats = stats.refresh;
  // Map is a view of the same published profile; it loads lazily inside its component
  // and refreshes with this profile: focus is soft (45 s cache), pull-to-refresh forces.
  const [selectedTab, setTab] = useState<'published' | 'map'>('published');
  // A blocked person's journeys, map and connection buttons are not shown.
  const tab = safety.blocked ? 'published' : selectedTab;
  const scroll = useBuddyScroll(true, tab);
  useBuddyScreen({ floating: tab !== 'map', suppressed: tab !== 'map' || !value });
  const [listHeight, setListHeight] = useState(0), [headerHeight, setHeaderHeight] = useState(0), [mapOnScreen, setMapOnScreen] = useState(false);
  const listOffset = useRef(0);
  const mapHeight = Math.max(160, listHeight - headerHeight - 6);
  useEffect(() => { setMapOnScreen(listOffset.current + listHeight > headerHeight + 6 && listOffset.current < headerHeight + 6 + mapHeight); }, [listHeight, headerHeight, mapHeight]);
  const [mapRefresh, setMapRefresh] = useState(0), [mapReload, setMapReload] = useState(0);
  const activeTab = useRef(tab);
  useEffect(() => { activeTab.current = tab; }, [tab]);
  useFocusEffect(useCallback(() => { refresh(); refreshStats(); if (activeTab.current === 'map') setMapRefresh(value => value + 1); }, [refresh, refreshStats]));
  const refreshAll = () => { state.refresh(); refreshStats(); if (tab === 'map') setMapReload(value => value + 1); };
  const viewerId = auth.session?.user.id;
  const owner = Boolean(value && viewerId === value.profile.id);
  const selectCollection = (next: ProfileCollection) => {
    if (next === 'published' || next === 'map') setTab(next);
    else if (owner) router.push({ pathname: '/account', params: { collection: next } });
  };
  // Same vertical post viewer as Account, in this profile's grid order.
  // Wait for session restore: the feed looks the session up under the settled viewer id.
  const openJourney = (id: string) => {
    if (auth.loading) return;
    const session = journeyFeedSessions.create((value?.journeys || []).map(journey => journey.id), id, viewerId || 'anonymous', { fullCollection: true });
    if (session) router.push({ pathname: '/journey-feed', params: { session } });
  };
  const name = value ? value.profile.displayName || value.profile.username : '';
  return <SafeAreaView edges={['left', 'right', 'bottom']} style={ui.safe}><View style={ui.page}>
    <ProfileHeader onSettings={() => router.push('/account')} onMore={safety.onMore} />
    <View style={{ flex: 1, minHeight: 0 }} onLayout={event => { const next = event.nativeEvent.layout.height;if (next > 0) setListHeight(previous => previous === next ? previous : next); }}>
    {state.loading ? <BrandedLoading message="Opening this travel journal…" /> : !value
      ? <View style={s.content}><Message title={state.error ? 'A small detour' : 'Creator unavailable'} body={state.error || 'This public creator profile could not be found.'} retry={state.retry} /></View>
      : <FlatList {...scroll} key="journey-grid-3" numColumns={3} columnWrapperStyle={s.seamlessGridRow} data={safety.blocked || tab === 'map' ? [] : value.journeys} keyExtractor={journey => journey.id}
        contentContainerStyle={tab === 'map' ? [s.accountGridContent, { paddingBottom: 0 }] : s.accountGridContent} showsVerticalScrollIndicator={false}
        onScroll={event => { scroll.onScroll(event);listOffset.current = event.nativeEvent.contentOffset.y;setMapOnScreen(listOffset.current + listHeight > headerHeight + 6 && listOffset.current < headerHeight + 6 + mapHeight); }} scrollEventThrottle={32}
        renderItem={({ item, index }) => <JourneyCard journey={item} edgeToEdge separators={{ left: index % 3 !== 0, top: index >= 3 }} onPress={() => openJourney(item.id)} />}
        refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={refreshAll} tintColor={colors.ink} />}
        ListHeaderComponent={<View style={s.accountInset} onLayout={event => { const next = event.nativeEvent.layout.height;if (next > 0) setHeaderHeight(previous => previous === next ? previous : next); }}>
          {state.error && <Message title="Couldn’t refresh this profile" body={state.error} retry={state.refresh} />}
          <ProfileIdentity name={name} username={value.profile.username} bio={value.profile.bio} avatar={value.profile.avatar} badge={travellerLevel(value.journeys)}
            connections={safety.blocked ? undefined : <ProfileConnections key={value.profile.id} targetId={value.profile.id} name={name} compact onChanged={refreshStats}
              stats={{ journeys: value.journeys.length, friends: stats.data?.friends ?? null, followers: stats.data?.followers ?? null }} />} />
          {!safety.blocked && <ProfileCollections items={owner ? ownerCollections : visitorCollections} publishedCount={value.journeys.length} draftCount={null} selected={tab} onSelect={selectCollection} />}
        </View>}
        ListEmptyComponent={safety.blocked ? <View style={s.accountInset}>{safety.notice}</View> : tab === 'map' ? <ProfileMemoryMap key={value.profile.id} ownerId={value.profile.id} refreshKey={mapRefresh} reloadKey={mapReload} owner={owner} fullBleed mapHeight={mapHeight} onScreen={mapOnScreen} journeyCovers={value.journeys} />
          : <View style={s.accountInset}><Message title="No public journeys yet" body="This creator hasn’t shared a public journey here yet." /></View>} />}
    </View>
    {safety.sheet}
  </View></SafeAreaView>;
}
