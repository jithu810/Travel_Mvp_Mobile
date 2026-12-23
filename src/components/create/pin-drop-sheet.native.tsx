import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { pinPlace } from '@/lib/create/pin';
import { round6 } from '@/lib/create/model';
import type { Place } from '@/lib/create/model';
import type { PinDropSheetProps } from './pin-drop-sheet';

type MapboxModule = typeof import('@rnmapbox/maps');
type CameraRef = import('@rnmapbox/maps').Camera;
const token = process.env.EXPO_PUBLIC_MAPBOX_TOKEN?.trim();
let configured = false;
const NUDGE_METRES = 50;

/**
 * Full-screen pin placement. The search result only positions the camera; the saved
 * coordinates are the map centre under the fixed pin, and the saved name is the user's text.
 * Nothing from the geocoder (name, label, id) is read here.
 */
export function PinDropSheet({ initial, initialName, onConfirm, onCancel }: PinDropSheetProps) {
  const [mapbox] = useState<MapboxModule | null>(() => {
    if (!token) return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const module = require('@rnmapbox/maps') as MapboxModule;
      if (!configured) { void (module.default ?? module).setAccessToken(token); configured = true; }
      return module;
    } catch { return null; }
  });
  const [reduceMotion, setReduceMotion] = useState(true);
  const [name, setName] = useState(initialName.slice(0, 200));
  const [failed, setFailed] = useState(!mapbox);
  const center = useRef({ latitude: initial.latitude, longitude: initial.longitude });
  const camera = useRef<CameraRef>(null);
  const gestureSeen = useRef(false), confirmed = useRef(false);
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    let active = true, receivedChange = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { receivedChange = true; if (active) setReduceMotion(value); });
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active && !receivedChange) setReduceMotion(value); }).catch(() => { /* keep motion-safe default */ });
    return () => { active = false; subscription.remove(); };
  }, []);
  // The pin must be moved by the user: a drag gesture was seen AND the centre left the searched point.
  const read = (state: { properties?: { center?: unknown }; gestures?: { isGestureActive?: boolean } } | null | undefined) => {
    const c = state?.properties?.center;
    if (!Array.isArray(c) || c.length < 2 || typeof c[0] !== 'number' || typeof c[1] !== 'number' || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return;
    center.current = { latitude: c[1], longitude: c[0] };
    if (state?.gestures?.isGestureActive) gestureSeen.current = true;
    // Compare at pin precision, so a sub-0.1 m wobble never counts as moving the pin.
    setMoved(gestureSeen.current && differs(center.current));
  };
  const differs = (point: { latitude: number; longitude: number }) => round6(point.latitude) !== round6(initial.latitude) || round6(point.longitude) !== round6(initial.longitude);
  // Accessible alternative to dragging: pan about 50 m (about 5 px at the sheet's zoom 14). Counts as a user move.
  const nudge = (north: number, east: number) => {
    const { latitude, longitude } = center.current;
    const lat = Math.max(-85.05, Math.min(85.05, latitude + north * NUDGE_METRES / 111320));
    const lng = ((longitude + east * NUDGE_METRES / (111320 * Math.max(Math.cos(lat * Math.PI / 180), 0.01)) + 540) % 360) - 180;
    gestureSeen.current = true;
    read({ properties: { center: [lng, lat] } });
    camera.current?.setCamera({ centerCoordinate: [lng, lat], animationDuration: 0, animationMode: 'moveTo' });
  };
  const place = pinPlace(name, initial);
  const canUse = !!place && moved && !failed;
  const confirm = () => {
    if (confirmed.current || !gestureSeen.current || !differs(center.current) || failed) return;
    const result: Place | null = pinPlace(name, center.current);
    if (!result) return;
    confirmed.current = true; onConfirm(result);
  };
  const Mapbox = mapbox ? (mapbox.default ?? mapbox) : null;
  return <Modal visible animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onCancel}>
    <SafeAreaView style={s.page}>
      <KeyboardAvoidingView style={s.page} behavior="padding">
        <View style={s.mapWrap} accessibilityLabel="Map. Move the map to place the pin." onTouchMove={() => { gestureSeen.current = true; }}>
          {Mapbox && !failed ? <Mapbox.MapView style={s.map} styleURL={Mapbox.StyleURL.Outdoors} pitchEnabled={false} rotateEnabled={false} surfaceView={false} requestDisallowInterceptTouchEvent
            scaleBarEnabled={false} logoEnabled attributionEnabled onCameraChanged={read} onMapIdle={read} onMapLoadingError={() => setFailed(true)}>
            <Mapbox.Camera ref={camera} defaultSettings={{ centerCoordinate: [initial.longitude, initial.latitude], zoomLevel: 14 }} minZoomLevel={2} maxZoomLevel={19} />
          </Mapbox.MapView> : <View style={s.unavailable}><Text style={s.note}>{failed ? 'The map could not load. Close this and try again.' : 'Loading map…'}</Text></View>}
          {Mapbox && !failed && <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={s.pinLayer}><View style={s.pinHead} /><View style={s.pinTip} /></View>}
        </View>
        <View style={s.panel}>
          <Text accessibilityRole="header" style={s.title}>Place your pin</Text>
          <Text accessibilityLiveRegion="polite" numberOfLines={2} style={[s.note, s.hint]}>{failed ? 'The map is unavailable. Map © Mapbox' : moved ? 'Pin placed. Move again or use this spot. Map © Mapbox' : 'Drag the map or use the arrows to place the pin. Map © Mapbox'}</Text>
          <View style={s.row}>{([['Move pin north', '↑', 1, 0], ['Move pin south', '↓', -1, 0], ['Move pin east', '→', 0, 1], ['Move pin west', '←', 0, -1]] as const).map(([label, glyph, north, east]) =>
            <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: failed }} disabled={failed} onPress={() => nudge(north, east)} style={[s.button, failed && s.dim]}><Text accessible={false} style={s.buttonText}>{glyph}</Text></Pressable>)}</View>
          <TextInput accessibilityLabel="Pin name" value={name} onChangeText={setName} maxLength={200} placeholder="Name this spot" placeholderTextColor="#6B7488" style={s.input} />
          <View style={s.row}>
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={onCancel} style={s.button}><Text style={s.buttonText}>Cancel</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Use this spot" accessibilityState={{ disabled: !canUse }} disabled={!canUse} onPress={confirm} style={[s.button, s.primary, !canUse && s.dim]}><Text style={[s.buttonText, s.primaryText]}>Use this spot</Text></Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#EDF1F8' },
  mapWrap: { flex: 1, minHeight: 160 }, map: { flex: 1 },
  unavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  pinLayer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  // Tip of the pin sits exactly on the map centre: head is lifted by its own height + tip.
  pinHead: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#D8402F', borderWidth: 3, borderColor: '#FFFFFF', transform: [{ translateY: -14 }] },
  pinTip: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: '#101B2E', borderWidth: 1, borderColor: '#FFFFFF' },
  panel: { gap: 8, padding: 14, backgroundColor: '#EAF0F9', borderTopWidth: 1, borderTopColor: '#FFFFFF' },
  title: { color: '#101B2E', fontSize: 20, lineHeight: 26, fontWeight: '700' },
  note: { color: '#505D73', fontSize: 12, lineHeight: 17 },
  hint: { minHeight: 34 },
  input: { minHeight: 48, borderRadius: 18, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#F1F3F8', paddingHorizontal: 14, paddingVertical: 10, color: '#18243B', fontSize: 16 },
  row: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, minHeight: 48, borderRadius: 18, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#F0F3FA', alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: '#3566D8' }, dim: { opacity: 0.5 },
  buttonText: { color: '#202C43', fontSize: 14, fontWeight: '700' }, primaryText: { color: '#FFFFFF' },
});
