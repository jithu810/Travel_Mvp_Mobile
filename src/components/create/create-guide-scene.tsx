import { useEffect, useState } from 'react';
import { AccessibilityInfo, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMapBuddy } from '@/hooks/use-map-buddy';
import { guideLine, partyFrame, partyScale, partySheet, speechGap, speechHeight, type CreateGuide } from '@/lib/create/guide';

const party = require('../../../assets/journey-buddy/party.png');
const width = partySheet.cellWidth * partyScale, height = partySheet.cellHeight * partyScale;
// A standing group moves for this many frames (10 seconds), then rests to save battery.
const restAfter = 20;
// Buddy asks the + screen's questions from the top of the globe, and the chosen group walks there
// only while the globe really turns under them. He replaces the floating Buddy here and stays
// tappable for help; with reduced motion only the picture and words change.
export function CreateGuideScene({ guide, turning, top, onHelping }: { guide: CreateGuide; turning: boolean; top: number; onHelping: (helping: boolean) => void }) {
  const [loaded, setLoaded] = useState(false), [failed, setFailed] = useState(false), [reduceMotion, setReduceMotion] = useState(true);
  const [frame, setFrame] = useState(0);
  const buddy = useMapBuddy(loaded && !failed);
  useEffect(() => {
    let active = true, changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { changed = true; if (active) setReduceMotion(value); });
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active && !changed) setReduceMotion(value); }).catch(() => { /* Stay still when the preference is unknown. */ });
    return () => { active = false; subscription.remove(); };
  }, []);
  const playing = buddy.visible && !buddy.helping && !reduceMotion, { row, fps } = partyFrame(guide, turning);
  useEffect(() => {
    if (!playing) return;
    let left = turning ? Infinity : restAfter;
    const timer = setInterval(() => {
      if (--left <= 0) { clearInterval(timer); setFrame(0); }
      else setFrame(value => (value + 1) % partySheet.frames);
    }, 1000 / fps);
    return () => clearInterval(timer);
  }, [playing, fps, row, turning]);
  // The globe waits while his help is open.
  const { helping } = buddy;
  useEffect(() => { onHelping(helping); return () => onHelping(false); }, [helping, onHelping]);
  if (failed || !buddy.enabled) return null;
  const canHelp = buddy.visible && buddy.canHelp && !guide.saving;
  return <View pointerEvents="box-none" style={[s.scene, { top, opacity: buddy.visible ? 1 : 0 }]}>
    <Text accessible={false} importantForAccessibility="no" maxFontSizeMultiplier={1.15} numberOfLines={1} style={s.line}>{guideLine(guide)}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Buddy messages" accessibilityHint="Opens Buddy guidance" disabled={!canHelp} accessibilityState={{ disabled: !canHelp }}
      onPress={event => { buddy.openHelp({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }); }} style={s.party}>
      <Image accessible={false} source={party} fadeDuration={0} resizeMode="stretch" resizeMethod="scale" onLoad={() => setLoaded(true)} onError={() => setFailed(true)}
        style={{ position: 'absolute', width: partySheet.width * partyScale, height: partySheet.height * partyScale, left: -(reduceMotion ? 0 : frame) * width, top: -row * height }} />
    </Pressable>
  </View>;
}
const s = StyleSheet.create({
  scene: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: speechGap },
  line: { height: speechHeight, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14, backgroundColor: '#F4F7FF', color: '#15243D', fontSize: 14, lineHeight: 20, fontWeight: '600' },
  party: { width, height, overflow: 'hidden' },
});
