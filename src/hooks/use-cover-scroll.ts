import { useCallback, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { coverHeight } from '@/lib/profile/route-cover';

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
// Tells the profile cover when it has scrolled away, so its animation can stop. `listKey` changes when the list
// is replaced: a new list starts at the top.
export function useCoverScroll(onScroll: (event?: ScrollEvent) => void, listKey = '') {
  const [state, setState] = useState({ listKey, hidden: false });
  if (state.listKey !== listKey) setState({ listKey, hidden: false });
  const handler = useCallback((event?: ScrollEvent) => {
    onScroll(event);
    if (!event) return;
    const hidden = event.nativeEvent.contentOffset.y > coverHeight;
    setState(old => old.listKey === listKey && old.hidden === hidden ? old : { listKey, hidden });
  }, [onScroll, listKey]);
  return { onCoverScroll: handler, coverShown: state.listKey !== listKey || !state.hidden };
}
