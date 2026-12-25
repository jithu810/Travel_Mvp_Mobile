import { useState } from 'react';
import { Text, View } from 'react-native';
import { StorySheet } from '@/components/journey/story-sheet';
import { BlockConfirm } from '@/components/safety/block-confirm';
import { Option, safetyStyles } from '@/components/safety/parts';
import { ReportForm } from '@/components/safety/report-form';
import type { ChatReportReason, ChatState } from '@/lib/chat/types';

// Chat options: block / unblock and report. Block and report are confirmed here before anything is sent.
type Step = 'menu' | 'block' | 'report' | 'reported';

export function ChatMenu({ visible, peerName, state, busy, error, onClose, onBlock, onUnblock, onReport }: {
  visible: boolean; peerName: string; state: ChatState | null; busy: boolean; error: string | null; onClose: () => void;
  onBlock: () => Promise<boolean>; onUnblock: () => Promise<boolean>; onReport: (reason: ChatReportReason, details: string | null) => Promise<boolean>;
}) {
  const s = safetyStyles;
  const [step, setStep] = useState<Step>('menu');
  const [reason, setReason] = useState<ChatReportReason | null>(null);
  const [details, setDetails] = useState('');
  const close = () => { if (busy) return; setStep('menu'); setReason(null); setDetails(''); onClose(); };
  const blocked = state === 'blocked';
  return <StorySheet visible={visible} title={step === 'report' || step === 'reported' ? 'Report chat' : 'Chat options'} keyboardShouldPersistTaps={step === 'report' ? 'handled' : undefined} onClose={close}>
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {step === 'menu' && <View style={s.list}>
      {blocked ? <Option label={'Unblock ' + peerName} disabled={busy} onPress={() => { void onUnblock().then(done => { if (done) close(); }); }} />
        : <Option label={'Block ' + peerName} danger disabled={busy} onPress={() => setStep('block')} />}
      <Option label="Report this chat" disabled={busy} onPress={() => setStep('report')} />
    </View>}
    {step === 'block' && <BlockConfirm body={peerName + ' won’t be able to message you, and you won’t see new messages from them. They aren’t told. You can unblock later from this menu.'} busy={busy}
      onBlock={() => { void onBlock().then(done => { if (done) close(); }); }} onCancel={() => setStep('menu')} />}
    {step === 'report' && <ReportForm prompt={'What’s wrong with this chat? We review reports; ' + peerName + ' isn’t told who reported.'} reason={reason} details={details} busy={busy}
      onReason={setReason} onDetails={setDetails} onSend={(value, text) => { void onReport(value, text).then(done => { if (done) setStep('reported'); }); }} onCancel={() => setStep('menu')} />}
    {step === 'reported' && <View style={s.list}>
      <Text accessibilityLiveRegion="polite" style={s.body}>Thanks. Your report was sent.{blocked ? '' : ' You can also block ' + peerName + ' from Chat options.'}</Text>
      <Option label="Done" onPress={close} />
    </View>}
  </StorySheet>;
}
