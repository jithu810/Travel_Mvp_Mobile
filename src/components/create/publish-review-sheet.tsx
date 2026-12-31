import { theme as appTheme } from '@/theme/mobile-theme';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action } from '../discovery/ui';
// Last look at the two public words before a first publish. Nothing is sent from here.
export function PublishReviewSheet({ title, place, reduceMotion, onPublish, onClose }: {
  title: string; place: string; reduceMotion: boolean; onPublish: (title: string, place: string) => void; onClose: () => void;
}) {
  const [name, setName] = useState(title), [where, setWhere] = useState(place);
  const blank = !name.trim() || !where.trim();
  return <Modal visible transparent animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
    <SafeAreaView style={s.overlay}>
      <KeyboardAvoidingView behavior="padding" style={s.avoid}>
        <View style={s.panel} accessibilityViewIsModal>
          <View style={s.header}><Text accessibilityRole="header" style={s.title}>Ready to publish?</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Keep editing" onPress={onClose} style={s.close}><Text style={s.closeText}>×</Text></Pressable>
          </View>
          <ScrollView style={s.scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
            <Text style={s.note}>Everyone will see this title and place.</Text>
            <Text style={s.label}>Title</Text>
            <TextInput placeholderTextColor={appTheme.muted} selectionColor={appTheme.accent} keyboardAppearance="dark" accessibilityLabel="Public journey title" value={name} onChangeText={setName} maxLength={200} style={s.input} />
            <Text style={s.label}>Place</Text>
            <TextInput placeholderTextColor={appTheme.muted} selectionColor={appTheme.accent} keyboardAppearance="dark" accessibilityLabel="Public journey place" value={where} onChangeText={setWhere} maxLength={200} style={s.input} />
            <Action compact memorySheet label="Publish" disabled={blank} onPress={() => onPublish(name, where)} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}
// Same light values as the Settings sheet, so the dark adapter treats both alike.
const s = darkPilotStyles(StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15, 24, 43, 0.38)' },
  avoid: { flex: 1, justifyContent: 'flex-end' },
  panel: { maxHeight: '98%', width: '100%', maxWidth: 560, alignSelf: 'center', padding: 14, gap: 8, borderTopLeftRadius: 30, borderTopRightRadius: 30, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#EDF1F8', experimental_backgroundImage: 'linear-gradient(135deg, #FFF8F1 0%, #EDF1F8 55%, #E2EAF6 100%)' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 28, lineHeight: 34, fontWeight: '700', color: '#101B2E' },
  close: { minWidth: 48, minHeight: 48, borderRadius: 22, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#F0F3FA', alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#172239', fontSize: 30, lineHeight: 34 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 8 },
  note: { color: '#505D73', fontSize: 12, lineHeight: 18 },
  label: { color: '#202C43', fontSize: 13, lineHeight: 19, fontWeight: '600' },
  input: { minHeight: 52, padding: 14, fontSize: 16, borderWidth: 1, borderRadius: 18, backgroundColor: '#F1F3F8', borderColor: '#FFFFFF', color: '#18243B' },
}));
