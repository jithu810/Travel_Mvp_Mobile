import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AccessibilityInfo, Animated, AppState, Easing, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useBuddyPreference } from '@/hooks/use-journey-buddy';
import { resolveBuddyAnimation, spriteFrame } from '@/lib/buddy/animations';
import { coverBuddySize as size, coverHeight, coverLaps, coverNameTurn, coverRoute, coverSteps, type CoverRoute, type CoverStep } from '@/lib/profile/route-cover';
import { coverColor } from './profile-styles';

const names = ['run', 'wave'] as const;
const clips = Object.fromEntries(names.map(name => [name, resolveBuddyAnimation(name)!])) as Record<CoverStep['clip'], NonNullable<ReturnType<typeof resolveBuddyAnimation>>>;
// His feet sit slightly above the bottom edge of each picture.
const feet = size * 0.94;

// Artwork only: the floating Buddy and his help stay off profiles, so this one cannot be tapped.
function CoverBuddy({ route, active }: { route: CoverRoute; active: boolean }) {
  const preference = useBuddyPreference();
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [focused, setFocused] = useState(false), [turn, setTurn] = useState(0);
  const [loaded, setLoaded] = useState<readonly string[]>([]), [failed, setFailed] = useState(false);
  const [sprite, setSprite] = useState({ turn: 0, frame: 0 });
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let mounted = true, changed = false;
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { changed = true; setReduceMotion(value); });
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted && !changed) setReduceMotion(value); }).catch(() => { if (mounted && !changed) setReduceMotion(true); });
    const app = AppState.addEventListener('change', value => setForeground(value === 'active'));
    return () => { mounted = false; motion.remove(); app.remove(); };
  }, []);
  // Each visit starts a fresh set of laps.
  useFocusEffect(useCallback(() => { setTurn(0); setFocused(true); return () => setFocused(false); }, []));
  const shown = preference.loaded && preference.enabled && reduceMotion !== null && !failed;
  const resting = turn >= coverSteps.length * coverLaps, step = coverSteps[turn % coverSteps.length];
  const playing = shown && !reduceMotion && focused && foreground && active && !resting && names.every(name => loaded.includes(name));
  useEffect(() => {
    if (!shown || !reduceMotion) return;
    progress.setValue(0.5); // He stands at the middle stop.
    return () => progress.setValue(0);
  }, [shown, reduceMotion, progress]);
  useEffect(() => {
    if (!playing) return;
    // A pause restarts the current step, so Buddy never jumps to a later spot.
    progress.setValue(step.from);
    const move = step.from === step.to ? null : Animated.timing(progress, { toValue: step.to, duration: step.duration, easing: Easing.linear, useNativeDriver: true, isInteraction: false });
    move?.start();
    const clip = clips[step.clip];
    let frame = 0;
    const frames = setInterval(() => { frame = clip.loop ? (frame + 1) % clip.frames : Math.min(clip.frames - 1, frame + 1); setSprite({ turn, frame }); }, 1000 / clip.fps);
    const next = setTimeout(() => setTurn(turn + 1), step.duration);
    return () => { clearInterval(frames); clearTimeout(next); move?.stop(); };
  }, [playing, turn, step, progress]);
  if (!shown) return null;
  const still = reduceMotion || resting, clipName = still ? 'wave' : step.clip, frame = !still && sprite.turn === turn ? sprite.frame : 0;
  const facing = !still && step.to > step.from ? 'right' : 'left';
  const input = [...route.progress];
  return <Animated.View style={[s.buddy, { opacity: loaded.includes(clipName) ? 1 : 0, transform: [
    { translateX: progress.interpolate({ inputRange: input, outputRange: route.x.map(x => x - size / 2) }) },
    { translateY: progress.interpolate({ inputRange: input, outputRange: route.y.map(y => y - feet) }) }] }]}>
    {!still && turn === coverNameTurn && <View style={s.name}><Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={s.nameText}>Buddy</Text></View>}
    <View style={[s.frame, { transform: [{ scaleX: facing === clips[clipName].facing ? 1 : -1 }] }]}>
      {names.map(name => <Image key={name} accessible={false} source={clips[name].source} fadeDuration={0} resizeMode="stretch" resizeMethod="scale"
        onLoad={() => setLoaded(old => old.includes(name) ? old : [...old, name])} onError={() => setFailed(true)}
        style={{ position: 'absolute', ...spriteFrame(clips[name], clipName === name ? frame : 0, size), opacity: clipName === name ? 1 : 0 }} />)}
    </View>
  </Animated.View>;
}
// The still picture does not redraw while Buddy runs.
const RouteArt = memo(function RouteArt({ route }: { route: CoverRoute }) {
  return <View style={StyleSheet.absoluteFill}>
    <View style={[s.hill, s.hillLeft]} /><View style={[s.hill, s.hillRight]} />
    {route.dots.map((dot, index) => <View key={index} style={[s.dot, { left: dot.x - 1.5, top: dot.y - 1.5 }]} />)}
    {route.stops.map(stop => <View key={stop.x} style={[s.stop, { left: stop.x - 7.5, top: stop.y - 7.5 }]} />)}
  </View>;
});
export function RouteCover({ active = true }: { active?: boolean }) {
  const { width } = useWindowDimensions(), route = useMemo(() => coverRoute(width), [width]);
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.cover}>
    <RouteArt route={route} /><CoverBuddy route={route} active={active} />
  </View>;
}
const s = StyleSheet.create({
  cover: { height: coverHeight, overflow: 'hidden', backgroundColor: coverColor },
  hill: { position: 'absolute', width: 280, height: 280, borderRadius: 140 },
  hillLeft: { left: -90, top: 34, backgroundColor: '#24376C' }, hillRight: { right: -80, top: 22, backgroundColor: '#3A2F78' },
  dot: { position: 'absolute', width: 3, height: 3, borderRadius: 1.5, backgroundColor: '#D9CEFF' },
  stop: { position: 'absolute', width: 15, height: 15, borderRadius: 7.5, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: coverColor },
  buddy: { position: 'absolute', left: 0, top: 0, width: size, height: size },
  name: { position: 'absolute', top: -17, left: -12, right: -12, alignItems: 'center' },
  nameText: { overflow: 'hidden', paddingHorizontal: 7, borderRadius: 8, backgroundColor: '#F4F7FF', color: '#15243D', fontSize: 11, lineHeight: 16, fontWeight: '600' },
  frame: { width: size, height: size, overflow: 'hidden' },
});
