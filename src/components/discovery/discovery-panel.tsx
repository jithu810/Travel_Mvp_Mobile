import { usePilotColor, darkPilotStyles } from '@/theme/dark-pilot';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import { useFocusEffect } from 'expo-router';
import { AccessibilityInfo, ActivityIndicator, AppState, Animated, FlatList, Pressable, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import type { PublicJourney } from '@/types/journey';
import type { ListJourney } from '@/lib/discovery/model';
import { useSignedCovers } from '@/hooks/use-signed-covers';
import { ARC_SLACK, arcCardWidth, arcAtSnapPoint, arcCellCount, arcCopies, arcInitialIndex, arcInputRange, arcInterval, arcOffsetFor, arcOutputs, arcRealIndex, arcRecentreIndex, arcSettleIndex, arcSidePadding, shouldLocateOnSettle } from '@/lib/discovery/arc-carousel';
import { createSocialController, type SocialPort } from '@/lib/social/model';
import { socialPort } from '@/lib/social/queries';
import { useSessionState } from '@/hooks/session-context';
import { useDiscoverySheet } from '@/hooks/use-discovery-sheet';
import { HomeJourneyCard } from './home-journey-card';
import { ExploreTile } from './explore-tile';
import { colors } from './ui';
import { useBuddyProtectedBounds, useBuddyScroll } from '@/hooks/use-buddy-geometry';

export function DiscoveryPanel({ journeys, selectedId, onLocate, onOpen, notice, onClear, onRetrySelection,
  loading, refreshing, error, emptyText, onRefresh, onHeight, onInteraction, availableHeight, availableWidth, bottomClearance = 0, topClearance = 0, photoRetry = 0 }: {
  journeys: ListJourney[]; selectedId: string | null; onLocate: (id: string) => void; onOpen: (id: string) => void;
  notice: string; onClear: () => void; onRetrySelection?: () => void; loading: boolean; refreshing: boolean;
  error: string | null; emptyText?: string; onRefresh: () => void; onHeight: (height: number) => void; onInteraction: (active: boolean) => void; availableHeight: number; availableWidth: number; bottomClearance?: number; topClearance?: number; photoRetry?: number;
}) {
  const pilotColor = usePilotColor();
  const s = lightStyles_s;
  // Keep the peek handle and compact cards above the fixed pill. Expanded content
  // scrolls underneath it, with enough trailing space to expose the final actions.
  const clearance = Math.min(Math.max(0, bottomClearance), Math.max(0, availableHeight - 44));
  const publishHeight = useCallback((height: number) => onHeight(height + clearance), [onHeight, clearance]);
  const [chromeHeight, setChromeHeight] = useState(110);
  const [cardHeight, setCardHeight] = useState(142);
  // The arc carousel needs ARC_SLACK below the centred card for neighbours riding down the arc, so the
  // measured compact height stays close to the old ~142dp card.
  const measureCard = useCallback((height: number) => setCardHeight(previous => Math.max(previous, height + ARC_SLACK)), []);
  const topReserve = Math.min(Math.max(0, topClearance), Math.max(0, availableHeight - clearance - 44));
  const space = Math.max(0, availableHeight - clearance - topReserve);
  const collapsed = Math.min(space, chromeHeight + cardHeight + 14);
  const sheet = useDiscoverySheet(space, publishHeight, onInteraction, { peek: Math.min(44, space), collapsed, expanded: Math.max(collapsed, space - 96) });
  const { expanded } = sheet;
  const protection = useBuddyProtectedBounds(), scroll = useBuddyScroll(true, String(expanded), expanded);
  // Touch/search updates rerender Home; retain the same animation graph.
  const panelHeight = useMemo(() => Animated.add(sheet.height, clearance), [sheet.height, clearance]);
  const [visible, setVisible] = useState(24);
  // Stable slice: a new array every render would rebuild the carousel cells and defeat card memoisation.
  const shown = useMemo(() => journeys.slice(0, visible), [journeys, visible]);
  // Only the rendered slice (24, growing by 24) is signed; the rest stay unsigned list entries.
  const covered = useSignedCovers(shown, photoRetry);
  return <Animated.View {...protection} style={[s.sheet, { height: panelHeight }]}>
    <View onLayout={event => {
      // Expanded descriptions/notices must never redefine the compact snap.
      // Otherwise collapse first lands at the expanded chrome height, then jumps.
      const height = Math.ceil(event.nativeEvent.layout.height);
      if (!expanded && height > 0) setChromeHeight(height);
    }}>
    <View {...sheet.responders.handle}><Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Collapse discovery panel' : 'Expand discovery panel'}
      accessibilityState={{ expanded }} accessibilityHint="Double tap to change panel size"
      onPress={sheet.toggle} style={s.handleButton}>
      <View style={s.handle} /><Text style={s.toggle}>{expanded ? '⌄ Collapse' : '⌃ Explore journeys'}</Text>
    </Pressable></View>
    <View style={s.section}>
      <Text accessibilityRole="header" style={s.heading}>Recently shared</Text>
      <View style={s.tools}>
      <Pressable accessibilityRole="button" accessibilityLabel="Clear located journey" disabled={!selectedId}
        accessibilityState={{ disabled: !selectedId }} onPress={onClear} style={s.clear}>
        <Text style={[s.clearText, !selectedId && s.inactiveClear]}>×</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh journeys" disabled={loading || refreshing}
        accessibilityState={{ disabled: loading || refreshing }} onPress={onRefresh} style={s.refresh}>
        {refreshing ? <ActivityIndicator color={pilotColor(colors.ink)} /> : <Text style={s.refreshText}>↻ Refresh</Text>}
      </Pressable>
      </View>
    </View>
    {expanded && <Text style={s.description}>Tap a journey to open its story. Hold a tile to locate its stops on the globe.</Text>}
    <View style={s.notice}>
      <Text accessibilityLiveRegion="polite" numberOfLines={expanded ? 3 : 1} style={s.hint}>{notice}</Text>
      {expanded && onRetrySelection && <Pressable accessibilityRole="button" accessibilityLabel="Retry located journey" onPress={onRetrySelection} style={s.refresh}><Text style={s.refreshText}>Retry</Text></Pressable>}
    </View>
    </View>
    <View style={[s.list, !expanded && { marginBottom: clearance }]} {...sheet.responders.content}>
    {[false, true].map(listExpanded => <View key={String(listExpanded)} style={[s.list, { display: expanded === listExpanded ? 'flex' : 'none' }]}>
    {/* Horizontal cards stay inside the protected panel; only vertical list motion changes protected content. */}
    {(() => {
      const active = expanded === listExpanded;
      const empty = !active ? null : <View style={s.empty}>
        {loading ? <><ActivityIndicator color={pilotColor(colors.ink)} /><Text style={s.hint}>Finding your next journey…</Text></>
          : <Text style={s.emptyText}>{error ? 'A small detour. Tap Refresh to try again.' : emptyText || 'The next story is still to come. No public journeys yet.'}</Text>}
      </View>;
      const more = active && visible < journeys.length
        ? <Pressable accessibilityRole="button" accessibilityLabel="More journeys" onPress={() => setVisible(count => count + 24)} style={s.more}><Text style={s.refreshText}>More journeys →</Text></Pressable> : null;
      if (!listExpanded) return <ArcCarousel data={active ? covered : NO_JOURNEYS} source={active ? shown : NO_JOURNEYS} selectedId={selectedId} photoRetry={photoRetry}
        availableWidth={availableWidth} onLocate={onLocate} onOpen={onOpen} onMeasure={measureCard} listStyle={s.list} itemsStyle={s.arcItems} empty={empty} />;
      return <FlatList key="home-grid-3" {...scroll} numColumns={3} columnWrapperStyle={s.gridRow}
        initialNumToRender={3} maxToRenderPerBatch={2} windowSize={3} updateCellsBatchingPeriod={50}
        onScroll={event => { scroll.onScroll(event); sheet.offset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={16}
        data={active ? covered : NO_JOURNEYS} keyExtractor={item => item.id} style={s.list}
        extraData={photoRetry}
        showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator
        contentContainerStyle={[s.items, s.expandedItems, { paddingBottom: clearance + 10 }]}
        renderItem={({ item, index }) => <ExploreTile key={item.id + ':' + photoRetry} journey={item} columns={3}
          separators={{ left: index % 3 !== 0, top: index >= 3 }} selected={selectedId === item.id} onOpen={() => onOpen(item.id)} onLocate={() => onLocate(item.id)} />}
        ListEmptyComponent={empty}
        ListFooterComponent={!active ? null : more ?? (journeys.length > 0 ? <Text style={s.end}>You’re up to date with recent journeys.</Text> : null)}
      />;
    })()}
    </View>)}
    </View>
  </Animated.View>;
}
// One list cell: scroll-linked scale/opacity (and, unless reduced motion, the arc tilt and drop).
// Transform and opacity only, so the native driver runs it without JS frames.
function ArcCell({ index, interval, scrollX, reduceMotion, children }: {
  index: number; interval: number; scrollX: Animated.Value; reduceMotion: boolean; children: ReactElement;
}) {
  const style = useMemo(() => {
    const inputRange = arcInputRange(index, interval), out = arcOutputs(reduceMotion);
    const map = <T extends number | string>(outputRange: T[]) => scrollX.interpolate({ inputRange, outputRange: outputRange as number[] | string[], extrapolate: 'clamp' });
    return { opacity: map(out.opacity), transform: [{ translateY: map(out.translateY) }, { rotate: map(out.rotate) }, { scale: map(out.scale) }] };
  }, [index, interval, scrollX, reduceMotion]);
  return <Animated.View style={[{ width: interval, alignItems: 'center' }, style]}>{children}</Animated.View>;
}
const NO_JOURNEYS: ListJourney[] = [];
type Cell = { journey: PublicJourney; copy: number };
// One shared social state per journey id for the whole carousel (all loop copies read the same
// controller). Reads are lazy: only journeys within two cards of the centred one load, once per
// focus/foreground, so browsing never multiplies the per-cell auth.getUser + get_journey_detail reads.
function useCarouselSocial(data: PublicJourney[], centre: number, source: PublicJourney[]) {
  const auth = useSessionState();
  const userId = auth.session?.user.id ?? null;
  // Rebuilt only when the set of journeys (or the viewer) changes, not on a refresh or an async cover update.
  const idsKey = data.map(journey => journey.id).join('|') + ':' + userId;
  const dataRef = useRef(data);
  useEffect(() => { dataRef.current = data; });
  const store = useMemo(() => {
    const controllers = new Map<string, ReturnType<typeof createSocialController>>();
    for (const journey of data) {
      let port: SocialPort | null = null;
      try { port = userId ? socialPort(journey.id, userId) : null; } catch { port = null; }
      controllers.set(journey.id, createSocialController(port, journey.likes));
    }
    const listeners = new Set<() => void>();
    let version = 0;
    const bump = () => { version++; listeners.forEach(listener => listener()); };
    return { controllers, loaded: new Set<string>(), stale: new Set<string>(), waiting: new Map<string, () => void>(), bump, getVersion: () => version,
      subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);
  useEffect(() => {
    const offs = [...store.controllers.values()].map(controller => controller.subscribe(store.bump));
    return () => {
      offs.forEach(off => off());
      // Waiters must not start reads through a replaced store's (old viewer's) ports; a remount of the same store re-ensures.
      store.waiting.forEach(off => off()); store.waiting.clear(); store.loaded.clear();
    };
  }, [store]);
  const refreshCount = useRef(0);
  const version = useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
  const ensure = useCallback((around: number) => {
    const items = dataRef.current, n = items.length;
    for (let d = -2; d <= 2 && n > 0; d++) {
      const id = items[arcRealIndex(around + d, n)]?.id;
      if (!id || store.loaded.has(id)) continue;
      store.loaded.add(id);
      const controller = store.controllers.get(id);
      if (!controller) continue;
      // A card is fresh only when a load that started after the latest refresh has finished. A load already
      // in flight (busy) while the card is stale may predate the refresh, so wait for it to settle and load again.
      if (!store.stale.has(id)) { void controller.load(); continue; }
      if (store.waiting.has(id)) continue;
      // Stale: clear only when a load that started after the latest refresh (not an early return on a
      // load already in flight) has finished; otherwise wait for the in-flight load and start a new one.
      const attempt = () => {
        store.waiting.delete(id);
        if (controller.getSnapshot().busy) {
          const off = controller.subscribe(() => { if (!controller.getSnapshot().busy) { off(); if (store.waiting.get(id) === off) attempt(); } });
          store.waiting.set(id, off);
          return;
        }
        const started = refreshCount.current;
        void controller.load().finally(() => { if (refreshCount.current === started && store.stale.delete(id)) store.bump(); });
      };
      attempt();
    }
  }, [store, refreshCount]);
  const centreRef = useRef(centre);
  useEffect(() => { centreRef.current = centre; ensure(centre); }, [centre, ensure]);
  // A refresh with the same journeys keeps the controllers but re-reads likes around the centred card.
  const sourceRef = useRef(source);
  useEffect(() => {
    if (sourceRef.current === source) return;
    sourceRef.current = source;
    // Until a card's likes are re-read, show the refreshed count from the data rather than the older controller state.
    refreshCount.current++;
    for (const id of store.controllers.keys()) store.stale.add(id);
    store.loaded.clear(); ensure(centreRef.current);
  }, [source, store, ensure, refreshCount]);
  useFocusEffect(useCallback(() => {
    store.loaded.clear(); ensure(centreRef.current);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') { store.loaded.clear(); ensure(centreRef.current); } });
    return () => listener.remove();
  }, [store, ensure]));
  // Snapshots are re-read whenever `version` changes (callers put it in extraData).
  const read = useCallback((journey: PublicJourney) => {
    const state = store.controllers.get(journey.id)?.getSnapshot().state;
    // Right after a refresh a card not yet re-read shows the likes from the current data.
    return { liked: state?.liked === true, likes: userId && !store.stale.has(journey.id) ? state?.likes ?? journey.likes : journey.likes };
  }, [store, userId]);
  return { read, version };
}
// Looping snapping wheel: the loaded journeys repeat in several copies and the view lives in the middle
// copy (opening on the located journey, else the newest). The centred card is located on the globe once
// the scroll settles; the locate guard uses the real journey id, so the silent re-centre never locates again.
// With a screen reader on it is a plain one-copy list: no loop, no re-centre, no auto-locate (use the
// card's "locate" accessibility action).
function ArcCarousel({ data, source, selectedId, photoRetry, availableWidth, onLocate, onOpen, onMeasure, listStyle, itemsStyle, empty }: {
  data: PublicJourney[]; source: PublicJourney[]; selectedId: string | null; photoRetry: number; availableWidth: number;
  onLocate: (id: string) => void; onOpen: (id: string) => void; onMeasure: (height: number) => void;
  listStyle: object; itemsStyle: object; empty: ReactElement | null;
}) {
  const count = data.length;
  const cardWidth = arcCardWidth(availableWidth), interval = arcInterval(cardWidth), side = arcSidePadding(availableWidth, interval);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [screenReader, setScreenReader] = useState(false);
  const loop = !screenReader;
  // The key deliberately excludes selectedId. A refresh/retry/paging/width/loop change, or collapsing the
  // expanded grid (hidden lists get no data), re-opens the wheel centred on the located journey (else the newest).
  const resetKey = data.map(journey => journey.id).join('|') + ':' + photoRetry + ':' + interval + ':' + loop;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const startReal = useMemo(() => Math.max(0, data.findIndex(journey => journey.id === selectedId)), [resetKey]);
  const initialIndex = arcInitialIndex(count, loop, startReal);
  const [scrollX] = useState(() => new Animated.Value(arcOffsetFor(initialIndex, interval)));
  // Event handlers read the latest props through this ref instead of re-binding the scroll events.
  const latest = useRef({ data, selectedId, interval, onLocate, onOpen, reduceMotion, loop, resetKey });
  useEffect(() => { latest.current = { data, selectedId, interval, onLocate, onOpen, reduceMotion, loop, resetKey }; });
  // Settled real index, valid only for the current list; a new reset id falls back to the opening journey.
  const [settled, setSettled] = useState({ id: resetKey, real: startReal });
  const centre = settled.id === resetKey ? settled.real : startReal;
  const setCentre = useCallback((real: number) => setSettled({ id: latest.current.resetKey, real }), []);
  const listRef = useRef<FlatList<Cell>>(null);
  const centred = useRef(initialIndex), lastRequested = useRef<string | null>(null);
  const cells = useMemo(() => {
    const out: Cell[] = [];
    for (let copy = 0; copy < arcCopies(data.length, loop); copy++) for (const journey of data) out.push({ journey, copy });
    return out;
  }, [data, loop]);
  const social = useCarouselSocial(data, centre, source);
  useEffect(() => {
    scrollX.setValue(arcOffsetFor(initialIndex, interval));
    centred.current = initialIndex; lastRequested.current = null;
  }, [resetKey, scrollX, initialIndex, interval]);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (alive) setReduceMotion(value); }).catch(() => { /* keep motion on */ });
    void AccessibilityInfo.isScreenReaderEnabled().then(value => { if (alive) setScreenReader(value); }).catch(() => { /* assume off */ });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const reader = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => { alive = false; motion.remove(); reader.remove(); };
  }, []);
  // `real` is an index into the loaded journeys, never a cell index.
  const locateReal = useCallback((real: number) => {
    const { data: items, selectedId: current, onLocate: locate } = latest.current;
    const id = items[real]?.id;
    if (!id || !shouldLocateOnSettle(id, current, lastRequested.current)) return;
    lastRequested.current = id;
    locate(id);
  }, []);
  const jumpTo = useCallback((cell: number) => {
    centred.current = cell;
    listRef.current?.scrollToOffset({ offset: arcOffsetFor(cell, latest.current.interval), animated: false });
  }, []);
  const settle = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { data: items, interval: step, loop: looping } = latest.current, n = items.length;
    if (!n) return;
    const cell = arcSettleIndex(event.nativeEvent.contentOffset.x, step, arcCellCount(n, looping));
    const real = arcRealIndex(cell, n);
    setCentre(real);
    if (!looping) return;
    locateReal(real);
    const target = arcRecentreIndex(cell, n, looping);
    if (target !== null) jumpTo(target);
  }, [locateReal, jumpTo, setCentre]);
  // A drag that ends mid-snap must wait for momentum end, or one gesture would locate twice.
  const dragEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < 0.05 && arcAtSnapPoint(event.nativeEvent.contentOffset.x, latest.current.interval)) settle(event);
  }, [settle]);
  const trackCentre = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { data: items, interval: step, loop: looping } = latest.current;
    centred.current = arcSettleIndex(event.nativeEvent.contentOffset.x, step, arcCellCount(items.length, looping));
  }, []);
  // trackCentre only touches refs inside the scroll listener (never during render); the rule cannot see through Animated.event.
  // eslint-disable-next-line react-hooks/refs
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true, listener: trackCentre }), [scrollX, trackCentre]);
  // One stable handler for every cell (the card passes its index back).
  const press = useCallback((cell: number) => {
    const { data: items, interval: step, onOpen: open, reduceMotion: still, loop: looping } = latest.current, n = items.length;
    const real = arcRealIndex(cell, n), id = items[real]?.id;
    if (!id) return;
    // Screen-reader activation opens; locating goes through the "locate" accessibility action.
    if (!looping || cell === centred.current) { open(id); return; }
    lastRequested.current = null;
    if (still) {
      // A non-animated jump emits no momentum-end event: locate directly and re-centre in the same step.
      locateReal(real); setCentre(real);
      jumpTo(arcRecentreIndex(cell, n, looping) ?? cell);
    } else listRef.current?.scrollToOffset({ offset: arcOffsetFor(cell, step), animated: true });
  }, [locateReal, jumpTo, setCentre]);
  const { read, version } = social;
  const renderItem = useCallback(({ item, index }: { item: Cell; index: number }) => {
    const { liked, likes } = read(item.journey);
    return <ArcCell index={index} interval={interval} scrollX={scrollX} reduceMotion={reduceMotion}>
      <HomeJourneyCard key={item.journey.id + ':' + item.copy + ':' + photoRetry} journey={item.journey} index={index} width={cardWidth}
        selected={selectedId === item.journey.id} liked={liked} likes={likes}
        onOpen={onOpen} onLocate={onLocate} onPress={press} onHeight={onMeasure} />
    </ArcCell>;
  }, [read, interval, scrollX, reduceMotion, photoRetry, cardWidth, selectedId, onOpen, onLocate, press, onMeasure]);
  const keyExtractor = useCallback((cell: Cell) => cell.journey.id + ':' + cell.copy, []);
  // Offsets exclude the side padding: snap/centre offsets are index * interval, which the padding makes
  // the centred position. Only scrollToOffset is used for navigation; do not switch to scrollToIndex.
  const getItemLayout = useCallback((_: unknown, index: number) => ({ length: interval, offset: interval * index, index }), [interval]);
  return <Animated.FlatList key={resetKey} ref={listRef} horizontal data={cells} keyExtractor={keyExtractor} style={listStyle}
    initialScrollIndex={count ? initialIndex : undefined} getItemLayout={getItemLayout}
    initialNumToRender={5} maxToRenderPerBatch={2} windowSize={7} updateCellsBatchingPeriod={50}
    extraData={photoRetry + ':' + selectedId + ':' + reduceMotion + ':' + version}
    showsHorizontalScrollIndicator={false} snapToInterval={interval} decelerationRate="fast" disableIntervalMomentum
    scrollEventThrottle={16} onScroll={onScroll}
    onScrollBeginDrag={() => { lastRequested.current = null; }}
    onScrollEndDrag={dragEnd}
    onMomentumScrollEnd={settle}
    contentContainerStyle={[itemsStyle, count ? { paddingHorizontal: side } : null]}
    renderItem={renderItem} ListEmptyComponent={empty} />;
}
const lightStyles_s = darkPilotStyles(StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 32, borderTopRightRadius: 32,
    backgroundColor: 'rgba(232, 239, 252, 0.97)', overflow: 'hidden', borderWidth: 1, borderBottomWidth: 0, borderColor: '#FFFFFF66' },
  handleButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 4 },
  handle: { width: 32, height: 4, borderRadius: 3, backgroundColor: '#8496B3' },
  toggle: { fontSize: 9, fontWeight: '600', color: colors.muted },
  tools: { flexDirection: 'row', alignItems: 'center' },
  section: { minHeight: 36, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { flexShrink: 1, fontSize: 18, fontWeight: '700', color: '#14243F' },
  refresh: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  refreshText: { fontSize: 11, color: '#235BB2', fontWeight: '600' },
  description: { color: colors.muted, fontSize: 12, lineHeight: 18, marginHorizontal: 18, marginBottom: 6 },
  notice: { flexDirection: 'row', alignItems: 'center', minHeight: 22, paddingHorizontal: 18 },
  hint: { flex: 1, fontSize: 10, lineHeight: 14, color: colors.muted },
  clear: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  clearText: { fontSize: 21, color: colors.ink },
  inactiveClear: { color: '#8593A8' },
  list: { flex: 1 },
  items: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10, gap: 12, alignItems: 'flex-start' },
  arcItems: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10, alignItems: 'flex-start' },
  expandedItems: { paddingHorizontal: 0, gap: 0, alignItems: 'stretch' },
  gridRow: { gap: 0, alignItems: 'stretch', justifyContent: 'flex-start' },
  empty: { maxWidth: 300, minHeight: 92, padding: 16, gap: 8, justifyContent: 'center' },
  emptyText: { color: colors.ink, fontSize: 12, lineHeight: 18 },
  more: { minHeight: 44, minWidth: 120, padding: 16, alignItems: 'center', justifyContent: 'center' },
  end: { color: colors.muted, fontSize: 11, paddingVertical: 16 },
}));
