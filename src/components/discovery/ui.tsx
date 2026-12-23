import { usePilotColor, darkPilotStyles } from '@/theme/dark-pilot';
import { theme, primaryControl } from '@/theme/mobile-theme';
import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useBuddyProtectedBounds } from '@/hooks/use-buddy-geometry';

export const colors = { paper: theme.background, ink: theme.text, muted: theme.muted, green: theme.accent, line: theme.border, white: theme.white, pale: theme.lavender };

export function ScreenHeader({ title, back = false, right, compact = false }: { title: string; back?: boolean; right?: ReactNode; compact?: boolean }) {
  const ui = lightUi;
  const router = useRouter();
  const protection = useBuddyProtectedBounds();
  return <View {...protection} style={[ui.header, compact && ui.compactHeader]}>
    {back ? <Pressable accessibilityRole="button" accessibilityLabel="Go back"
      onPress={() => router.canGoBack() ? router.back() : router.replace('/discover')} style={[ui.back, compact && ui.compactBack]}>
      <Text style={ui.backText}>‹</Text>
    </Pressable> : <View style={ui.logo}><Text style={ui.logoText}>JC</Text></View>}
    <Text numberOfLines={1} style={ui.headerTitle}>{title}</Text>{right}
  </View>;
}
export function Action({ label, onPress, disabled = false, accessibilityLabel, secondary = false, compact = false, vibrant = false, memorySheet = false, destructive = false }: { label: string; onPress: () => void; disabled?: boolean; accessibilityLabel?: string; secondary?: boolean; compact?: boolean; vibrant?: boolean; memorySheet?: boolean; destructive?: boolean }) {
  const ui = lightUi;
  const color = usePilotColor();
  const protection = useBuddyProtectedBounds();
  return <Pressable {...protection} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} disabled={disabled} accessibilityState={{ disabled }} onPress={onPress} style={({ pressed }) => [ui.action, vibrant && ui.vibrantAction, memorySheet && ui.memoryAction, secondary && { backgroundColor: color(colors.pale, 'background'), experimental_backgroundImage: 'none', borderColor: color(colors.line, 'border'), boxShadow: 'none' }, destructive && { backgroundColor: 'transparent', experimental_backgroundImage: 'none', borderWidth: 1, borderColor: color('#9A3B32', 'border'), boxShadow: 'none' }, (pressed || disabled) && { opacity: 0.75 }, compact && { minWidth: 48, minHeight: memorySheet ? 50 : 48, paddingHorizontal: 14 }]}>
    <Text style={[ui.actionLabel, vibrant && ui.vibrantLabel, memorySheet && ui.memoryLabel, secondary && { color: color(colors.ink) }, destructive && { color: color('#9A3B32') }]}>{label}</Text>
  </Pressable>;
}
export function Message({ title, body, retry, action = 'Try again' }: { title: string; body: string; retry?: () => void; action?: string }) {
  const ui = lightUi;
  return <View style={ui.message} accessibilityLiveRegion="polite">
    <Text style={ui.messageTitle}>{title}</Text><Text style={ui.body}>{body}</Text>
    {retry && <Action label={action} onPress={retry} />}
  </View>;
}
export function LoadingCards() {
  const pilotColor = usePilotColor();
  const ui = lightUi;
  return <View accessibilityLabel="Loading public journeys" accessibilityRole="progressbar" style={ui.loading}>
    <ActivityIndicator color={pilotColor(colors.ink)} /><Text style={ui.body}>Finding your next journey…</Text>
    {[0, 1].map(item => <View key={item} style={ui.skeleton}><View style={ui.skeletonImage} /><View style={ui.skeletonLine} /><View style={[ui.skeletonLine, { width: '55%' }]} /></View>)}
  </View>;
}
const lightUi = darkPilotStyles(StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper, experimental_backgroundImage: theme.backgroundGradient },
  page: { width: '100%', maxWidth: 560, flex: 1, alignSelf: 'center' },
  list: { paddingHorizontal: 22, paddingBottom: 30, flexGrow: 1 },
  header: { minHeight: 76, paddingHorizontal: 22, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  compactHeader: { minHeight: 56, paddingVertical: 6, paddingHorizontal: 16, gap: 10 },
  compactBack: { width: 48, height: 48, borderRadius: 14 },
  logo: { backgroundColor: colors.ink, width: 38, height: 38, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  logoText: { color: colors.paper, fontWeight: '700', fontSize: 15 },
  headerTitle: { flex: 1, color: colors.ink, fontWeight: '600', fontSize: 18 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.pale },
  backText: { fontSize: 34, lineHeight: 38, color: colors.ink },
  eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.8, color: colors.green },
  heading: { fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -1, color: colors.ink },
  sectionTitle: { fontSize: 21, lineHeight: 28, fontWeight: '700', color: colors.ink },
  body: { color: colors.muted, fontSize: 14, lineHeight: 22 },
  action: { ...primaryControl, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  memoryAction: { ...primaryControl, minHeight: 50, borderRadius: 24 },
  memoryLabel: { fontSize: 18, fontWeight: '600' },
  vibrantAction: { ...primaryControl, borderRadius: 24 },
  vibrantLabel: { fontSize: 16, fontWeight: '600', textShadowColor: 'rgba(79, 22, 23, 0.3)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  actionLabel: { fontSize: 14, color: colors.white, fontWeight: '600' },
  message: { paddingVertical: 36, gap: 14 },
  messageTitle: { fontSize: 21, color: colors.ink, fontWeight: '600', lineHeight: 27 },
  loading: { gap: 14, paddingTop: 12 },
  skeleton: { backgroundColor: colors.white, paddingBottom: 20, borderRadius: 22, overflow: 'hidden', gap: 14 },
  skeletonImage: { aspectRatio: 1.9, backgroundColor: colors.line },
  skeletonLine: { height: 14, width: '80%', backgroundColor: colors.line, marginHorizontal: 18, borderRadius: 7 },
  footer: { paddingVertical: 24, gap: 14 },
}));

export const ui = lightUi;
