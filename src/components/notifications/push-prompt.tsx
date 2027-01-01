import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { introStyles as s } from '@/components/buddy/buddy-intro';
import { BuddySprite } from '@/components/buddy/buddy-sprite';
import { useSessionState } from '@/hooks/session-context';
import { useBuddyIntro, useBuddyPreference } from '@/hooks/use-journey-buddy';
import { usePushState } from '@/hooks/use-push';
import { canAsk, canTipIconNumber, isOff } from '@/lib/notifications/model';
import { push, pushAdapter } from '@/lib/notifications/push';

// Two steps, on Home only. Meet Buddy goes first. Back counts as Not now.
// 1. Turn on notifications: asked once per account on this phone.
// 2. The number on the app icon: once per phone, after notifications are allowed, on brands where it starts switched off.
// homeReady: Home is focused and loaded. busy: another Home sheet is open.
export function PushPrompt({ homeReady, busy }: { homeReady: boolean; busy: boolean }) {
  const auth = useSessionState(), intro = useBuddyIntro(), buddy = useBuddyPreference(), state = usePushState();
  const userId = auth.loading || auth.error ? null : auth.session?.user.id ?? null;
  const [openFor, setOpenFor] = useState<string | null>(null), [iconNumber, setIconNumber] = useState(false);
  const introPending = busy || !buddy.loaded || intro.visible || !!intro.sheetOpen;
  const view = { userId, homeReady, introPending };
  const eligible = canAsk(state, view), tipEligible = canTipIconNumber(state, pushAdapter.iconNumberStartsOff, view);
  useEffect(() => {
    if (!eligible || !userId) return;
    // Recorded as asked here, so it must be opened even if Home loses focus meanwhile.
    void push.memory.claimAsk(userId).then(first => { if (first) setOpenFor(userId); });
  }, [eligible, userId]);
  useEffect(() => {
    if (tipEligible) void push.memory.claimIconNumber().then(first => { if (first) setIconNumber(true); });
  }, [tipEligible]);
  if (!userId || !homeReady || introPending) return null;
  if (openFor === userId && isOff(state)) {
    const close = () => setOpenFor(null);
    return <PromptCard title="Never miss a buddy request" body="Get a notification when someone wants to travel with you, and when we have news."
      note="You can change this anytime in your phone's settings." onTurnOn={() => { close(); void push.turnOn(); }} onClose={close} />;
  }
  if (iconNumber && tipEligible) {
    const close = () => setIconNumber(false);
    return <PromptCard title="Show a number on the app icon?" body="See at a glance when a buddy request is waiting. In the next screen, tick App icon badges."
      note="You can find this later in Account settings." onTurnOn={() => { close(); void pushAdapter.openSettings().catch(() => {}); }} onClose={close} />;
  }
  return null;
}

function PromptCard({ title, body, note, onTurnOn, onClose }: { title: string; body: string; note: string; onTurnOn: () => void; onClose: () => void }) {
  return <Modal transparent statusBarTranslucent visible animationType="fade" onRequestClose={onClose}>
    <SafeAreaView style={s.scrim}>
      <ScrollView accessibilityViewIsModal style={s.card} contentContainerStyle={s.content} bounces={false}>
        <View style={s.heading}>
          <BuddySprite animate={false} />
          <Text accessibilityRole="header" style={s.title}>{title}</Text>
        </View>
        <Text style={s.body}>{body}</Text>
        <View style={s.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Turn on" onPress={onTurnOn} style={({ pressed }) => [s.primary, pressed && s.pressed]}>
            <Text style={s.primaryText}>Turn on</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Not now" onPress={onClose} style={({ pressed }) => [s.secondary, pressed && s.pressed]}>
            <Text style={s.secondaryText}>Not now</Text>
          </Pressable>
        </View>
        <Text style={s.note}>{note}</Text>
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
