import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { introStyles as s } from '@/components/buddy/buddy-intro';
import { BuddySprite } from '@/components/buddy/buddy-sprite';
import { useSessionState } from '@/hooks/session-context';
import { useBuddyIntro, useBuddyPreference } from '@/hooks/use-journey-buddy';
import { usePushState } from '@/hooks/use-push';
import { canAsk, isOff } from '@/lib/notifications/model';
import { push } from '@/lib/notifications/push';

// Asked once per account on this phone, on Home only. Meet Buddy goes first. Back counts as Not now.
// homeReady: Home is focused and loaded. busy: another Home sheet is open.
export function PushPrompt({ homeReady, busy }: { homeReady: boolean; busy: boolean }) {
  const auth = useSessionState(), intro = useBuddyIntro(), buddy = useBuddyPreference(), state = usePushState();
  const userId = auth.loading || auth.error ? null : auth.session?.user.id ?? null;
  const [openFor, setOpenFor] = useState<string | null>(null);
  const introPending = busy || !buddy.loaded || intro.visible || !!intro.sheetOpen;
  const eligible = canAsk(state, { userId, homeReady, introPending });
  useEffect(() => {
    if (!eligible || !userId) return;
    // Recorded as asked here, so it must be opened even if Home loses focus meanwhile.
    void push.memory.claimAsk(userId).then(first => { if (first) setOpenFor(userId); });
  }, [eligible, userId]);
  if (!userId || openFor !== userId || !homeReady || introPending || !isOff(state)) return null;
  const close = () => setOpenFor(null);
  return <Modal transparent statusBarTranslucent visible animationType="fade" onRequestClose={close}>
    <SafeAreaView style={s.scrim}>
      <ScrollView accessibilityViewIsModal style={s.card} contentContainerStyle={s.content} bounces={false}>
        <View style={s.heading}>
          <BuddySprite animate={false} />
          <Text accessibilityRole="header" style={s.title}>Never miss a buddy request</Text>
        </View>
        <Text style={s.body}>Get a notification when someone wants to travel with you, and when we have news.</Text>
        <View style={s.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Turn on" onPress={() => { close(); void push.turnOn(); }} style={({ pressed }) => [s.primary, pressed && s.pressed]}>
            <Text style={s.primaryText}>Turn on</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Not now" onPress={close} style={({ pressed }) => [s.secondary, pressed && s.pressed]}>
            <Text style={s.secondaryText}>Not now</Text>
          </Pressable>
        </View>
        <Text style={s.note}>{"You can change this anytime in your phone's settings."}</Text>
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
