import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '@/components/discovery/ui';
import { StorySheet } from '@/components/journey/story-sheet';
import type { ChatReportReason, ChatState } from '@/lib/chat/types';
import { darkPilotStyles } from '@/theme/dark-pilot';

// Chat options: block / unblock and report. Block and report are confirmed here before anything is sent.
const reasons: { key: ChatReportReason; label: string }[] = [
  { key: 'spam', label: 'Spam' }, { key: 'harassment', label: 'Harassment' },
  { key: 'inappropriate', label: 'Inappropriate' }, { key: 'other', label: 'Something else' },
];
type Step = 'menu' | 'block' | 'report' | 'reported';

export function ChatMenu({ visible, peerName, state, busy, error, onClose, onBlock, onUnblock, onReport }: {
  visible: boolean; peerName: string; state: ChatState | null; busy: boolean; error: string | null; onClose: () => void;
  onBlock: () => Promise<boolean>; onUnblock: () => Promise<boolean>; onReport: (reason: ChatReportReason, details: string | null) => Promise<boolean>;
}) {
  const s = styles;
  const [step, setStep] = useState<Step>('menu');
  const [reason, setReason] = useState<ChatReportReason | null>(null);
  const [details, setDetails] = useState('');
  const close = () => { if (busy) return; setStep('menu'); setReason(null); setDetails(''); onClose(); };
  const blocked = state === 'blocked';
  return <StorySheet visible={visible} title={step === 'report' || step === 'reported' ? 'Report chat' : 'Chat options'} onClose={close}>
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {step === 'menu' && <View style={s.list}>
      {blocked ? <Option label={'Unblock ' + peerName} disabled={busy} onPress={() => { void onUnblock().then(done => { if (done) close(); }); }} />
        : <Option label={'Block ' + peerName} danger disabled={busy} onPress={() => setStep('block')} />}
      <Option label="Report this chat" disabled={busy} onPress={() => setStep('report')} />
    </View>}
    {step === 'block' && <View style={s.list}>
      <Text style={s.body}>{peerName} won’t be able to message you, and you won’t see new messages from them. They aren’t told. You can unblock later from this menu.</Text>
      <Option label={busy ? 'Blocking…' : 'Block'} danger disabled={busy} onPress={() => { void onBlock().then(done => { if (done) close(); }); }} />
      <Option label="Cancel" disabled={busy} onPress={() => setStep('menu')} />
    </View>}
    {step === 'report' && <View style={s.list}>
      <Text style={s.body}>What’s wrong with this chat? We review reports; {peerName} isn’t told who reported.</Text>
      <View accessibilityRole="radiogroup" style={s.reasons}>
        {reasons.map(item => <Pressable key={item.key} accessibilityRole="radio" accessibilityState={{ checked: reason === item.key, disabled: busy }} disabled={busy}
          onPress={() => setReason(item.key)} style={[s.reason, reason === item.key && s.reasonOn]}><Text style={s.reasonText}>{item.label}</Text></Pressable>)}
      </View>
      <TextInput value={details} onChangeText={setDetails} maxLength={500} multiline placeholder="Add details (optional)" placeholderTextColor={colors.muted}
        accessibilityLabel="Report details, optional" style={s.input} />
      <Option label={busy ? 'Sending report…' : 'Send report'} disabled={busy || !reason}
        onPress={() => { if (reason) void onReport(reason, details.trim() || null).then(done => { if (done) setStep('reported'); }); }} />
      <Option label="Cancel" disabled={busy} onPress={() => setStep('menu')} />
    </View>}
    {step === 'reported' && <View style={s.list}>
      <Text accessibilityLiveRegion="polite" style={s.body}>Thanks. Your report was sent.{blocked ? '' : ' You can also block ' + peerName + ' from Chat options.'}</Text>
      <Option label="Done" onPress={close} />
    </View>}
  </StorySheet>;
}

function Option({ label, onPress, disabled = false, danger = false }: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const s = styles;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.option, disabled && s.dim, pressed && s.dim]}><Text style={[s.optionText, danger && s.danger]}>{label}</Text></Pressable>;
}

const styles = darkPilotStyles(StyleSheet.create({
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
}));
