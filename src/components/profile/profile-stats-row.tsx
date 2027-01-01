import { Pressable, Text, View } from 'react-native';
import { profileUIStyles as s } from './profile-styles';

export type ProfileIdentityStats = { journeys: number | null; friends: number | null; followers: number | null };
const statItems = [
  { id: 'journeys', one: 'journey', many: 'journeys', title: 'Journeys' },
  { id: 'friends', one: 'buddy', many: 'buddies', title: 'Buddies' },
  { id: 'followers', one: 'follower', many: 'followers', title: 'Followers' },
  { id: 'following', one: 'following', many: 'following', title: 'Following' },
] as const;

// Journeys · Buddies · Followers, and Following for the owner. Only the owner's Buddies and Following can be tapped: they open their lists.
export function ProfileStatsRow({ stats, owner, disabled = false }: { stats: ProfileIdentityStats; owner?: { following: number | null; onOpen: (list: 'friends' | 'following') => void }; disabled?: boolean }) {
  return <View style={s.statsRow}>
    {statItems.map(item => {
      if (item.id === 'following' && !owner) return null;
      const value = item.id === 'following' ? owner?.following ?? null : stats[item.id], list = item.id;
      const label = value === null ? item.title + ', count unavailable' : value + ' ' + (value === 1 ? item.one : item.many);
      const body = <><Text accessible={false} style={s.statValue}>{value === null ? '—' : value}</Text><Text accessible={false} style={s.statLabel}>{item.title}</Text></>;
      if (owner && (list === 'friends' || list === 'following')) return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={list === 'friends' ? 'Opens your buddies and buddy requests' : 'Opens the people you follow'}
        accessibilityState={{ disabled }} disabled={disabled} onPress={() => owner.onOpen(list)}
        style={({ pressed }) => [s.stat, { minHeight: 48 }, disabled && s.statDisabled, pressed && s.pressed]}>{body}</Pressable>;
      return <View key={item.id} accessible accessibilityLabel={label} style={s.stat}>{body}</View>;
    })}
  </View>;
}
