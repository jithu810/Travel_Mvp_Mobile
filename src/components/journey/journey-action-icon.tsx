import { usePilotColor, darkPilotStyles } from '@/theme/dark-pilot';
import { StyleSheet, View } from 'react-native';

type IconName = 'heart' | 'bookmark' | 'share' | 'remix' | 'edit' | 'route' | 'info' | 'expand' | 'fit';
// Decorative native geometry keeps icons independent of emoji/font rendering.
export function JourneyActionIcon({ name, selected = false, color: customColor }: { name: IconName; selected?: boolean; color?: string }) {
  const pilotColor = usePilotColor();
  const color = name === 'heart' ? '#EF3340' : customColor ?? pilotColor(selected ? '#6555CF' : '#243E68');
  const line = { backgroundColor: color };
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.frame}>
    {name === 'edit' && <><View style={[s.pencil, { borderColor: color }]} /><View style={[s.pencilTip, { borderTopColor: color }]} /></>}
    {(name === 'expand' || name === 'fit') && <><View style={[s.corner, { left: 2, top: 2, borderLeftWidth: 2, borderTopWidth: 2, borderColor: color }]} /><View style={[s.corner, { right: 2, bottom: 2, borderRightWidth: 2, borderBottomWidth: 2, borderColor: color }]} />{name === 'fit' && <View style={[s.fitCenter, { borderColor: color }]} />}</>}
    {name === 'heart' && <View style={s.heart}>{selected ? <><View style={[s.heartSquare, line]} /><View style={[s.heartLeft, line]} /><View style={[s.heartRight, line]} /></> : <><View style={[s.heartSquare, { borderColor: color, borderLeftWidth: 2, borderBottomWidth: 2 }]} /><View style={[s.heartOutlineTop, { borderColor: color }]} /><View style={[s.heartOutlineRight, { borderColor: color }]} /></>}</View>}
    {name === 'bookmark' && <>{selected && <><View style={[s.bookmarkFill, line]} /><View style={[s.bookmarkLeg, { left: 5 }, line]} /><View style={[s.bookmarkLeg, { right: 5 }, line]} /></>}<View style={[s.bookmark, { borderColor: color }]} /><View style={[s.notchOutline, { borderColor: color }]} /></>}
    {name === 'share' && <><View style={[s.shareBase, { borderColor: color }]} /><View style={[s.shareShaft, line]} /><View style={[s.shareHead, { borderColor: color }]} /></>}
    {name === 'remix' && <><View style={[s.remixTop, { borderColor: color }]} /><View style={[s.remixBottom, { borderColor: color }]} /><View style={[s.arrowTop, { borderColor: color }]} /><View style={[s.arrowBottom, { borderColor: color }]} /></>}
    {name === 'route' && <><View style={[s.routeLine, { borderColor: color }]} /><View style={[s.routeStart, { borderColor: color }]} /><View style={[s.routeEnd, { borderColor: color }]} /></>}
    {name === 'info' && <><View style={[s.infoCircle, { borderColor: color }]} /><View style={[s.infoDot, line]} /><View style={[s.infoStem, line]} /></>}
  </View>;
}
const s = darkPilotStyles(StyleSheet.create({
  pencil: { position: 'absolute', left: 10, top: 1, width: 7, height: 19, borderWidth: 2, borderRadius: 2, transform: [{ rotate: '40deg' }] },
  pencilTip: { position: 'absolute', left: 3, top: 17, width: 0, height: 0, borderLeftWidth: 3, borderRightWidth: 3, borderTopWidth: 5, borderLeftColor: 'transparent', borderRightColor: 'transparent', transform: [{ rotate: '40deg' }] },
  heartOutlineTop: { position: 'absolute', top: -7, left: 0, width: 14, height: 8, borderTopLeftRadius: 7, borderTopRightRadius: 7, borderWidth: 2, borderBottomWidth: 0 }, heartOutlineRight: { position: 'absolute', top: 0, left: 13, width: 8, height: 14, borderTopRightRadius: 7, borderBottomRightRadius: 7, borderWidth: 2, borderLeftWidth: 0 },
  corner: { position: 'absolute', width: 8, height: 8 }, fitCenter: { position: 'absolute', top: 8, left: 8, width: 8, height: 8, borderWidth: 2, borderRadius: 4 },
  notchOutline: { position: 'absolute', left: 8, bottom: -1, width: 8, height: 8, borderLeftWidth: 2, borderTopWidth: 2, transform: [{ rotate: '45deg' }] },
  frame: { width: 24, height: 24 }, heart: { position: 'absolute', left: 4, top: 6, width: 16, height: 16, transform: [{ rotate: '-45deg' }] }, heartSquare: { width: 14, height: 14, position: 'absolute' }, heartLeft: { width: 14, height: 14, borderRadius: 7, position: 'absolute', top: -7 }, heartRight: { width: 14, height: 14, borderRadius: 7, position: 'absolute', left: 7 },
  bookmark: { position: 'absolute', left: 5, top: 2, width: 14, height: 20, borderWidth: 2, borderBottomWidth: 0, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  // Filled bookmark: plain rectangles behind the same outline, all staying above the notch slope, so any
  // background shows through it. Border triangles and clipped rotated views render wrongly on Android.
  bookmarkFill: { position: 'absolute', left: 5, top: 2, width: 14, height: 16, borderTopLeftRadius: 2, borderTopRightRadius: 2 }, bookmarkLeg: { position: 'absolute', top: 17, width: 4.5, height: 3.5 },
  shareBase: { position: 'absolute', left: 3, bottom: 2, width: 17, height: 12, borderWidth: 2, borderTopWidth: 0, borderRadius: 3 }, shareShaft: { position: 'absolute', left: 11, top: 3, width: 2, height: 13 }, shareHead: { position: 'absolute', left: 7, top: 3, width: 10, height: 10, borderLeftWidth: 2, borderTopWidth: 2, transform: [{ rotate: '45deg' }] },
  remixTop: { position: 'absolute', left: 3, top: 4, width: 17, height: 7, borderLeftWidth: 2, borderTopWidth: 2, borderTopLeftRadius: 6 }, remixBottom: { position: 'absolute', right: 3, bottom: 4, width: 17, height: 7, borderRightWidth: 2, borderBottomWidth: 2, borderBottomRightRadius: 6 }, arrowTop: { position: 'absolute', right: 3, top: 1, width: 7, height: 7, borderTopWidth: 2, borderRightWidth: 2, transform: [{ rotate: '45deg' }] }, arrowBottom: { position: 'absolute', left: 3, bottom: 1, width: 7, height: 7, borderBottomWidth: 2, borderLeftWidth: 2, transform: [{ rotate: '45deg' }] },
  routeLine: { position: 'absolute', left: 6, top: 5, width: 13, height: 14, borderTopWidth: 2, borderRightWidth: 2, borderBottomWidth: 2, borderTopRightRadius: 6, borderBottomRightRadius: 6 }, routeStart: { position: 'absolute', left: 2, top: 2, width: 7, height: 7, borderWidth: 2, borderRadius: 4, backgroundColor: '#FFFFFF' }, routeEnd: { position: 'absolute', left: 2, bottom: 2, width: 7, height: 7, borderWidth: 2, borderRadius: 4, backgroundColor: '#FFFFFF' },
  infoCircle: { position: 'absolute', left: 2, top: 2, width: 20, height: 20, borderWidth: 2, borderRadius: 10 }, infoDot: { position: 'absolute', left: 11, top: 6, width: 2, height: 2, borderRadius: 1 }, infoStem: { position: 'absolute', left: 11, top: 10, width: 2, height: 8, borderRadius: 1 },
}));
