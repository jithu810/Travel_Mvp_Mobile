import { lightTheme } from '@/theme/mobile-theme';
import { JourneyActionIcon } from '@/components/journey/journey-action-icon';
import { nearbyFocus, type NearbyPoint } from '@/lib/journey/nearby';
import { NearbyLocations } from '../nearby-locations';
import { useFocusEffect } from 'expo-router';
import { JourneyOverlays } from '@/components/discovery/globe/journey-overlays';
import Mapbox, { type Camera, type MapState } from '@rnmapbox/maps';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, AppState, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/components/discovery/ui';
import { globeAtmosphere, spaceColor } from '@/lib/discovery/presentation';
import { nextGlobeStyle, type GlobeStyle } from '@/lib/discovery/globe-style';
import { frameJourneyMap } from '@/lib/journey/map-camera';
import { useTravelCamera } from '@/hooks/use-travel-camera';
import type { TravelCameraCommand } from '@/lib/journey/travel-camera';
import type { JourneyStop } from '@/types/journey';
import type { JourneyMapData } from '@/lib/journey/map-data';
import { MapFallback, type MapDisplayProps } from './map-frame';
import { useBuddyProtectedBounds } from '@/hooks/use-buddy-geometry';
import { journeyBuddyControls } from '@/lib/buddy/map-controls';
import { useBuddyMapPins } from '@/hooks/use-buddy-map-pins';
import { useMapBuddy } from '@/hooks/use-map-buddy';
import { useLiveBuddySafety } from '@/hooks/use-live-buddy-safety';
import { buddyMapImageSource } from '@/lib/buddy/map-image';
import { LIVE_BUDDY_OFFSET } from '@/lib/buddy/map-presentation';
import { StoryStopPhoto } from './story-stop-photo';
import { StoryWalkingBuddy } from './story-walking-buddy';
import { useBuddyMapImage } from '@/hooks/use-buddy-map-image';

