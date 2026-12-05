import { Pressable, Text, View } from 'react-native';
import { profileUIStyles as s } from './profile-styles';

export type ProfileIdentityStats = { journeys: number | null; friends: number | null; followers: number | null };
const statItems = [
  { id: 'journeys', one: 'journey', many: 'journeys', title: 'Journeys' },
  { id: 'friends', one: 'buddy', many: 'buddies', title: 'Buddies' },
  { id: 'followers', one: 'follower', many: 'followers', title: 'Followers' },
] as const;

// Journeys · Buddies · Followers. Only Buddies can be tappable (owner): `onOpenBuddies` opens the Buddies sheet.
export function ProfileStatsRow({ stats, onOpenBuddies, buddiesDisabled = false }: { stats: ProfileIdentityStats; onOpenBuddies?: () => void; buddiesDisabled?: boolean }) {
  return <View style={s.statsRow}>
    {statItems.map(item => {
      const value = stats[item.id];
      const label = value === null ? item.title + ', count unavailable' : value + ' ' + (value === 1 ? item.one : item.many);
      const body = <><Text accessible={false} style={s.statValue}>{value === null ? '—' : value}</Text><Text accessible={false} style={s.statLabel}>{item.title}</Text></>;
      if (item.id === 'friends' && onOpenBuddies) return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Opens your buddies and buddy requests"
        accessibilityState={{ disabled: buddiesDisabled }} disabled={buddiesDisabled} onPress={onOpenBuddies}
        style={({ pressed }) => [s.stat, { minHeight: 48 }, buddiesDisabled && s.statDisabled, pressed && s.pressed]}>{body}</Pressable>;
      return <View key={item.id} accessible accessibilityLabel={label} style={s.stat}>{body}</View>;
    })}
  </View>;
}
