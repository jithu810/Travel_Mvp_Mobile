import { Text, View } from 'react-native';
import { Option, safetyStyles } from './parts';

export function BlockConfirm({ body, busy, onBlock, onCancel }: { body: string; busy: boolean; onBlock: () => void; onCancel: () => void }) {
  const s = safetyStyles;
  return <View style={s.list}>
    <Text style={s.body}>{body}</Text>
    <Option label={busy ? 'Blocking…' : 'Block'} danger disabled={busy} onPress={onBlock} />
    <Option label="Cancel" disabled={busy} onPress={onCancel} />
  </View>;
}