// Bundled PNG keeps the navigation arrow independent of map fonts and networking.
const travelArrowImage = { uri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABwAAAAcCAYAAAByDd+UAAAAeElEQVR4nO3TUQqAIBCEYU/TFTtrpzGIAhvcds3ZLcQfetP56qGUZn8on40JZmgs8EKWdTsedzQURMwdDQUlzA0NBTXsE5CKhoJWjIZqvwIVrI1KUVAc0+oCy5FaeA7hZlT6Ctb5x8vmtxRg86UW6PUOA4rYnN3aARXgn2yondtvAAAAAElFTkSuQmCC' };

const travelArrowImages = { 'travel-direction-arrow': travelArrowImage };
// A single 128px pose, not the eight-frame Idle sprite sheet.
const buddyMapImages = { 'journey-map-buddy': buddyMapImageSource };

let configuredToken: string | null = null;
export async function configureMap(token: string) {
  if (configuredToken === token) return;
  await Mapbox.setAccessToken(token);
  configuredToken = token;
}
export const NativeJourneyMap = memo(function NativeJourneyMap({ data, stops, retry, selectedId, onSelect, presentation = 'story', onExpand, currentPosition, navigationRoute, navigationMode = false, navigationPadding, destinationId, travelCamera, memoryPhotos, animateMemoryRoute = true, playRouteWithSelection = false, controlTopInset = 0, liveBuddy = false, storyBuddy, storyBuddySize = 36, storyBuddyMotion = 'walk', preserveEditorMarkers = false }: {
  data: JourneyMapData; stops: JourneyStop[]; retry: () => void; selectedId?: string | null; onSelect?: (id: string) => void;
} & MapDisplayProps) {
  const camera = useRef<Camera>(null);
  const bottom = navigationPadding?.bottom ?? 220;
  const fitProtection = useBuddyProtectedBounds(), locationProtection = useBuddyProtectedBounds();
  const memoryPreview = memoryPhotos !== undefined && !navigationMode;
  const compactMemoryMarkers = memoryPreview && !!storyBuddy && !preserveEditorMarkers;
  const photoPinSize = compactMemoryMarkers ? 28 : 42;
  const [focused, setFocused] = useState(true);
  const [memoryIdle, setMemoryIdle] = useState(false);
  const [nearby, setNearby] = useState<NearbyPoint[]>([]);
  const nearbyPoints = useMemo(() => data.markers.map(m => ({ id: m.id, name: m.name, coordinate: m.coordinate })), [data.markers]);
  const touching = useRef(false);
  const lastSelection = useRef(selectedId);
  // True from the first render: Android can report the one layout before effects run, and dropping it
  // leaves no viewport, so the map is never created and never times out. Cleanup still sets it false.
  const mounted = useRef(true);
  const foreground = useRef(AppState.currentState === 'active');
  const pose = useRef<MapState['properties'] | null>(null);
  const transitioning = useRef(false);
  const loopTransition = useRef(false);
  const fitted = useRef<{ frame: NonNullable<ReturnType<typeof frameJourneyMap>>; style: GlobeStyle } | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [mapState, setMapState] = useState<{ style: GlobeStyle; ready: boolean }>({ style: 'satellite', ready: false });
  const [reduceMotion, setReduceMotion] = useState(true);
  const [motionKnown, setMotionKnown] = useState(false);
  const { style, ready } = mapState;
  const buddyImage = useBuddyMapImage(liveBuddy, style);
  const failed = style === 'failed';
  const pinCoordinates = useMemo(() => data.markers.map(marker => marker.coordinate), [data.markers]);
  const pins = useBuddyMapPins(pinCoordinates, ready && !failed);
  const { setFrame: setPinFrame } = pins;
  const validCurrentPosition = !!currentPosition && Number.isFinite(currentPosition.latitude) && Math.abs(currentPosition.latitude) <= 90 && Number.isFinite(currentPosition.longitude) && Math.abs(currentPosition.longitude) <= 180;
  const liveCoordinates = validCurrentPosition ? [[currentPosition!.longitude, currentPosition!.latitude], ...pinCoordinates] : [];
  const compactControls = presentation === 'expanded' && !!onExpand && !navigationMode;
  const liveControls = [...journeyBuddyControls({ x: 0, y: 0, ...viewport }, navigationMode, bottom, controlTopInset + (compactControls ? 44 : 0), presentation !== 'preview'),
    { x: 0, y: 0, width: viewport.width, height: navigationPadding?.top ?? 80 },
    { x: 0, y: viewport.height - bottom, width: viewport.width, height: bottom },
    { x: 12, y: viewport.height - bottom - 80, width: 120, height: 44 },
    { x: viewport.width - 232, y: viewport.height - bottom - 84, width: 170, height: 48 },
    { x: 12, y: viewport.height - bottom - 136, width: 110, height: 44 }];
  const liveSafety = useLiveBuddySafety(liveCoordinates, viewport, liveControls, liveBuddy && navigationMode && ready && appActive && !failed && buddyImage.ready && validCurrentPosition);
  // Camera motion and a pending projection keep ownership once the companion was
  // clear, so GPS following never hands Buddy back to (and remounts) the floating host.
  const mapBuddy = useMapBuddy(ready && !failed && buddyImage.ready && appActive && liveBuddy && liveSafety.present, liveBuddy && navigationMode);
  const { mapRef: pinMapRef } = pins, { mapRef: safetyMapRef } = liveSafety;
  const mapRef = useCallback((node: Parameters<typeof pinMapRef>[0]) => { pinMapRef(node); safetyMapRef(node); }, [pinMapRef, safetyMapRef]);
  const buddyHelpProtection = useBuddyProtectedBounds(), buddyRetryProtection = useBuddyProtectedBounds();
  const projectControls = useCallback((rect: { x: number; y: number; width: number; height: number }) => { setPinFrame(rect); return journeyBuddyControls(rect, navigationMode, bottom, controlTopInset + (compactControls ? 44 : 0), presentation !== 'preview'); }, [setPinFrame, navigationMode, bottom, controlTopInset, presentation, compactControls]);
  const controlsProtection = useBuddyProtectedBounds(projectControls);
  const selected = data.markers.find(marker => marker.id === selectedId);
  const frame = useMemo(() => frameJourneyMap(stops, viewport, navigationMode
    ? { paddingTop: navigationPadding?.top ?? 80, paddingBottom: navigationPadding?.bottom ?? 220, paddingLeft: 28, paddingRight: 28 }
    : presentation === 'preview'
    ? { paddingTop: 14, paddingBottom: 24, paddingLeft: 24, paddingRight: 80 }
    : { paddingTop: 72, paddingBottom: 32, paddingLeft: 28, paddingRight: 28 }), [stops, viewport, presentation, navigationMode, navigationPadding?.top, navigationPadding?.bottom]);
  const cancelTransition = useCallback(() => {
    const current = pose.current;
    if (transitioning.current && current) camera.current?.setCamera({
      centerCoordinate: current.center, zoomLevel: current.zoom, heading: current.heading, pitch: current.pitch,
      animationMode: 'easeTo', animationDuration: 0,
    });
    transitioning.current = false; loopTransition.current = false;
  }, []);
  useEffect(() => { if (reduceMotion && loopTransition.current) cancelTransition(); }, [reduceMotion, cancelTransition]);
  useFocusEffect(useCallback(() => {
    if (!memoryPreview) return;
    setFocused(true);
    return () => { touching.current = false; setNearby([]); setFocused(false); setMemoryIdle(false); cancelTransition(); storyBuddy?.pause(); };
  }, [memoryPreview, cancelTransition, storyBuddy]));
  const selectMemory = useCallback((id: string) => {
    if (!mounted.current || !foreground.current) return;
    if (memoryPreview) setMemoryIdle(false);
    const group = !navigationMode ? nearbyFocus(nearbyPoints, id, pose.current?.zoom ?? 0) : null;
    if (group && group.choices.length > 1) { setNearby(group.choices); return; }
    if (group && id === lastSelection.current) camera.current?.setCamera({ centerCoordinate: group.centerCoordinate, zoomLevel: group.zoomLevel, animationMode: 'easeTo', animationDuration: reduceMotion ? 0 : 450 });
    onSelect?.(id);
  }, [memoryPreview, onSelect, navigationMode, nearbyPoints, reduceMotion]);
  const memoryPoints = useMemo(() => ({ type: 'FeatureCollection' as const, features: data.markers.map(marker => ({
    type: 'Feature' as const, id: marker.id, geometry: { type: 'Point' as const, coordinates: marker.coordinate },
    properties: { journeyId: marker.id, name: marker.name, photo: memoryPhotos?.[marker.id] || null, photoThumbnail: stops.find(stop => stop.id === marker.id)?.photoThumbnail || null },
  })) }), [data.markers, memoryPhotos, stops]);
  const moveToLocation = useCallback((command: TravelCameraCommand) => {
    // GPS/camera observers can receive AppState before this component's listener.
    if (!mounted.current || AppState.currentState !== 'active') return;
    transitioning.current = command.animationDuration > 0;
    camera.current?.setCamera(command);
  }, []);
  const follow = useTravelCamera(navigationMode ? travelCamera : undefined, moveToLocation, cancelTransition, {
    ready: ready && !failed, reduceMotion, top: navigationPadding?.top ?? 80, bottom: navigationPadding?.bottom ?? 220,
  });
  const { canMove, explore } = follow;
  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', state => {
      if (!mounted.current) return;
      foreground.current = state === 'active';
      if (!foreground.current) { cancelTransition(); storyBuddy?.pause(); touching.current = false; setMemoryIdle(false); }
      setAppActive(foreground.current);
    });
    return () => { mounted.current = false; cancelTransition(); storyBuddy?.pause(); subscription.remove(); };
  }, [cancelTransition, storyBuddy]);
  useEffect(() => {
    let active = true;
    let changed = false;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active && !changed) { setReduceMotion(value); setMotionKnown(true); } }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { changed = true; if (active) { setReduceMotion(value); setMotionKnown(true); } });
    return () => { active = false; subscription.remove(); };
  }, []);
  const points = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: data.markers.map(marker => ({
      type: 'Feature' as const, id: marker.id,
      geometry: { type: 'Point' as const, coordinates: marker.coordinate },
      properties: { id: marker.id, number: String(marker.number), selected: marker.id === selectedId, destination: navigationMode && marker.id === destinationId },
    })),
  }), [data.markers, selectedId, navigationMode, destinationId]);
  const fit = useCallback(() => {
    if (!frame || !ready || failed || !mounted.current || !foreground.current || (memoryPreview && !focused)) return;
    if (navigationMode && travelCamera && !canMove()) return;
    storyBuddy?.cancelLoop();
    transitioning.current = !reduceMotion;
    camera.current?.setCamera({ ...frame.camera, animationMode: 'easeTo', animationDuration: reduceMotion ? 0 : 450 });
  }, [frame, ready, failed, reduceMotion, navigationMode, travelCamera, canMove, memoryPreview, focused, storyBuddy]);
  useEffect(() => {
    if (!ready || !appActive || !frame) return;
    // Accessibility updates must not reset a map the traveler has already panned.
    if (fitted.current?.frame === frame && fitted.current.style === style) return;
    fitted.current = { frame, style };
    // Following owns Travel's camera. Sheet measurements must not refit over GPS or exploration.
    if (navigationMode && travelCamera) return;
    fit();
  }, [ready, appActive, frame, style, fit, navigationMode, travelCamera]);
  useEffect(() => {
    if (!ready || failed || !mounted.current || !foreground.current || (memoryPreview && !focused) || (navigationMode && travelCamera && !canMove())) { if (!memoryPreview) lastSelection.current = selectedId; return; }
    if (selected && selectedId !== lastSelection.current && !(storyBuddy?.get().loopPhase === 'jump' && !navigationMode)) {
      // Story Buddy walks toward the selected stop while the camera keeps the
      // normal move-to-stop behavior; selection never re-fits the whole journey.
      if (navigationMode) explore();
      loopTransition.current = false;
      transitioning.current = !reduceMotion;
      const currentZoom = pose.current?.zoom ?? frame?.camera.zoomLevel ?? 0;
      const local = !navigationMode ? nearbyFocus(nearbyPoints, selected.id, currentZoom) : null;
      camera.current?.setCamera({
      ...(local && local.zoomLevel > currentZoom + 0.01 ? { zoomLevel: local.zoomLevel } : {}),
      centerCoordinate: [selected.coordinate[0], Math.max(-85.0511287798066, Math.min(85.0511287798066, selected.coordinate[1]))],
      animationMode: 'easeTo', animationDuration: reduceMotion || (storyBuddy?.get().loopSelectionId === selectedId && storyBuddy?.get().loopCameraDuration === 0) ? 0 : 450,
      });
    }
    lastSelection.current = selectedId;
  }, [ready, failed, selected, selectedId, reduceMotion, navigationMode, travelCamera, explore, canMove, memoryPreview, focused, nearbyPoints, frame, storyBuddy]);
  useEffect(() => {
    if (!storyBuddy || navigationMode) return;
    let seen = storyBuddy.get().loopCameraRevision;
    return storyBuddy.subscribe(() => {
      const state = storyBuddy.get();
      if (state.loopCameraRevision === seen) return;
      seen = state.loopCameraRevision;
      if (!state.loopTarget || !ready || failed || !focused || !mounted.current || !foreground.current || touching.current || !motionKnown) return;
      transitioning.current = !reduceMotion; loopTransition.current = !reduceMotion;
      camera.current?.setCamera({ centerCoordinate: [state.loopTarget[0], Math.max(-85.0511287798066, Math.min(85.0511287798066, state.loopTarget[1]))], animationMode: 'easeTo', animationDuration: reduceMotion ? 0 : 1600 });
    });
  }, [storyBuddy, navigationMode, ready, failed, focused, reduceMotion, motionKnown]);
  // Late native events from a replaced style cannot skip fallback steps or
  // mark the replacement ready. Each keyed style receives its own timeout.
  const mapError = useCallback(() => {
    if (!mounted.current || !foreground.current) return;
    storyBuddy?.pause();
    setMapState(previous => previous.style === style ? { style: navigationMode ? 'failed' : nextGlobeStyle(style), ready: false } : previous);
  }, [style, setMapState, navigationMode, storyBuddy]);
  useEffect(() => {
    if (ready || failed || !frame || !appActive) return;
    const timeout = setTimeout(mapError, 20000);
    return () => clearTimeout(timeout);
  }, [ready, failed, frame, mapError, appActive]);
  if (failed) return <MapFallback message={navigationMode ? "Road map unavailable. Check the connection and Mapbox style access, then retry." : "The map couldn’t load. You can still browse the journey’s stops."} retry={retry} compact={presentation === 'preview'} onExpand={onExpand} />;
  return <View style={[styles.card, presentation !== 'story' && { flex: 1, borderWidth: 0, borderRadius: navigationMode ? 0 : 18 }]}>
    <View {...controlsProtection} style={[styles.viewport, presentation !== 'story' && { height: undefined, flex: 1 }]} onLayout={event => {
      if (!mounted.current) return;
      const { width, height } = event.nativeEvent.layout;
      controlsProtection.onLayout();
      setViewport(previous => previous.width === width && previous.height === height ? previous : { width, height });
    }}>
      {frame && <Mapbox.MapView key={style} ref={mapRef} style={styles.map} projection={navigationMode ? 'mercator' : frame.projection} styleURL={navigationMode ? Mapbox.StyleURL.Street : style === 'satellite' ? Mapbox.StyleURL.SatelliteStreet : Mapbox.StyleURL.Outdoors}
        onPress={presentation === 'preview' ? () => { if (mounted.current) onExpand?.(); } : undefined}
        scrollEnabled={presentation !== 'preview'} zoomEnabled={presentation !== 'preview'} rotateEnabled={presentation !== 'preview'} pitchEnabled={false} surfaceView={false} requestDisallowInterceptTouchEvent
        compassEnabled={presentation !== 'preview'} compassPosition={navigationMode ? { bottom: (navigationPadding?.bottom ?? 220) + 36, right: 12 } : { top: 12 + Math.max(0, controlTopInset), right: 12, ...(onExpand ? { top: (compactControls ? 56 : 64) + Math.max(0, controlTopInset) } : {}) }} scaleBarEnabled={false} logoEnabled attributionEnabled
        logoPosition={navigationMode ? { bottom: (navigationPadding?.bottom ?? 220) + 8, left: 12 } : undefined}
        attributionPosition={navigationMode ? { bottom: (navigationPadding?.bottom ?? 220) + 8, right: 12 } : undefined}
        onCameraChanged={state => {
          if (liveBuddy) liveSafety.moving();
          pins.cameraChanged(state.properties);
          if (!mounted.current || (navigationMode && travelCamera && !canMove())) return;
          pose.current = state.properties;
          // Native Mapbox gestures interrupt its animator; do not fight the gesture with another command.
          if (state.gestures.isGestureActive) { storyBuddy?.cancelLoop(); loopTransition.current = false; if (memoryPreview) setMemoryIdle(false); transitioning.current = false; if (navigationMode) follow.explore(); }
        }}
        onTouchStart={memoryPreview ? () => { touching.current = true; setMemoryIdle(false); cancelTransition(); if (storyBuddy?.get().loopPhase) storyBuddy.cancelLoop(); } : undefined}
        onTouchEnd={memoryPreview ? () => { touching.current = false; } : undefined}
        onTouchCancel={memoryPreview ? () => { touching.current = false; } : undefined}
        onMapIdle={state => { pins.idle(state.properties); if (liveBuddy) liveSafety.idle(); if (mounted.current) { transitioning.current = false; loopTransition.current = false; if (memoryPreview && !touching.current) setMemoryIdle(true); } }}
        onDidFinishLoadingMap={() => {
          if (mounted.current) setMapState(previous => previous.style === style && !previous.ready ? { ...previous, ready: true } : previous);
        }} onMapLoadingError={mapError}>
        {navigationMode && <Mapbox.Images images={travelArrowImages} />}
        {liveBuddy && buddyImage.ready && <Mapbox.Images key={buddyImage.version} images={buddyMapImages} onImageMissing={key => { if (key === 'journey-map-buddy') buddyImage.onError(); }} />}
        {!navigationMode && <Mapbox.Atmosphere style={globeAtmosphere} />}
        <Mapbox.Camera ref={camera} defaultSettings={frame.camera} minZoomLevel={0} maxZoomLevel={16} />
        {/* Planned stop-to-stop line: dashed = approximate, not a road. Dash length is in line-width units;
            keep halo width x dash = line width x dash (6 x 1 = 3 x 2 = 6 px) so the dashes stay aligned. */}
        {frame.route.geometry.coordinates.length > 0 && <Mapbox.ShapeSource id="planned-line" shape={frame.route}>
          <Mapbox.LineLayer id="planned-line-halo" style={{ lineColor: '#FFFFFF', lineWidth: 6, lineOpacity: 0.75, lineDasharray: [1, 1], lineJoin: 'round', lineCap: 'butt' }} />
          <Mapbox.LineLayer id="planned-line-layer" style={{ lineColor: '#4A9D7C', lineWidth: 3, lineOpacity: 0.95, lineDasharray: [2, 2], lineJoin: 'round', lineCap: 'butt' }} />
        </Mapbox.ShapeSource>}
        {navigationRoute && appActive && <Mapbox.ShapeSource id="travel-road-route" shape={{ type: 'Feature', properties: {}, geometry: navigationRoute }}>
          <Mapbox.LineLayer id="travel-road-outline" style={{ lineColor: '#FFFFFF', lineWidth: 7, lineJoin: 'round', lineCap: 'round' }} />
          <Mapbox.LineLayer id="travel-road-line" style={{ lineColor: '#2677D9', lineWidth: 4, lineJoin: 'round', lineCap: 'round' }} />
        </Mapbox.ShapeSource>}
        <Mapbox.ShapeSource id="planned-stops" shape={points} hitbox={{ width: 44, height: 44 }}
          onPress={event => {
            if (!mounted.current) return;
            const id = event.features[0]?.properties?.id;
            if (typeof id === 'string' && data.markers.some(marker => marker.id === id)) { selectMemory(id); if (presentation === 'preview') onExpand?.(); }
          }}>
          <Mapbox.CircleLayer id="stop-circles" style={{
            circleRadius: navigationMode ? 10 : ['case', ['get', 'selected'], presentation === 'preview' || compactMemoryMarkers ? 12 : 18, presentation === 'preview' || compactMemoryMarkers ? 10 : 14],
            circleColor: ['case', ['get', 'destination'], '#2677D9', ['get', 'selected'], lightTheme.text, lightTheme.accent],
            circleStrokeWidth: ['case', ['get', 'selected'], compactMemoryMarkers ? 2 : 4, 2], circleStrokeColor: '#FFFFFF',
          }} />
          <Mapbox.SymbolLayer id="stop-numbers" style={{ textField: ['get', 'number'], textSize: 12, textColor: '#FFFFFF', textAllowOverlap: true, textIgnorePlacement: true }} />
        </Mapbox.ShapeSource>
        {currentPosition && Number.isFinite(currentPosition.latitude) && Math.abs(currentPosition.latitude) <= 90
          && Number.isFinite(currentPosition.longitude) && Math.abs(currentPosition.longitude) <= 180 && <Mapbox.ShapeSource id="travel-current-position" shape={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [currentPosition.longitude, currentPosition.latitude] } }}>
          <Mapbox.CircleLayer id="travel-position-halo" style={{ circleRadius: 9, circleColor: '#2677D9', circleOpacity: 0.18 }} />
          {typeof currentPosition.direction === 'number' ? <Mapbox.SymbolLayer id="travel-position-arrow" style={{
            iconImage: 'travel-direction-arrow', iconSize: 1,
            iconRotate: currentPosition.direction, iconRotationAlignment: 'map', iconPitchAlignment: 'map', iconAllowOverlap: true, iconIgnorePlacement: true,
          }} /> : <Mapbox.CircleLayer id="travel-position-dot" style={{ circleRadius: 5, circleColor: '#2677D9', circleStrokeWidth: 2, circleStrokeColor: '#FFFFFF' }} />}
        </Mapbox.ShapeSource>}
        {liveBuddy && navigationMode && currentPosition && validCurrentPosition && mapBuddy.visible && <Mapbox.ShapeSource id="travel-buddy-companion" shape={{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [currentPosition.longitude, currentPosition.latitude] } }}>
          <Mapbox.SymbolLayer id="travel-buddy-companion-icon" style={{ iconImage: 'journey-map-buddy', iconSize: 0.25, iconAnchor: 'bottom', iconRotationAlignment: 'viewport', iconPitchAlignment: 'viewport', iconTranslate: [...LIVE_BUDDY_OFFSET], iconTranslateAnchor: 'viewport', iconAllowOverlap: true, iconIgnorePlacement: true }} />
        </Mapbox.ShapeSource>}
        {ready && storyBuddy && memoryPreview && <StoryStopPhoto playback={storyBuddy} points={memoryPoints} pinSize={photoPinSize} />}
        {ready && storyBuddy && <StoryWalkingBuddy playback={storyBuddy} active={!failed && focused && appActive && nearby.length === 0} motionKnown={motionKnown} reducedMotion={reduceMotion} size={storyBuddySize} motion={storyBuddyMotion} />}
        {ready && memoryPreview && <JourneyOverlays photoPinSize={photoPinSize} points={memoryPoints} route={data.line.geometry.coordinates} onOpen={selectMemory}
          drawRoute={false} durationScale={3} selectedId={selectedId} playbackKey={JSON.stringify(data.line.geometry.coordinates)}
          playing={!storyBuddy && nearby.length === 0 && animateMemoryRoute && focused && appActive && !reduceMotion && memoryIdle && (!selectedId || playRouteWithSelection)} />}
      </Mapbox.MapView>}
      {/* Keep the decode probe in the ordinary RN tree. Android Mapbox.Image
          reparents children offscreen and cannot attach replacement children
          reliably; retries must not depend on that native snapshot lifecycle. */}
      {liveBuddy && <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.buddyImageProbe}>
        <Image key={`${style}:${buddyImage.version}`} source={buddyMapImageSource} accessible={false} fadeDuration={0} resizeMode="contain" style={styles.buddyImageContent} onLoad={buddyImage.onLoad} onError={buddyImage.onError} onLayout={buddyImage.onLayout} />
      </View>}
      {!ready && <View style={styles.loading} pointerEvents="none" accessibilityLabel="Loading journey map" accessibilityRole="progressbar"><ActivityIndicator color={colors.green} /><Text style={styles.note}>Loading map…</Text></View>}
      {presentation !== 'preview' && <Pressable {...fitProtection} accessibilityRole="button" accessibilityLabel="Fit journey and reset map orientation"
        accessibilityState={{ disabled: !ready || !frame }} disabled={!ready || !frame} onPress={() => { if (navigationMode) follow.explore(); fit(); }} style={[styles.fit, { top: 12 + Math.max(0, controlTopInset) }, !navigationMode && { width: 48, paddingHorizontal: 10, borderRadius: 22 }, navigationMode && { top: undefined, bottom: (navigationPadding?.bottom ?? 220) + 36 }, compactControls && { left: undefined, right: 54, top: Math.max(0, controlTopInset) + 4, paddingHorizontal: 0, backgroundColor: 'transparent', alignItems: 'center' }]}>
        {navigationMode ? <Text style={styles.fitLabel}>↗ Fit journey</Text> : compactControls ? <View style={styles.compactControlFace}><View style={styles.compactControlIcon}><JourneyActionIcon name="fit" color="#243E68" /></View></View> : <JourneyActionIcon name="fit" color="#243E68" />}
      </Pressable>}
      {navigationMode && travelCamera && <View pointerEvents="box-none" style={[styles.locationControls, { bottom: (navigationPadding?.bottom ?? 220) + 36 }]}>
        <Pressable {...locationProtection} accessibilityRole="button" accessibilityLabel="My Location, recenter map" accessibilityHint="Centers on accurate foreground GPS and resumes following. Does not start the trip."
          accessibilityState={{ selected: follow.following }} onPress={() => { const result = follow.recenter(); if (!result.moved) Alert.alert('My Location', result.message); }} style={[styles.recenter, follow.following && { borderColor: colors.green }]}>
          <Text style={styles.fitLabel}>◎ My Location</Text>
        </Pressable>
      </View>}
      {/* The map-owned Travel companion and Story walker hide the floating Buddy, so
          the map offers the same help entry point. Story shows it only while the walker
          actually owns the map, so floating Buddy and map help never both appear. */}
      {liveBuddy && mapBuddy.enabled && <Pressable {...buddyHelpProtection} accessibilityRole="button" accessibilityLabel="Buddy help" accessibilityHint={mapBuddy.canHelp ? 'Opens Buddy guidance' : 'Available when guidance and arrival prompts are clear'} disabled={!mapBuddy.canHelp} accessibilityState={{ disabled: !mapBuddy.canHelp }} onPress={() => { mapBuddy.openHelp(); }} style={[styles.buddyHelp, navigationMode ? { top: undefined, bottom: bottom + 92 } : { top: 12 + Math.max(0, controlTopInset), left: 64 }]}><Text style={styles.fitLabel}>Buddy help</Text></Pressable>}
      {liveBuddy && buddyImage.failed && <Pressable {...buddyRetryProtection} accessibilityRole="button" accessibilityLabel="Retry Buddy image" onPress={buddyImage.retry} style={[styles.buddyHelp, { top: navigationMode ? undefined : 108, bottom: navigationMode ? bottom + 144 : undefined }]}><Text style={styles.fitLabel}>Retry Buddy image</Text></Pressable>}
    </View>
    <NearbyLocations points={nearby} onClose={() => setNearby([])} onSelect={id => { setNearby([]); onSelect?.(id); }} />
    {frame && !frame.fitsViewport && presentation !== 'preview' && <Text style={styles.overviewNote} accessibilityLiveRegion="polite">{frame.latitudeClamped ? 'Some polar locations cannot be shown on this overview. All stops remain in the story.' : 'This overview cannot show every stop at once. Select a stop to explore.'}</Text>}
    {presentation === 'story' && <View style={styles.caption} accessibilityLiveRegion="polite">
      <Text style={styles.selected}>{selected ? selected.number + ' · ' + selected.name : 'Tap a stop to read its story'}</Text>
      <Text style={styles.note}>Pan or pinch to explore · Rotate with two fingers</Text>
    </View>}
  </View>;
});
const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', backgroundColor: colors.paper },
  viewport: { height: 310, position: 'relative' }, map: { flex: 1, backgroundColor: spaceColor },
  loading: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', gap: 10 },
  fit: { position: 'absolute', top: 12, left: 12, minHeight: 48, justifyContent: 'center', paddingHorizontal: 13, backgroundColor: lightTheme.surface, borderRadius: 14 },
  fitLabel: { fontSize: 12, color: lightTheme.accent, fontWeight: '600' },
  compactControlFace: { width: 34, height: 34, borderRadius: 17, backgroundColor: lightTheme.surface, alignItems: 'center', justifyContent: 'center' },
  compactControlIcon: { transform: [{ scale: 0.75 }] },
  locationControls: { position: 'absolute', right: 62, alignItems: 'flex-end', maxWidth: 170, gap: 6 },
  recenter: { minHeight: 48, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: lightTheme.surface, justifyContent: 'center', elevation: 3 },
  overviewNote: { color: colors.muted, fontSize: 11, lineHeight: 17, paddingHorizontal: 10, paddingVertical: 6 },
  caption: { padding: 16, gap: 6 }, selected: { color: colors.ink, fontSize: 14, lineHeight: 21, fontWeight: '600' },
  note: { color: colors.muted, fontSize: 12, lineHeight: 19 },
  buddyHelp: { position: 'absolute', top: 60, left: 12, minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 20, backgroundColor: lightTheme.surface },
  buddyImageProbe: { position: 'absolute', top: 0, left: 0, width: 128, height: 128, opacity: 0 },
  buddyImageContent: { width: 128, height: 128 },
});
