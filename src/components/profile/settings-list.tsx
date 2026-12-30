import Feather from '@expo/vector-icons/Feather';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/components/discovery/ui';
import { darkPilotStyles } from '@/theme/dark-pilot';

// Account settings: a titled card with one quiet row per item.
export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return <View style={s.group}><Text accessibilityRole="header" style={s.title}>{title}</Text><View style={s.card}>{children}</View></View>;
}

type Row = { icon: ComponentProps<typeof Feather>['name']; label: string; hint?: string; first?: boolean };
function RowCopy({ icon, label, hint }: Row) {
  return <><Feather name={icon} size={18} accessible={false} style={s.icon} />
    <View style={s.copy}><Text style={s.label}>{label}</Text>{hint && <Text style={s.hint}>{hint}</Text>}</View></>;
}
/** A row that only shows something, optionally with a control such as a switch at the end. */
export function SettingsInfo({ first, children, ...row }: Row & { children?: ReactNode }) {
  return <View style={[s.row, !first && s.line]}><RowCopy {...row} />{children}</View>;
}
/** `end` says what a tap does: open more here, leave for the browser, or just act. */
export function SettingsRow({ first, onPress, end = 'open', ...row }: Row & { onPress: () => void; end?: 'open' | 'browser' | 'none' }) {
  return <Pressable accessibilityRole={end === 'browser' ? 'link' : 'button'} accessibilityLabel={row.label} accessibilityHint={row.hint} onPress={onPress} style={({ pressed }) => [s.row, !first && s.line, pressed && s.pressed]}>
    <RowCopy {...row} />{end !== 'none' && <Feather name={end === 'browser' ? 'external-link' : 'chevron-right'} size={18} accessible={false} style={s.icon} />}
  </Pressable>;
}

const s = darkPilotStyles(StyleSheet.create({
  group: { gap: 6, marginBottom: 16 },
  title: { paddingHorizontal: 4, color: colors.muted, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  card: { overflow: 'hidden', borderWidth: 1, borderColor: colors.line, borderRadius: 20, backgroundColor: colors.pale },
  row: { minHeight: 52, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  line: { borderTopWidth: 1, borderColor: colors.line },
  copy: { flex: 1, minWidth: 0, gap: 1 },
  label: { color: colors.ink, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  icon: { color: colors.muted },
  pressed: { opacity: 0.6 },
}));
