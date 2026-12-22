import { darkPilotStyles } from '@/theme/dark-pilot';
import { primaryControl, raisedSurface } from '@/theme/mobile-theme';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/components/discovery/ui';
import type { ArrivalPrompt as Prompt } from '@/lib/journey/arrival';

// Default copy is the GPS arrival prompt; the Google Maps return check passes its own wording.
export function ArrivalPrompt({ prompt, onConfirm, onDismiss, title = 'Near ' + prompt.name + '?', note = 'GPS suggests you are nearby. Confirm to complete this stop.',
  confirmLabel = 'Confirm arrival', dismissLabel = 'Keep navigating', dismissA11y = 'Dismiss arrival and keep navigating', testID = 'arrival-prompt' }: {
  prompt: Pick<Prompt, 'name'>; onConfirm: () => void; onDismiss: () => void; title?: string; note?: string; confirmLabel?: string; dismissLabel?: string; dismissA11y?: string; testID?: string }) {
  return <View testID={testID} style={styles.panel}>
    <Text accessibilityRole="header" accessibilityLiveRegion="polite" accessibilityLabel={title} numberOfLines={2} style={styles.title}>{title}</Text>
    <Text style={styles.note}>{note}</Text>
    <View style={styles.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Confirm arrival at ' + prompt.name} onPress={onConfirm} style={styles.confirm}><Text style={styles.confirmText}>{confirmLabel}</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={dismissA11y} onPress={onDismiss} style={styles.dismiss}><Text style={styles.dismissText}>{dismissLabel}</Text></Pressable>
    </View>
  </View>;
}
const styles = darkPilotStyles(StyleSheet.create({
  panel: { ...raisedSurface, padding: 12, gap: 6, borderRadius: 18, backgroundColor: colors.paper, borderColor: colors.green, borderWidth: 1 },
  title: { color: colors.ink, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  note: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: 'row', gap: 8 },
  confirm: { ...primaryControl, flex: 1, minHeight: 48, padding: 8, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  dismiss: { flex: 1, minHeight: 48, padding: 8, borderRadius: 12, backgroundColor: colors.pale, justifyContent: 'center', alignItems: 'center' },
  confirmText: { color: colors.white, fontSize: 12, lineHeight: 18, textAlign: 'center', fontWeight: '600' },
  dismissText: { color: colors.ink, fontSize: 12, lineHeight: 18, textAlign: 'center', fontWeight: '600' },
}));
