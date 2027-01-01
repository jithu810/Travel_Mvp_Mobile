import { darkPilotStyles } from '@/theme/dark-pilot';
import { theme } from '@/theme/mobile-theme';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BuddySprite } from '@/components/buddy/buddy-sprite';
import { useBuddySuppression } from '@/hooks/use-journey-buddy';

/**
 * A short choice over the current screen, as tall as its content. Use StorySheet when the content needs the whole screen.
 * keepOpen: a tap outside does nothing, for steps with typed text. The close button and Back still close it.
 */
export function PopupSheet({ visible, title, buddyLine, keepOpen = false, onClose, children }: { visible: boolean; title: string; buddyLine?: string; keepOpen?: boolean; onClose: () => void; children: ReactNode }) {
  // The Buddy in here replaces the floating one.
  useBuddySuppression(visible);
  return <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
    <KeyboardAvoidingView behavior="padding" style={s.overlay}>
      {/* Screen readers use the labelled close button instead. */}
      <Pressable testID="popup-backdrop" accessible={false} importantForAccessibility="no" onPress={keepOpen ? undefined : onClose} style={s.backdrop} />
      <SafeAreaView edges={['bottom', 'left', 'right']} style={s.panel} accessibilityViewIsModal>
        <View style={s.header}>
          <Text accessibilityRole="header" style={s.title}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={'Close ' + title} onPress={onClose} style={s.close}><Text style={s.closeText}>×</Text></Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={s.scroll} contentContainerStyle={s.content}>
          {!!buddyLine && <View style={s.buddy}>
            <BuddySprite animate={false} />
            <View style={s.bubble}><Text style={s.line}>{buddyLine}</Text></View>
          </View>}
          {children}
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>;
}
// Same light values as the publish sheet, so the dark adapter treats both alike.
const s = darkPilotStyles(StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15, 24, 43, 0.38)' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  panel: { maxHeight: '90%', width: '100%', maxWidth: 560, alignSelf: 'center', borderTopLeftRadius: 30, borderTopRightRadius: 30, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#EDF1F8', experimental_backgroundImage: 'linear-gradient(135deg, #FFF8F1 0%, #EDF1F8 55%, #E2EAF6 100%)' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingTop: 14 },
  title: { flex: 1, fontSize: 20, lineHeight: 27, fontWeight: '700', color: '#101B2E' },
  close: { minWidth: 48, minHeight: 48, borderRadius: 22, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#F0F3FA', alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#172239', fontSize: 30, lineHeight: 34 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 12, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 18 },
  buddy: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  bubble: { flex: 1, minWidth: 0, marginBottom: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderBottomLeftRadius: 4, backgroundColor: theme.white, borderWidth: 1, borderColor: theme.border },
  line: { color: theme.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
}));
