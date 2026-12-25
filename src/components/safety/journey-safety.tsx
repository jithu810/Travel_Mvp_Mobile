import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSessionState } from '@/hooks/session-context';
import type { PublicJourney } from '@/types/journey';
import { Option, safetyStyles } from './parts';
import { SafetySheet, type SafetyStep } from './safety-sheet';

// 'Report journey' and 'Block <name>' at the end of the About sheet. Nothing for your own journey.
export function JourneySafety({ journey }: { journey: Pick<PublicJourney, 'id' | 'creatorId' | 'creatorName' | 'creatorUsername'> }) {
  const router = useRouter(), auth = useSessionState();
  // Tied to the account and journey that opened it, so typed report text never carries over.
  const [opened, setOpened] = useState<{ owner: string; step: SafetyStep } | null>(null);
  const userId = auth.session?.user.id;
  const creatorId = journey.creatorId?.toLowerCase() ?? null;
  if (auth.loading || (userId && creatorId === userId.toLowerCase())) return null;
  const owner = userId + ':' + journey.id;
  const open = (step: SafetyStep) => { if (userId) setOpened({ owner, step }); else router.push('/auth'); };
  return <View style={safetyStyles.list}>
    <Option label="Report journey" onPress={() => open('report')} />
    {creatorId && <Option label={'Block ' + journey.creatorName} danger onPress={() => open('block')} />}
    {userId && opened && opened.owner === owner && <SafetySheet key={owner} userId={userId} initial={opened.step} kind="journey" targetId={journey.id} name={journey.creatorName}
      person={creatorId ? { id: creatorId, username: journey.creatorUsername, displayName: journey.creatorName, blockedAt: null } : null}
      onClose={() => setOpened(null)} onBlocked={() => router.replace('/discover')} />}
  </View>;
}
