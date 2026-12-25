import { darkPilotStyles } from '@/theme/dark-pilot';
import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Action, ui as lightUi } from '@/components/discovery/ui';
import { useLoad } from '@/hooks/use-load';
import { useSessionState } from '@/hooks/session-context';
import { useBlockedCreators } from '@/hooks/use-blocked-creators';
import { loadPublicJourneyCard } from '@/lib/discovery/queries';
import { remixCredit, unavailableSourceCopy } from '@/lib/remix/model';
import { theme } from '@/theme/mobile-theme';

// Credits a remix's DIRECT parent only. One lightweight public-card lookup (no detail,
// no photo signing), so a private or withdrawn original reads as unavailable.
// - draft: private draft screen, credit plus the View original action
// - editor: one compact line in the draft editor header, no navigation away
// - published: "Remixed from" link on a published journey
export function SourceAttribution({ id, variant = 'draft', compact = false }: { id: string; variant?: 'draft' | 'editor' | 'published'; compact?: boolean }) {
  const s = lightStyles_s;
  const ui = lightUi;
  const router = useRouter();
  const loader = useCallback((signal: AbortSignal) => loadPublicJourneyCard(id, signal), [id]);
  const source = useLoad(loader);
  const blocked = useBlockedCreators(useSessionState().session?.user.id ?? null).ids;
  // A blocked creator's original reads as unavailable: no title, name or link.
  const original = source.data?.creatorId && blocked.has(source.data.creatorId) ? null : source.data;
  const open = () => router.push({ pathname: '/journey/[id]', params: { id } });
  if (variant === 'draft') return <View style={{ gap: 10 }}>
    <Text style={ui.body}>{source.loading ? 'Checking the original journey…' : remixCredit('Remix of', original)}</Text>
    {original && <Action label="View original journey" onPress={open} />}
    {source.error && <Action label="Retry source attribution" onPress={source.retry} />}
  </View>;
  if (variant === 'editor') {
    const text = source.loading ? 'Checking the original journey…' : remixCredit('Remix of', original);
    return source.error && !source.loading
      ? <Pressable accessibilityRole="button" accessibilityLabel={unavailableSourceCopy + ' Retry source attribution'} onPress={source.retry} style={s.retry}><Text numberOfLines={1} style={s.editor}>{unavailableSourceCopy} Retry ↻</Text></Pressable>
      : <Text numberOfLines={1} style={s.editor} accessibilityLiveRegion="polite">{text}</Text>;
  }
  const text = source.loading ? 'Checking the original journey…' : remixCredit('Remixed from', original);
  return original
    ? <Pressable accessibilityRole="link" accessibilityLabel={text} accessibilityHint="Opens the original journey" onPress={open} style={({ pressed }) => [s.published, compact && s.compactPublished, pressed && { opacity: 0.7 }]}>
      <Text numberOfLines={2} style={[s.publishedText, compact && s.compactText]}>{text} <Text style={s.link}>↗</Text></Text>
    </Pressable>
    : <View style={[s.published, compact && s.compactPublished]}>
      <Text numberOfLines={2} style={[s.publishedText, compact && s.compactText]}>{text}</Text>
      {source.error && !source.loading && <Pressable accessibilityRole="button" accessibilityLabel="Retry source attribution" onPress={source.retry} style={s.retry}><Text style={s.link}>Retry ↻</Text></Pressable>}
    </View>;
}
const lightStyles_s = darkPilotStyles(StyleSheet.create({
  editor: { color: theme.accent, fontSize: 11, lineHeight: 16, fontWeight: '600' },
  retry: { minHeight: 32, justifyContent: 'center' },
  published: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  compactPublished: { minHeight: 32 }, compactText: { fontSize: 10, lineHeight: 14 },
  publishedText: { flex: 1, minWidth: 0, color: theme.muted, fontSize: 12, lineHeight: 18 },
  link: { color: theme.accent, fontSize: 12, lineHeight: 18, fontWeight: '600' },
}));
