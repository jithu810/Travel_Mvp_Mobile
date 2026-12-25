import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { StorySheet } from '@/components/journey/story-sheet';
import { safetyPort } from '@/lib/safety/queries';
import { createTermsCheck, type TermsResult } from '@/lib/safety/terms';
import { theme } from '@/theme/mobile-theme';
import { Option, safetyStyles } from './parts';
import { PolicyLinks } from './policy-links';

// The screen under the gate. The gate sets `allowed`: true only with a current acceptance, otherwise
// it shows the sheet again. The screen sets `keep`: true means its work is kept and it can be left.
export type TermsControl = { allowed?: () => boolean; keep?: () => boolean | Promise<boolean> };
export type TermsControlRef = { current: TermsControl };
type Leave = () => void | boolean | Promise<boolean>;
type GateView = { userId: string; result: TermsResult | { kind: 'checking' } };
const termsFor = (userId: string) => createTermsCheck(userId, safetyPort(userId), AsyncStorage);

// Shows nothing for a user who has accepted. Otherwise a sheet covers the screen (which stays
// mounted underneath, so nothing typed is lost) until Accept or Not now.
// onLeave returning false keeps the screen open: only the sheet closes.
export function TermsGate({ userId, active, onAccepted, onLeave, controlRef }: { userId: string; active: boolean; onAccepted?: () => void; onLeave: Leave; controlRef?: TermsControlRef }) {
  const s = safetyStyles;
  const [view, setView] = useState<GateView | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false), [dismissed, setDismissed] = useState(false);
  const checking = useRef(true), latest = useRef<TermsResult | null>(null), accepting = useRef<AbortController | null>(null);
  // A save was stopped by the gate, so the user must be told to save again.
  const held = useRef(false);
  const accepted = useRef(onAccepted), request = useRef<AbortController | null>(null);
  useEffect(() => { accepted.current = onAccepted; });
  const settle = useCallback((result: TermsResult) => {
    checking.current = false; latest.current = result;
    setView({ userId, result });
    if (result.kind !== 'accepted') return;
    if (held.current) { held.current = false; Alert.alert('Not saved yet', 'The terms are accepted. Save again to keep your changes.'); }
    accepted.current?.();
  }, [userId]);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    request.current = controller;
    checking.current = true;
    void (async () => {
      const terms = termsFor(userId);
      // With an earlier acceptance on this phone, recheck quietly.
      const known = await terms.cached();
      if (controller.signal.aborted) return;
      if (!known) setView({ userId, result: { kind: 'checking' } });
      const result = await terms.check(controller.signal);
      if (!controller.signal.aborted) settle(result);
    })().catch(() => { if (!controller.signal.aborted) settle({ kind: 'error', message: 'Couldn’t load that. Please retry.' }); });
    return () => { controller.abort(); checking.current = true; setBusy(false); setDismissed(false); };
  }, [active, userId, attempt, settle]);
  useEffect(() => {
    if (!controlRef) return;
    const control = controlRef.current;
    control.allowed = () => {
      if (active && !checking.current && latest.current?.kind === 'accepted') return true;
      if (checking.current) setView({ userId, result: { kind: 'checking' } });
      held.current = true;
      setDismissed(false);
      return false;
    };
    return () => { delete control.allowed; };
  });
  const result = view?.userId === userId ? view.result : null;
  if (!active || !result || result.kind === 'accepted' || dismissed) return null;
  async function accept() {
    const controller = request.current;
    // A ref, so a second tap before the next render sends nothing.
    if (!controller || accepting.current === controller || result?.kind !== 'required') return;
    accepting.current = controller;
    setBusy(true);
    const next = await termsFor(userId).accept(result.version, controller.signal);
    if (accepting.current === controller) accepting.current = null;
    if (controller.signal.aborted) return;
    setBusy(false); settle(next);
  }
  function leave() {
    held.current = false;
    const left = onLeave();
    if (left === false) setDismissed(true);
    else if (left instanceof Promise) void left.then(ok => { if (!ok) setDismissed(true); });
  }
  return <StorySheet visible title="Terms of Service" onClose={leave}>
    <Text style={s.body}>Before you post on Journey Creator, please read and accept the Terms of Service.</Text>
    <PolicyLinks />
    {result.kind === 'checking' && <ActivityIndicator color={theme.accent} accessibilityLabel="Checking the terms" />}
    {result.kind === 'error' && <Text accessibilityRole="alert" style={s.error}>{result.message}</Text>}
    {result.kind === 'required' && result.message && <Text accessibilityRole="alert" style={s.error}>{result.message}</Text>}
    <View style={s.list}>
      {result.kind === 'required' && <Option label={busy ? 'Saving…' : 'Accept'} disabled={busy} onPress={() => { void accept(); }} />}
      {result.kind === 'error' && <Option label="Try again" onPress={() => setAttempt(value => value + 1)} />}
      <Option label="Not now" disabled={busy} onPress={leave} />
    </View>
  </StorySheet>;
}

// For a whole screen (Create, Edit profile): checks each time it is opened.
export function ScreenTermsGate({ userId, controlRef }: { userId: string; controlRef?: TermsControlRef }) {
  const router = useRouter();
  const [focused, setFocused] = useState(false);
  const leaving = useRef(false);
  useFocusEffect(useCallback(() => { leaving.current = false; setFocused(true); return () => setFocused(false); }, []));
  const go = () => { if (router.canGoBack()) router.back(); else router.replace('/discover'); };
  const onLeave = () => {
    if (leaving.current) return true;
    const kept = controlRef?.current.keep?.();
    if (kept === false) return false;
    if (!(kept instanceof Promise)) { go(); return true; }
    leaving.current = true;
    return kept.then(ok => { if (ok) go(); else leaving.current = false; return ok; });
  };
  return <TermsGate userId={userId} active={focused} onLeave={onLeave} controlRef={controlRef} />;
}

// For one action (starting a remix copy): runs it once the terms are accepted.
export function useTermsGate(userId: string | undefined) {
  const [pending, setPending] = useState<{ userId: string; run: () => void } | null>(null);
  const require = useCallback((run: () => void) => { if (userId) setPending({ userId, run }); }, [userId]);
  const cancel = useCallback(() => setPending(null), []);
  const current = pending && pending.userId === userId ? pending : null;
  const sheet = current ? <TermsGate key={current.userId} userId={current.userId} active onAccepted={() => { setPending(null); current.run(); }} onLeave={() => setPending(null)} /> : null;
  return { require, cancel, sheet, open: Boolean(current) };
}
