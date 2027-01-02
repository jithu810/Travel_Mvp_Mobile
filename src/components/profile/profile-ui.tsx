import { DeleteDraftAction } from '@/components/delete-draft-action';
import { useCallback, useState, type ReactNode } from 'react';
import Feather from '@expo/vector-icons/Feather';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image, Platform, Pressable, StatusBar, Text, useWindowDimensions, View } from 'react-native';
import { JourneyPhoto } from '@/components/discovery/journey-photo';
import { ThumbnailPhoto } from '@/components/discovery/thumbnail-photo';
import { JourneyArt } from '@/components/art/journey-art';
import { artSeed } from '@/lib/art/journey-art';
import { journeyFacts } from '@/lib/discovery/model';
import { profileUIStyles as s } from './profile-styles';
import { RouteCover } from './route-cover';
import type { PublicJourney } from '@/types/journey';
import { draftRemixCredit, type RemixSource } from '@/lib/remix/model';
import { useBuddyProtectedBounds } from '@/hooks/use-buddy-geometry';
export { profileStyles } from './profile-styles';

// `cover`: the page below starts with the route cover, so the bar takes its colour and drops the app name.
// On someone else's profile the menu takes the place of settings (Account is in the bottom bar).
export function ProfileHeader({ onSettings, onMore, cover = false }: { onSettings: () => void; onMore?: () => void; cover?: boolean }) {
  const router = useRouter();
  useFocusEffect(useCallback(() => {
    if (Platform.OS === 'web') return;
    const entry = StatusBar.pushStackEntry({ barStyle: 'light-content' });
    return () => StatusBar.popStackEntry(entry);
  }, []));
  const protection = useBuddyProtectedBounds();
  return <SafeAreaView edges={['top']} style={[s.headerSafe, cover && s.headerCover]}><View {...protection} style={s.toolbar}>
    <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace('/discover')} style={({ pressed }) => [s.tool, pressed && s.pressed]}><Text style={s.back}>‹</Text></Pressable>
    {cover ? <View style={s.brand} /> : <><Image source={require('../../../assets/journey-creator-logo.png')} accessible={false} style={s.logo} />
      <Text numberOfLines={1} style={s.brand}>Journey Buddy</Text></>}
    {onMore ? <Pressable accessibilityRole="button" accessibilityLabel="Report or block this person" onPress={onMore} style={({ pressed }) => [s.tool, pressed && s.pressed]}><Text style={s.gear}>⋯</Text></Pressable>
      : <Pressable accessibilityRole="button" accessibilityLabel="Account settings" onPress={onSettings} style={({ pressed }) => [s.tool, !cover && s.settingsTool, pressed && s.pressed]}><Text style={s.gear}>⚙</Text></Pressable>}
  </View></SafeAreaView>;
}

export type { ProfileIdentityStats } from './profile-stats-row';
export type ProfileBadge = { label: string; level: 1 | 2 | 3 | 4 };

// Order: route cover, photo over its edge, name, handle + level, bio, then `connections` (counts row + buttons, owned by ProfileConnections).
// `coverActive` is false while the cover is scrolled away. `pending`: nothing is known yet, so grey shapes hold the place.
export function ProfileIdentity({ name, username, bio, avatar, count = null, connections, badge, coverActive = true, pending = false }: {
  name: string; username?: string | null; bio?: string | null; avatar?: string | null; count?: number | null; connections?: ReactNode; badge?: ProfileBadge | null; coverActive?: boolean; pending?: boolean;
}) {
  const { width } = useWindowDimensions();
  const size = width < 360 ? 84 : 92;
  const [expandedBio, setExpandedBio] = useState<string | null>(null);
  const bioExpanded = expandedBio === bio;
  const protection = useBuddyProtectedBounds();
  return <View {...protection} style={s.identity}>
    <View style={s.cover}><RouteCover active={coverActive} /></View>
    <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      {pending ? null : avatar ? <JourneyPhoto uri={avatar} ratio={1} thumbnail label={name + ' avatar'} /> : <Text accessibilityLabel={name + ' avatar placeholder'} style={s.initial}>{name.slice(0, 1).toUpperCase()}</Text>}
    </View>
    {pending ? <View accessible accessibilityLabel="Loading your profile" style={s.identityCopy}>
      <View style={s.pendingName} /><View style={s.pendingHandle} />
    </View> : <View style={s.identityCopy}>
      <Text accessibilityRole="header" accessibilityLabel={name} numberOfLines={2} style={s.name}>{name}</Text>
      <View style={s.handleRow}>
        {username && <Text style={s.handle}>@{username}</Text>}
        {badge && <View accessible accessibilityLabel={'Traveller level: ' + badge.label} style={s.badge}>
          <Feather name="award" size={13} accessible={false} style={s.badgeIcon} /><Text accessible={false} style={s.badgeText}>{badge.label}</Text>
        </View>}
      </View>
    </View>}
    {bio && <Text numberOfLines={bio.length > 90 && !bioExpanded ? 2 : undefined} style={s.bio}>{bio}</Text>}
    {bio && bio.length > 90 && <Pressable accessibilityRole="button" accessibilityLabel={bioExpanded ? 'Show less biography' : 'Read full biography'} accessibilityState={{ expanded: bioExpanded }} onPress={() => setExpandedBio(bioExpanded ? null : bio)} style={({ pressed }) => [s.bioToggle, pressed && s.pressed]}><Text style={s.bioToggleText}>{bioExpanded ? 'Less' : 'More'}</Text></Pressable>}
    {connections}
    {count !== null && <Text style={s.count}>{count} public {count === 1 ? 'journey' : 'journeys'}</Text>}
  </View>;
}

