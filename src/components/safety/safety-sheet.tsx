import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { StorySheet } from '@/components/journey/story-sheet';
import { setUserBlocked } from '@/lib/safety/blocked-list';
import { safetyPort } from '@/lib/safety/queries';
import type { BlockedUser, ReportKind, ReportReason } from '@/lib/safety/types';
import { BlockConfirm } from './block-confirm';
import { Option, safetyStyles } from './parts';
import { ReportForm } from './report-form';

export type SafetyStep = 'menu' | 'report' | 'block';
type Props = {
  userId: string; initial: SafetyStep; kind: ReportKind; targetId: string; name: string;
  // Null when the creator id is unknown: reporting still works, blocking is not offered.
  person: BlockedUser | null;
  onClose: () => void; onBlocked?: () => void;
};

export const blockBody = (name: string) => 'Blocking hides ' + name + '’s journeys from you, removes you as buddies and ends follows. They aren’t told. They can still see your public journeys. You can unblock them in Account settings, but that doesn’t bring back buddies or follows.';

// Report and block for a journey or a person. Mount it only while it is open.
export function SafetySheet({ userId, initial, kind, targetId, name, person, onClose, onBlocked }: Props) {
  const s = safetyStyles;
  const [step, setStep] = useState<SafetyStep | 'reported'>(initial);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function run(work: () => Promise<void>, done: () => void) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    try { await work(); done(); }
    catch (failure) { if (alive.current) setError(failure instanceof Error ? failure.message : 'Couldn’t confirm that. Please retry.'); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  const back = () => { setError(null); if (initial === 'menu') setStep('menu'); else onClose(); };
  const send = (value: ReportReason, text: string | null) => void run(
    () => safetyPort(userId).report(kind, targetId, value, text, new AbortController().signal), () => { if (alive.current) setStep('reported'); });
  // onBlocked also runs when this sheet was removed by the list updating, so the screen can still leave.
  const block = () => { if (person) void run(() => setUserBlocked(userId, person, true), () => { onClose(); onBlocked?.(); }); };
  const title = step === 'report' || step === 'reported' ? (kind === 'journey' ? 'Report journey' : 'Report ' + name) : step === 'block' ? 'Block ' + name : 'Options';
  return <StorySheet visible title={title} keyboardShouldPersistTaps={step === 'report' ? 'handled' : undefined} onClose={() => { if (!lock.current) onClose(); }}>
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {step === 'menu' && <View style={s.list}>
      <Option label={'Report ' + name} onPress={() => setStep('report')} />
      {person && <Option label={'Block ' + name} danger onPress={() => setStep('block')} />}
    </View>}
    {step === 'report' && <ReportForm prompt={'What’s wrong with this ' + (kind === 'journey' ? 'journey' : 'person') + '? We review reports; ' + name + ' isn’t told who reported.'}
      reason={reason} details={details} busy={busy} onReason={setReason} onDetails={setDetails} onSend={send} onCancel={back} />}
    {step === 'block' && <BlockConfirm body={blockBody(name)} busy={busy} onBlock={block} onCancel={back} />}
    {step === 'reported' && <View style={s.list}>
      <Text accessibilityLiveRegion="polite" style={s.body}>Thanks. Your report was sent.</Text>
      <Option label="Done" onPress={onClose} />
    </View>}
  </StorySheet>;
}
