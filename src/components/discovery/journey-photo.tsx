import { darkPilotStyles } from '@/theme/dark-pilot';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { CachedImage, photoIdentity } from './cached-image';
import { StaticMapLayer, useStaticMap, type MapFallback } from './static-map-photo';
import { colors } from './ui';

// Photo first; without a usable photo: a static map (create/draft flows), then the
// caller's fallback (journey/stop art), then the generic fallback.
export function JourneyPhoto({ uri, label, ratio = 1.9, fill = false, thumbnail = false, onError, fit = 'cover', map, mapLabel, fallback }: { uri: string | null; label: string; ratio?: number; fill?: boolean; thumbnail?: boolean; fit?: 'cover' | 'contain'; onError?: () => void; map?: MapFallback | null; mapLabel?: string; fallback?: ReactNode }) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const mapState = useStaticMap(map);
  const available = uri && failedUri !== uri;
  // A renewed link to the same photo keeps the picture on screen instead of remounting it.
  const identity = uri ? photoIdentity(uri) : null;
  return <View style={[styles.frame, fill ? { flex: 1, height: '100%' } : { aspectRatio: ratio }]}>
    {available ? <>
      <CachedImage key={identity} source={{ uri }} accessibilityLabel={label} style={styles.image} resizeMode={fit}
        onLoad={() => setLoaded(identity)} onError={() => { setFailedUri(uri); setLoaded(null); onError?.(); }} />
      {loaded !== identity && <View pointerEvents="none" style={styles.loading} accessibilityLabel="Loading photo" accessibilityRole="progressbar"><ActivityIndicator color={colors.ink} /></View>}
    </> : mapState.active ? <View style={styles.map} accessible accessibilityRole="image" accessibilityLabel={mapLabel || 'Map preview. No photo yet. ' + label}><StaticMapLayer state={mapState} /></View>
      : fallback ? <View style={styles.map} testID="journey-photo-fallback">{fallback}</View>
      : <View style={[styles.fallback, thumbnail && { padding: 0, gap: 0 }]} accessible accessibilityLabel="No journey photo available">
      <Text style={[styles.symbol, thumbnail && { fontSize: 20 }]}>↗</Text>{!thumbnail && <Text style={styles.label}>A journey worth discovering</Text>}
    </View>}
  </View>;
}
const styles = darkPilotStyles(StyleSheet.create({
  frame: { width: '100%', backgroundColor: colors.pale, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  map: { flex: 1 },
  loading: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.pale, justifyContent: 'center', alignItems: 'center' },
  fallback: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 20 },
  symbol: { color: colors.green, fontSize: 38 },
  label: { color: colors.ink, fontWeight: '500', fontSize: 13 },
}));
