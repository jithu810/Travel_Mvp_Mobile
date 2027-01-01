import { BrandedLoading } from '@/components/branded-loading';
import { useBuddyScreen } from '@/hooks/use-journey-buddy';
import { useBuddyScroll } from '@/hooks/use-buddy-geometry';
import { useCoverScroll } from '@/hooks/use-cover-scroll';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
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
import { PushReminderBar } from '@/components/notifications/push-cards';
import { journeyFeedSessions } from '@/lib/discovery/journey-feed-session';

// Visitors see the public collections only; the owner also gets links to their private Saved/Drafts on Account.
const visitorCollections = ['published'] as const;
const ownerCollections = ['published', 'saved', 'drafts'] as const;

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
  const scroll = useBuddyScroll(true, 'published'), { onCoverScroll, coverShown } = useCoverScroll(scroll.onScroll);
  // The push reminder floats over this screen; leaving the profile removes it.
  const [reminderFor, setReminderFor] = useState<string | null>(null);
  const closeReminder = useCallback(() => setReminderFor(null), []);
  // The floating Buddy stays off profiles; the one on the cover is artwork.
  useBuddyScreen({ floating: true, suppressed: true });
  useFocusEffect(useCallback(() => { refresh(); refreshStats(); return closeReminder; }, [refresh, refreshStats, closeReminder]));
  const refreshAll = () => { state.refresh(); refreshStats(); };
  const viewerId = auth.session?.user.id;
  const owner = Boolean(value && viewerId === value.profile.id);
  const selectCollection = (next: ProfileCollection) => {
    if (next !== 'published' && owner) router.push({ pathname: '/account', params: { collection: next } });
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
    <ProfileHeader onSettings={() => router.push('/account')} onMore={safety.onMore} cover={Boolean(value) && !state.loading} />
    <View style={{ flex: 1, minHeight: 0 }}>
    {state.loading ? <BrandedLoading message="Opening this travel journal…" /> : !value
      ? <View style={s.content}><Message title={state.error ? 'A small detour' : 'Creator unavailable'} body={state.error || 'This public creator profile could not be found.'} retry={state.retry} /></View>
      : <FlatList {...scroll} onScroll={onCoverScroll} key="journey-grid-3" numColumns={3} columnWrapperStyle={s.seamlessGridRow} data={safety.blocked ? [] : value.journeys} keyExtractor={journey => journey.id}
        contentContainerStyle={s.accountGridContent} showsVerticalScrollIndicator={false}
        renderItem={({ item, index }) => <JourneyCard journey={item} edgeToEdge separators={{ left: index % 3 !== 0, top: index >= 3 }} onPress={() => openJourney(item.id)} />}
        refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={refreshAll} tintColor={colors.ink} />}
        ListHeaderComponent={<View style={[s.accountInset, !owner && { paddingBottom: 12 }]}>
          <ProfileIdentity coverActive={coverShown} name={name} username={value.profile.username} bio={value.profile.bio} avatar={value.profile.avatar} badge={travellerLevel(value.journeys)}
            connections={safety.blocked ? undefined : <ProfileConnections key={value.profile.id} targetId={value.profile.id} name={name} compact onChanged={refreshStats} onReminder={() => setReminderFor(value.profile.id)}
              stats={{ journeys: value.journeys.length, friends: stats.data?.friends ?? null, followers: stats.data?.followers ?? null }} />} />
          {state.error && <Message title="Couldn’t refresh this profile" body={state.error} retry={state.refresh} />}
          {!safety.blocked && <ProfileCollections items={owner ? ownerCollections : visitorCollections} publishedCount={value.journeys.length} draftCount={null} selected="published" onSelect={selectCollection} />}
        </View>}
        ListEmptyComponent={safety.blocked ? <View style={s.accountInset}>{safety.notice}</View>
          : <View style={s.accountInset}><Message title="No public journeys yet" body="This creator hasn’t shared a public journey here yet." /></View>} />}
    {profileId && reminderFor === profileId ? <PushReminderBar onClose={closeReminder} /> : null}
    </View>
    {safety.sheet}
  </View></SafeAreaView>;
}
