import { useEffect, useState } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useMapBuddy } from '@/hooks/use-map-buddy';
import { resolveBuddyAnimation, spriteFrame } from '@/lib/buddy/animations';
import { sceneHeight, sceneScale, sceneSpots, sceneSteps, sceneWidth, type SceneStep } from '@/lib/create/empty-scene';
import { DraftRouteIllustration } from './draft-route-illustration';

const size = 72;
const names = ['idle', 'walk', 'run', 'wave', 'camera'] as const;
const clips = Object.fromEntries(names.map(name => [name, resolveBuddyAnimation(name)!])) as Record<SceneStep['clip'], NonNullable<ReturnType<typeof resolveBuddyAnimation>>>;

// Mounted when Buddy lifts his camera: the picture pops up after the flash in his fifth frame
// (4 fps, so one second in) and stays until he runs back.
function Snapshot() {
  const [picture] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.timing(picture, { toValue: 1, delay: 1150, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false });
    animation.start();
    return () => animation.stop();
  }, [picture]);
  return <Animated.View style={[s.picture, { opacity: picture, transform: [{ scale: picture }, { rotate: '6deg' }] }]}><View style={s.sky}><View style={s.sun} /><View style={s.hill} /></View></Animated.View>;
}
// Buddy shows what an empty journey is for. He owns this page's artwork while he plays, so the
// floating Buddy steps aside; with reduced motion or Buddy off the still illustration stays.
export function EmptyJourneyScene({ active, reduceMotion }: { active: boolean; reduceMotion: boolean }) {
  const scale = sceneScale(useWindowDimensions().height);
  const [loaded, setLoaded] = useState<readonly string[]>([]), [failed, setFailed] = useState(false);
  const buddy = useMapBuddy(active && !reduceMotion && !failed && names.every(name => loaded.includes(name)));
  const playing = buddy.visible && !buddy.helping;
  const [index, setIndex] = useState(0), [sprite, setSprite] = useState({ index: 0, frame: 0 });
  const [x] = useState(() => new Animated.Value(sceneSteps[0].from));
  const step = sceneSteps[index], clip = clips[step.clip], frame = sprite.index === index ? sprite.frame : 0;
  useEffect(() => {
    if (!playing) return;
    // A pause restarts the current step, so Buddy never jumps to a later spot.
    x.setValue(step.from);
    const move = step.from === step.to ? null : Animated.timing(x, { toValue: step.to, duration: step.duration, easing: Easing.linear, useNativeDriver: true, isInteraction: false });
    move?.start();
    let shown = 0;
    const frames = setInterval(() => { shown = clip.loop ? (shown + 1) % clip.frames : Math.min(clip.frames - 1, shown + 1); setSprite({ index, frame: shown }); }, 1000 / clip.fps);
    const next = setTimeout(() => setIndex((index + 1) % sceneSteps.length), step.duration);
    return () => { clearInterval(frames); clearTimeout(next); move?.stop(); };
  }, [playing, index, step, clip, x]);
  if (reduceMotion || failed || !buddy.enabled) return <DraftRouteIllustration />;
  const facing = step.to > step.from ? 'right' : 'left';
  const align = step.to === sceneSpots[0] ? 'flex-start' : step.to === sceneSpots[1] ? 'center' : 'flex-end';
  return <View style={{ width: sceneWidth * scale, height: sceneHeight * scale, alignSelf: 'center' }}><View style={[s.scene, { transform: [{ scale }] }]}>
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <View style={s.path} />
      {sceneSpots.map(spot => <View key={spot} style={[s.pin, { left: spot - 10 }]}><View style={s.dot} /></View>)}
      {step.photo && <Snapshot />}
      {buddy.visible && step.line && <View style={[s.speech, { alignItems: align }]}><Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={s.line}>{step.line}</Text></View>}
    </View>
    <Animated.View style={[s.buddy, { opacity: buddy.visible ? 1 : 0, transform: [{ translateX: x }] }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Buddy messages" accessibilityHint="Opens Buddy guidance" disabled={!buddy.visible || !buddy.canHelp} accessibilityState={{ disabled: !buddy.visible || !buddy.canHelp }} hitSlop={4}
        onPress={event => { buddy.openHelp({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }); }} style={[s.frame, { transform: [{ scaleX: facing === clip.facing ? 1 : -1 }] }]}>
        {names.map(name => <Image key={name} accessible={false} source={clips[name].source} fadeDuration={0} resizeMode="stretch" resizeMethod="scale"
          onLoad={() => setLoaded(old => old.includes(name) ? old : [...old, name])} onError={() => setFailed(true)}
          style={{ position: 'absolute', ...spriteFrame(clips[name], step.clip === name ? frame : 0, size), opacity: step.clip === name ? 1 : 0 }} />)}
      </Pressable>
    </Animated.View>
  </View></View>;
}
const s = StyleSheet.create({
  scene: { width: sceneWidth, height: sceneHeight, transformOrigin: 'top left' },
  path: { position: 'absolute', left: sceneSpots[0], width: sceneSpots[2] - sceneSpots[0], top: 111, height: 2, borderRadius: 2, backgroundColor: '#849CC9', opacity: 0.75 },
  pin: { position: 'absolute', top: 102, width: 20, height: 20, borderWidth: 1.5, borderColor: '#ABC8F3', borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#15243D' },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#B5CFFF' },
  speech: { position: 'absolute', top: 0, left: 0, right: 0 },
  line: { overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14, backgroundColor: '#F4F7FF', color: '#15243D', fontSize: 14, lineHeight: 20, fontWeight: '600' },
  buddy: { position: 'absolute', left: -size / 2, top: 40, width: size, height: size },
  frame: { width: size, height: size, overflow: 'hidden' },
  picture: { position: 'absolute', left: 184, top: 42, width: 50, height: 48, padding: 4, paddingBottom: 9, borderRadius: 5, backgroundColor: '#FFFFFF' },
  sky: { flex: 1, overflow: 'hidden', borderRadius: 2, backgroundColor: '#7DB7F0' },
  sun: { position: 'absolute', right: 6, top: 4, width: 10, height: 10, borderRadius: 5, backgroundColor: '#FFD36B' },
  hill: { position: 'absolute', left: -6, bottom: -18, width: 42, height: 32, borderRadius: 21, backgroundColor: '#3F9A6E' },
});
