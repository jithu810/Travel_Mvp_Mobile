import { darkPilotStyles } from '@/theme/dark-pilot';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DiscoveryGlobe } from '../discovery/globe/discovery-globe';
import { discoveryPoints } from '@/lib/discovery/map';
import type { DestinationFocus } from '@/lib/discovery/destination-camera';
import { guideLayout, guideRequest, type CreateGuide } from '@/lib/create/guide';
import { CreateGuideScene } from './create-guide-scene';
const points = discoveryPoints(null);
const route: [number, number][][] = [];
const noOpen = () => {};
export function CreateJourneyHeader({ destination = null, destinationVersion = 0, keyboardOpen = false, guide = null }: { guide?: CreateGuide | null; destination?: DestinationFocus | null; destinationVersion?: number; keyboardOpen?: boolean }) {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const topInset = Math.max(0, insets.top);
  const bannerHeight = topInset + (keyboardOpen ? 72 : Math.max(112, Math.min(240, width * 0.62, height - topInset - 590)));
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  // null until the globe is ready, then whether it is turning.
  const [turning, setTurning] = useState<boolean | null>(null), [helping, setHelping] = useState(false);
  const layout = guide && !destination && !keyboardOpen && viewport.height > 0 ? guideLayout(viewport.height, topInset) : null;
  return <View style={[s.hero, { height: bannerHeight, flexGrow: keyboardOpen ? 0 : 1 }]} onLayout={event => {
    const { width, height } = event.nativeEvent.layout;
    setViewport(old => old.width === width && old.height === height ? old : { width, height });
  }}>
    <View style={StyleSheet.absoluteFill}>
      {viewport.width > 0 && viewport.height > 0 && <DiscoveryGlobe preview destinationMode={!layout} destination={destination} destinationVersion={destinationVersion}
        points={points} route={route} onOpen={noOpen} viewport={viewport} headerInset={topInset} bottomInset={0} selectionId={null} locateVersion={0} sheetInteracting={!layout || helping}
        walkTop={layout?.paddingTop} walkRequest={guide && layout ? guideRequest(guide) : undefined} onTurning={setTurning} />}
    </View>
    {guide && layout && turning !== null && <CreateGuideScene guide={guide} turning={turning} top={layout.sceneTop} onHelping={setHelping} />}
    <View pointerEvents="none" testID="create-status-shade" style={[s.statusShade, { height: topInset + 12 }]} />
  </View>;
}
const s = darkPilotStyles(StyleSheet.create({
  hero: { marginBottom: 8, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden', backgroundColor: '#0B1823', flexShrink: 0, alignSelf: 'stretch' },
  statusShade: { position: 'absolute', top: 0, left: 0, right: 0, experimental_backgroundImage: 'linear-gradient(180deg, rgba(5,15,30,0.98) 0%, rgba(5,15,30,0.94) 75%, rgba(5,15,30,0) 100%)' },
}));
