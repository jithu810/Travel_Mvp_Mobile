import { darkPilotStyles } from '@/theme/dark-pilot';
import { memo, useState } from 'react';
import Feather from '@expo/vector-icons/Feather';
import { Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import type { PublicJourney } from '@/types/journey';
import { journeyFacts } from '@/lib/discovery/model';
import { ARC_CARD_HEIGHT } from '@/lib/discovery/arc-carousel';
import { JourneyArt } from '@/components/art/journey-art';
import { artSeed } from '@/lib/art/journey-art';
import { CachedImage, photoIdentity } from './cached-image';

// Photo-forward compact card for the Home arc carousel. Locate is automatic (the carousel locates
// the centred card) and stays available to screen readers through the custom "locate" action.
// Like state comes from the carousel (one shared social load per journey), never from a per-cell hook.
// `index` lets the parent pass one stable onPress for every cell, so this memo holds.
export const HomeJourneyCard = memo(function HomeJourneyCard({ journey, index, width, selected, liked, likes: likeCount, onOpen, onLocate, onPress, onHeight }: {
  journey: PublicJourney; index: number; width: number; selected: boolean; liked: boolean; likes: number | null;
  onOpen: (id: string) => void; onLocate: (id: string) => void; onPress?: (index: number) => void; onHeight?: (height: number) => void;
}) {
  const s = lightStyles_s;
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [failedThumbnail, setFailedThumbnail] = useState<string | null>(null);
  const thumbnail = journey.coverThumbnail && journey.coverThumbnail !== failedThumbnail ? journey.coverThumbnail : null;
  const cover = thumbnail || journey.cover;
  const likes = typeof likeCount === 'number' && Number.isSafeInteger(likeCount) && likeCount >= 0 ? likeCount : null;
  const likesLabel = likes === null ? null : likes + (likes === 1 ? ' like' : ' likes');
  const onAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'locate') onLocate(journey.id);
    else if (event.nativeEvent.actionName === 'activate') onOpen(journey.id);
  };
  return <View style={[s.card, { width }, selected && s.selected]} onLayout={event => onHeight?.(event.nativeEvent.layout.height)}>
    <Pressable accessibilityRole="button" accessibilityLabel={'Open journey: ' + journey.title + ', ' + journey.destination + ', ' + journeyFacts(journey) + (likesLabel ? ', ' + likesLabel : '')}
      accessibilityHint="Opens Journey Story" accessibilityState={{ selected }}
      accessibilityActions={[{ name: 'activate', label: 'Open journey' }, { name: 'locate', label: 'Locate on globe' }]} onAccessibilityAction={onAction}
      onPress={() => (onPress ? onPress(index) : onOpen(journey.id))} style={s.story}>
      <View style={s.cover}>
        {cover && failedUri !== cover
          ? <CachedImage key={photoIdentity(cover)} source={{ uri: cover }} accessibilityLabel={journey.title + ' cover photo'} style={s.image} resizeMode="cover" onError={() => { if (thumbnail) setFailedThumbnail(thumbnail); else setFailedUri(cover); }} />
          : <JourneyArt seed={artSeed(journey.id, journey.stops)} stops={journey.stops} compact />}
      </View>
      <View pointerEvents="none" style={s.scrim} />
      <View pointerEvents="none" style={s.content}>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={s.destination}>{journey.destination}</Text>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={s.title}>{journey.title}</Text>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={s.creator}>By {journey.creatorName}</Text>
        <View style={s.factsRow}>
          <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityLabel={journeyFacts(journey)} style={s.facts}>
            {journey.durationDays ? <View style={s.fact}><Feather name="calendar" size={11} accessible={false} style={s.factIcon} /><Text maxFontSizeMultiplier={1.3} style={s.factCount}>{journey.durationDays}</Text></View> : null}
            <View style={s.fact}><Feather name="map-pin" size={11} accessible={false} style={s.factIcon} /><Text maxFontSizeMultiplier={1.3} style={s.factCount}>{journey.stops.length}</Text></View>
          </View>
          {likesLabel !== null && <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[s.likes, liked && s.liked]} accessibilityLabel={likesLabel + (liked ? ', liked by you' : '')}>{liked ? '♥' : '♡'} {likes}</Text>}
        </View>
      </View>
    </Pressable>
  </View>;
});
// Text sits over photography, so it stays white (the dark-pilot map leaves #FFFFFF text unchanged).
const lightStyles_s = darkPilotStyles(StyleSheet.create({
  card: { height: ARC_CARD_HEIGHT, borderRadius: 20, backgroundColor: '#152238', borderWidth: 2, borderColor: 'rgba(255,255,255,0.28)', overflow: 'hidden' },
  selected: { borderColor: '#91BEFF' },
  story: { flex: 1 },
  cover: { ...StyleSheet.absoluteFill, backgroundColor: '#1C2D46', overflow: 'hidden' },
  image: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '78%', experimental_backgroundImage: 'linear-gradient(180deg, rgba(5,15,30,0) 0%, rgba(5,15,30,0.86) 100%)' },
  content: { position: 'absolute', left: 0, right: 0, bottom: 0, minWidth: 0, gap: 2, paddingHorizontal: 12, paddingBottom: 8 },
  destination: { color: '#FFFFFF', opacity: 0.85, fontSize: 10, lineHeight: 13, fontWeight: '600' },
  title: { color: '#FFFFFF', fontSize: 15, lineHeight: 19, fontWeight: '700' },
  creator: { color: '#FFFFFF', opacity: 0.8, fontSize: 10, lineHeight: 14 },
  factsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  facts: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  factIcon: { color: '#FFFFFF' },
  factCount: { color: '#FFFFFF', fontSize: 10, lineHeight: 14 },
  likes: { color: '#FFFFFF', fontSize: 10, lineHeight: 14, flexShrink: 0 },
  liked: { color: '#FF8896' },
}));
