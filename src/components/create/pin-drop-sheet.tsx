import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Place } from '@/lib/create/model';

export type PinDropSheetProps = {
  /** Camera start only. Search results are never saved; the saved point is the pin. */
  initial: { latitude: number; longitude: number };
  initialName: string;
  onConfirm: (place: Place) => void;
  onCancel: () => void;
};

/** Web fallback: no map, so a pin cannot be placed. It never confirms the searched point; cancel only. */
export function PinDropSheet({ initialName, onCancel }: PinDropSheetProps) {
  return <Modal visible transparent animationType="none" onRequestClose={onCancel}>
    <SafeAreaView style={s.overlay}>
      <View accessibilityViewIsModal style={s.panel}>
        <Text accessibilityRole="header" style={s.title}>Place your pin</Text>
        <Text style={s.note}>Pin placement needs the mobile app. The searched area is not saved as your place on web.</Text>
        <Text style={s.label}>Place name</Text>
        <Text accessibilityLabel="Pin name" style={s.note}>{initialName}</Text>
        <View style={s.row}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={onCancel} style={s.button}><Text style={s.buttonText}>Cancel</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Use this spot" accessibilityState={{ disabled: true }} disabled style={[s.button, s.primary, s.dim]}><Text style={[s.buttonText, s.primaryText]}>Use this spot</Text></Pressable>
        </View>
      </View>
    </SafeAreaView>
  </Modal>;
}
const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(15, 24, 43, 0.5)' },
  panel: { gap: 10, padding: 16, borderRadius: 24, backgroundColor: '#EDF1F8', maxWidth: 560, width: '100%', alignSelf: 'center' },
  title: { color: '#101B2E', fontSize: 22, lineHeight: 28, fontWeight: '700' },
  note: { color: '#505D73', fontSize: 12, lineHeight: 17 },
  label: { color: '#202C43', fontSize: 13, lineHeight: 19, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, minHeight: 48, borderRadius: 18, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#F0F3FA', alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: '#3566D8' }, dim: { opacity: 0.5 },
  buttonText: { color: '#202C43', fontSize: 14, fontWeight: '700' }, primaryText: { color: '#FFFFFF' },
});
