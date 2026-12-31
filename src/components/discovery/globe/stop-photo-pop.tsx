import { lightTheme } from '@/theme/mobile-theme';
import Mapbox from '@rnmapbox/maps';
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, View } from 'react-native';
import { useThumbnailSource } from '@/hooks/use-thumbnail-source';
import type { DiscoveryPoints } from '@/lib/discovery/map';
import type { TravelLeg } from '@/lib/discovery/travel';

export const POP_SIZE = 76;
export const POP_SCALE_DURATION = 450;

export function legPhotoPoint(points: DiscoveryPoints, leg: Pick<TravelLeg, 'target'>) {
  // Leg targets can be unwrapped past the date line, so compare positions rather than exact values.
  const point = points.features.find(({ geometry: { coordinates: [longitude, latitude] } }) =>
    Math.abs(latitude - leg.target[1]) < 1e-6 && Math.abs(((longitude - leg.target[0] + 540) % 360 + 360) % 360 - 180) < 1e-6);
  return point && (point.properties.photo || point.properties.photoThumbnail) ? point : null;
}

// PointAnnotation pins are still images on Android, so the growing photo is a live
// view above the pin. Mount one per leg: it grows, holds, and is back at pin size on arrival.
export function StopPhotoPop({ point, duration, pinSize = 42 }: { point: DiscoveryPoints['features'][number]; duration: number; pinSize?: number }) {
  const pinScale = pinSize / POP_SIZE;
  const { uri, onError } = useThumbnailSource(point.properties.photo, point.properties.photoThumbnail);
  const [scale] = useState(() => new Animated.Value(pinScale));
  const [startedAt] = useState(() => Date.now());
  // Set once the photo loads. A slow photo shortens the hold; one too late for this leg stays hidden.
  const [hold, setHold] = useState<number | null>(null);
  const showing = hold !== null && hold >= 0;
  useEffect(() => {
    if (hold === null || hold < 0) return;
    const animation = Animated.sequence([
      Animated.timing(scale, { toValue: 1, duration: POP_SCALE_DURATION, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false }),
      Animated.delay(hold),
      Animated.timing(scale, { toValue: pinScale, duration: POP_SCALE_DURATION, easing: Easing.in(Easing.cubic), useNativeDriver: true, isInteraction: false }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [hold, scale, pinScale]);
  if (!uri) return null;
  return <Mapbox.MarkerView coordinate={point.geometry.coordinates} anchor={{ x: 0.5, y: 0.5 }} allowOverlap pointerEvents="none">
    <View collapsable={false} accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ width: POP_SIZE, height: POP_SIZE }}>
      <Animated.View style={{ width: POP_SIZE, height: POP_SIZE, borderRadius: POP_SIZE / 2, borderWidth: 3, borderColor: '#FFFFFF',
        backgroundColor: lightTheme.text, overflow: 'hidden', opacity: showing ? 1 : 0, transform: [{ scale }] }}>
        <Image key={uri} accessible={false} source={{ uri }} resizeMode="cover" fadeDuration={0} style={{ width: '100%', height: '100%' }}
          onLoad={() => { const remaining = duration - (Date.now() - startedAt) - POP_SCALE_DURATION * 2; setHold(old => old ?? remaining); }} onError={onError} />
      </Animated.View>
    </View>
  </Mapbox.MarkerView>;
}
