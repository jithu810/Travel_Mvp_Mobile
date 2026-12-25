import { Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '@/components/discovery/ui';
import { darkPilotStyles } from '@/theme/dark-pilot';

export function Option({ label, accessibilityLabel, onPress, disabled = false, danger = false }: { label: string; accessibilityLabel?: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const s = safetyStyles;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.option, disabled && s.dim, pressed && s.dim]}><Text style={[s.optionText, danger && s.danger]}>{label}</Text></Pressable>;
}

export const safetyStyles = darkPilotStyles(StyleSheet.create({
  list: { gap: 10 },
  body: { fontSize: 14, lineHeight: 21, color: colors.muted },
  error: { fontSize: 13, color: '#F08A84' },
  option: { minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.pale },
  optionText: { fontSize: 15, fontWeight: '600', color: colors.ink },
  danger: { color: '#F08A84' },
  dim: { opacity: 0.55 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reason: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: colors.line },
  reasonOn: { backgroundColor: '#30264B', borderColor: '#C1ADFF' },
  reasonText: { fontSize: 14, color: colors.ink },
  input: { minHeight: 80, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.pale, color: colors.ink, fontSize: 14, textAlignVertical: 'top' },
  link: { minHeight: 48, justifyContent: 'center' },
  linkText: { fontSize: 14, fontWeight: '600', color: colors.green, textDecorationLine: 'underline' },
}));
