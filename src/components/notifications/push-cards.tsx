import Feather from '@expo/vector-icons/Feather';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePushState } from '@/hooks/use-push';
import { isOff } from '@/lib/notifications/model';
import { push } from '@/lib/notifications/push';
import { darkPilotStyles } from '@/theme/dark-pilot';
import { primaryControl, theme } from '@/theme/mobile-theme';

/** At the top of Notifications while they are off. Closed: hidden for 30 days for this account. */
export function PushCard({ userId }: { userId: string }) {
  const state = usePushState();
  const [hidden, setHidden] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    void push.memory.cardHidden(userId).then(value => { if (active) setHidden(value); });
    return () => { active = false; };
  }, [userId]);
  if (!isOff(state) || hidden !== false) return null;
  return <Card title="Turn on notifications" body="See buddy requests and news on your phone." action={state.canAskAgain ? 'Turn on' : 'Open settings'}
    onClose={() => { setHidden(true); void push.memory.closeCard(userId); }} />;
}

/**
 * Once per account, after the first buddy request sent while notifications are off. Mounted when one was sent.
 * With `onShow` the screen shows the floating bar itself and nothing is drawn here.
 */
export function PushReminder({ userId, onShow }: { userId: string; onShow?: () => void }) {
  const state = usePushState();
  const [show, setShow] = useState(false);
  const known = state.available && state.loaded, off = isOff(state);
  useEffect(() => {
    if (!known) return;
    // Used up by the first request, also when notifications are already on. Not cancelled on unmount:
    // the card above can be rebuilt (a renewed sign-in) while this is being read.
    void push.memory.claimReminder(userId).then(first => { if (!first || !off) return; if (onShow) onShow(); else setShow(true); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- decided once, when the request was sent
  }, [known, userId]);
  if (!show || !off) return null;
  return <ReminderRow canAskAgain={state.canAskAgain} onClose={() => setShow(false)} />;
}

const REMINDER_MS = 10000;
/** Floats at the bottom of the screen, over the content. Gone after 10 s without a touch, unless a screen reader is on. */
export function PushReminderBar({ onClose }: { onClose: () => void }) {
  const state = usePushState(), off = isOff(state);
  const [reader, setReader] = useState<boolean | null>(null);
  const [touches, setTouches] = useState(0);
  useEffect(() => {
    let active = true;
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', value => { if (active) setReader(value); });
    void AccessibilityInfo.isScreenReaderEnabled().then(value => { if (active) setReader(value); }).catch(() => { if (active) setReader(false); });
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (reader !== false) return;
    const timer = setTimeout(onClose, REMINDER_MS);
    return () => clearTimeout(timer);
  }, [reader, touches, onClose]);
  useEffect(() => { if (!off) onClose(); }, [off, onClose]);
  if (!off) return null;
  return <View pointerEvents="box-none" style={s.floating}>
    <View onTouchStart={() => setTouches(value => value + 1)}><ReminderRow canAskAgain={state.canAskAgain} onClose={onClose} /></View>
  </View>;
}

// One row; with large text the words wrap and the button moves under them, nothing is cut off.
function ReminderRow({ canAskAgain, onClose }: { canAskAgain: boolean; onClose: () => void }) {
  const action = canAskAgain ? 'Turn on' : 'Open settings';
  return <View accessibilityLiveRegion="polite" style={s.bar}>
    <Text style={s.barTitle}>Know when they answer</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={() => { void push.turnOn(); }} style={({ pressed }) => [s.button, s.barButton, pressed && s.pressed]}>
      <Text style={s.buttonText}>{action}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Close Know when they answer" onPress={onClose} style={s.close}><Feather name="x" size={18} color={theme.muted} /></Pressable>
  </View>;
}

function Card({ title, body, action, onClose }: { title: string; body: string; action: string; onClose: () => void }) {
  return <View style={s.card}>
    <View style={s.top}>
      <View style={s.copy}>
        <Text accessibilityRole="header" style={s.title}>{title}</Text>
        <Text style={s.body}>{body}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={'Close ' + title} onPress={onClose} style={s.close}><Feather name="x" size={18} color={theme.muted} /></Pressable>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={() => { void push.turnOn(); }} style={({ pressed }) => [s.button, pressed && s.pressed]}>
      <Text style={s.buttonText}>{action}</Text>
    </Pressable>
  </View>;
}
const s = darkPilotStyles(StyleSheet.create({
  card: { marginHorizontal: 16, marginBottom: 8, paddingLeft: 14, paddingRight: 6, paddingTop: 4, paddingBottom: 12, gap: 8, borderRadius: 18, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
  // The screen already ends above the bottom navigation and the safe area.
  floating: { position: 'absolute', left: 16, right: 16, bottom: 8, zIndex: 5 },
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, minHeight: 56, paddingLeft: 14, paddingRight: 4, paddingVertical: 4, borderRadius: 20, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, boxShadow: theme.shadow },
  barTitle: { flexGrow: 1, flexShrink: 1, flexBasis: 130, color: theme.text, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  barButton: { alignSelf: 'center', paddingHorizontal: 14 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  copy: { flex: 1, minWidth: 0, gap: 2, paddingTop: 10 },
  title: { color: theme.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  body: { color: theme.muted, fontSize: 13, lineHeight: 18 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  button: { ...primaryControl, alignSelf: 'flex-start', minHeight: 48, paddingHorizontal: 18, paddingVertical: 10, justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 13, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  pressed: { opacity: 0.7 },
}));