export type ProfileCollection = 'published' | 'saved' | 'drafts';
// Visitors see only public collections; omit `items` for the full owner set.
export function ProfileCollections({ publishedCount, draftCount, savedCount = null, selected, onSelect, items }: {
  publishedCount: number | null; draftCount: number | null; savedCount?: number | null; selected: ProfileCollection; onSelect: (tab: ProfileCollection) => void; items?: readonly ProfileCollection[];
}) {
  const protection = useBuddyProtectedBounds();
  if (items && items.length < 2) return null; // Nothing to choose between.
  return <View {...protection} accessibilityRole="tablist" style={s.collections}>
    {([{ key: 'published', count: publishedCount, icon: 'grid', label: 'Published journeys' },
      { key: 'saved', count: savedCount, icon: 'bookmark', label: 'Private saved journeys' },
      { key: 'drafts', count: draftCount, icon: 'edit', label: 'Private drafts' }] as const).filter(item => !items || items.includes(item.key)).map(item => <Pressable key={item.key}
      accessibilityRole="tab" accessibilityLabel={items && item.count === null ? item.label : item.label + ', ' + (item.count === null ? 'count unavailable' : item.count)} accessibilityState={{ selected: selected === item.key }}
      onPress={() => onSelect(item.key)} style={({ pressed }) => [s.collection, selected === item.key && s.selectedCollection, pressed && s.pressed]}>
      <Feather name={item.icon} size={22} accessible={false} style={[s.collectionIcon, selected === item.key && s.selectedCollectionText]} />
    </Pressable>)}
  </View>;
}

export function ProfileJourneyCard({ journey, onPress, edgeToEdge = false, separators }: { journey: PublicJourney; onPress?: () => void; edgeToEdge?: boolean; separators?: { left: boolean; top: boolean } }) {
  const router = useRouter();
  const protection = useBuddyProtectedBounds();
  return <Pressable {...protection} accessibilityRole="button" accessibilityLabel={'Open journey: ' + journey.title + ', ' + journey.destination + ', ' + journeyFacts(journey)}
    onPress={onPress ?? (() => router.push({ pathname: '/journey/[id]', params: { id: journey.id } }))} style={({ pressed }) => [s.card, s.journeyCard, edgeToEdge && s.edgeToEdgeCard, pressed && s.pressed]}>
    <View style={[s.thumbnail, edgeToEdge && s.portraitThumbnail]}><ThumbnailPhoto uri={journey.cover} thumbnailUri={journey.coverThumbnail} ratio={1} fill={edgeToEdge} label={journey.title + ' cover photo'}
      fallback={<JourneyArt seed={artSeed(journey.id, journey.stops)} stops={journey.stops} compact />} /></View>
    <View pointerEvents="none" style={s.gridCopy}>
      <Text numberOfLines={2} style={s.gridTitle}>{journey.title}</Text>
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.gridMetrics}>
        {!!journey.durationDays && <View style={s.gridMetric}><Feather name="calendar" size={10} accessible={false} color="#FFFFFF" /><Text style={s.gridFacts}>{journey.durationDays}</Text></View>}
        <View style={s.gridMetric}><Feather name="map-pin" size={10} accessible={false} color="#FFFFFF" /><Text style={s.gridFacts}>{journey.stops.length}</Text></View>
      </View>
    </View>
    {edgeToEdge && separators && <View pointerEvents="none" accessible={false} style={[s.tileSeams, { borderLeftWidth: separators.left ? 1 : 0, borderTopWidth: separators.top ? 1 : 0 }]} />}
  </Pressable>;
}

export function ProfileDraftCard({ draft, cover = null, onDeleted }: { cover?: string | null; draft: { id: string; title: string; sourceId?: string; source?: RemixSource | null }; onDeleted: () => void }) {
  const router = useRouter();
  const protection = useBuddyProtectedBounds();
  return <View {...protection} style={s.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={'Continue: ' + draft.title + (draft.sourceId ? ', ' + draftRemixCredit(draft.source) : '')} onPress={() => router.push({ pathname: '/create', params: { draft: draft.id } })}
      style={({ pressed }) => [s.draftMain, pressed && s.pressed]}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={[s.draftPlaceholder, { overflow: 'hidden' }]}>{cover ? <JourneyPhoto uri={cover} fill thumbnail label="Draft cover" /> : <Text style={s.draftSymbol}>↗</Text>}</View>
      <View style={s.cardCopy}><Text numberOfLines={2} style={s.cardTitle}>{draft.title}</Text>{draft.sourceId && <Text testID="draft-remix-credit" numberOfLines={1} style={s.remixCredit}>{draftRemixCredit(draft.source)}</Text>}<Text style={s.continueText}>Continue editing →</Text></View>
    </Pressable>
    <View style={s.draftFooter}><Text style={s.privateLabel}>Private draft</Text><DeleteDraftAction draft={draft} onDeleted={onDeleted} /></View>
  </View>;
}
