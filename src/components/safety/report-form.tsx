import { Pressable, Text, TextInput, View } from 'react-native';
import { colors } from '@/components/discovery/ui';
import type { ReportReason } from '@/lib/safety/types';
import { Option, safetyStyles } from './parts';

const reasons: { value: ReportReason; label: string }[] = [
  { value: 'spam', label: 'Spam' }, { value: 'harassment', label: 'Harassment' },
  { value: 'inappropriate', label: 'Inappropriate' }, { value: 'other', label: 'Something else' },
];

// Controlled: the parent keeps the choice and text, so stepping back doesn't lose them.
export function ReportForm({ prompt, reason, details, busy, onReason, onDetails, onSend, onCancel }: {
  prompt: string; reason: ReportReason | null; details: string; busy: boolean; onReason: (reason: ReportReason) => void; onDetails: (details: string) => void;
  onSend: (reason: ReportReason, details: string | null) => void; onCancel: () => void;
}) {
  const s = safetyStyles;
  return <View style={s.list}>
    <Text style={s.body}>{prompt}</Text>
    <View accessibilityRole="radiogroup" style={s.reasons}>
      {reasons.map(item => <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{ checked: reason === item.value, disabled: busy }} disabled={busy}
        onPress={() => onReason(item.value)} style={[s.reason, reason === item.value && s.reasonOn]}><Text style={s.reasonText}>{item.label}</Text></Pressable>)}
    </View>
    <TextInput value={details} onChangeText={onDetails} maxLength={500} multiline placeholder="Add details (optional)" placeholderTextColor={colors.muted}
      accessibilityLabel="Report details, optional" style={s.input} />
    <Option label={busy ? 'Sending report…' : 'Send report'} disabled={busy || !reason}
      onPress={() => { if (reason) onSend(reason, details.trim() || null); }} />
    <Option label="Cancel" disabled={busy} onPress={onCancel} />
  </View>;
}
