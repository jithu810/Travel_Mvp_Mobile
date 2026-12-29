import { cachedImageStub } from './helpers/cached-image-stub.mjs';
import { appMobileTheme, lightPilotTheme } from './helpers/dark-pilot-harness.mjs';
import { buddyGeometryStub, buddyMapPinsStub } from './helpers/buddy-geometry-stub.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { arcPanelModules, arcRn, syncStore } from './helpers/arc-panel-stubs.mjs';
// Execute the actual dependency-free shared theme in the component harness.
const mobileTheme = {};
new Function('exports', ts.transpileModule(readFileSync('src/theme/mobile-theme.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mobileTheme);


// The real pure carousel helpers (no React/RN imports), shared by the card and panel under test.
const arcCarousel = {};
new Function('exports', ts.transpileModule(readFileSync('src/lib/discovery/arc-carousel.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(arcCarousel);
// react-native stub for the Home panel: Animated.FlatList is the compact arc carousel, FlatList the 3-column grid.
const panelRn = arcRn();
const socialReads = [];
const panelSocial = arcPanelModules({ reads: socialReads });
function load(file, dependencies, state = null, hookOverrides = {}) {
  dependencies={'@/hooks/use-navigation-scroll': { NavigationCompactContext: { Provider: 'CompactProvider' }, NavigationControlContext: { Provider: 'ControlProvider' }, useNavigationAnimation: () => ({ compact: false, progress: { interpolate: ({outputRange}) => outputRange[0] } }) }, './explore-tile':{ExploreTile:'ExploreTile'},...dependencies};
  dependencies={'@expo/vector-icons/Feather':{__esModule:true,default:'Feather'},'@/hooks/use-inbox-unread':{useInboxUnread:()=>({signedIn:false,unread:0})},...dependencies};
  dependencies={'@/lib/discovery/journey-feed-session':{journeyFeedSessions:{create:()=>null}},'@/hooks/use-journey-social':{useJourneySocial:()=>({state:null})},'@/hooks/use-buddy-geometry':buddyGeometryStub,'@/hooks/use-trip-recovery':{useTripRecovery:()=>({checking:false,notice:null}),useUnfinishedTrip:()=>null},...dependencies};
  const exports = {};
  const jsx = (type, props, key) => ({ type, props, key });
  const react = { useRef:()=>({current:null}),useEffect:()=>{}, memo: fn => fn, useState: initial => typeof state === 'function' ? state(initial) : [state ?? initial, () => {}], useMemo: fn => fn(), useCallback: fn => fn, useSyncExternalStore: syncStore, ...hookOverrides };
  const rn = { StyleSheet: { create: value => value }, Platform: { OS: 'web' }, StatusBar: {}, useWindowDimensions: () => ({width:360,height:780}), Animated: {View:'View'}, Keyboard: { dismiss() {} } };
  for (const name of ['View', 'Text', 'Pressable', 'Image', 'TextInput']) rn[name] = name;
  const source = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', source)(name => {if (name === '@/lib/release-flags') return { messagesEnabled: () => true, buddyAiEnabled: () => false }; if (name === '@/theme/dark-pilot') return lightPilotTheme; if (name === '@/theme/mobile-theme') return appMobileTheme;  if(name==='@/components/first-outcome-hint')return {FirstOutcomeHint:'FirstOutcomeHint'};
    if(name==='@/lib/first-outcome')return load('src/lib/first-outcome.ts',{});
    if(name==='@/components/first-outcome-hint')return {FirstOutcomeHint:'FirstOutcomeHint'};
    if(name==='@/lib/first-outcome')return load('src/lib/first-outcome.ts',{});
    if(name==='@/lib/discovery/arc-carousel')return arcCarousel;
    if (name === '@/theme/dark-pilot') return lightPilotTheme; if (name === '@/theme/mobile-theme') return mobileTheme;
    if(name==='@/hooks/use-journey-buddy')return {useBuddyScreen(){}};
    if(name==='@/hooks/use-buddy-map-pins')return buddyMapPinsStub;
    if(name==='@/lib/buddy/map-controls')return load('src/lib/buddy/map-controls.ts',{'../discovery/globe-style':load('src/lib/discovery/globe-style.ts',{})});
    if(name==='@/lib/buddy/model')return load('src/lib/buddy/model.ts',{});
    if(name==='@/components/buddy/buddy-space')return {BuddyDock:()=>null,BuddySpace:()=>null};
    if(name==='@/lib/discovery/queries')return {invalidatePublicJourneys(){},...dependencies[name]};
    if(name==='@/components/discovery/compact-search-input')return load('src/components/discovery/compact-search-input.tsx',{},null,{useRef:()=>({current:null})});
    if(name==='@/lib/social/saved-queries')return {loadSavedJourneys:async()=>[]};
    if(name==='@/components/journey/journey-action-icon')return {JourneyActionIcon:'JourneyActionIcon'};
    if (name === '../../../assets/images/journey-photo-fallback.png') return 17;
    if (name === '@/components/art/journey-art') return { JourneyArt: 'JourneyArt', StopArt: 'StopArt' };
    if (name === '@/lib/art/journey-art') return { artSeed: (id, stops) => 'seed:' + id + ':' + (stops || []).length };
    if (name === './travel-photo-placeholder') return load('src/components/discovery/travel-photo-placeholder.tsx', {});
    if (name === './static-map-photo') return load('src/components/discovery/static-map-photo.tsx', {});
    if (name === '@/lib/media/static-map') return load('src/lib/media/static-map.ts', {});
    if (name === './cached-image') return cachedImageStub;
    if (name === './home-control-icon') return load('src/components/discovery/home-control-icon.tsx', {});
    if (name === '@expo/vector-icons') return { Ionicons: 'Ionicons', MaterialCommunityIcons: 'MaterialCommunityIcons' };
    if (name === 'expo-status-bar') return {StatusBar:'StatusBar'};
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (name === 'react-native') return { ...rn, ...dependencies[name] };
    if(name==='@/components/create/place-picker')return {PlacePicker:'PlacePicker'};
    if(name==='@/hooks/session-context' && !(name in dependencies))return {useSessionState:()=>({session:null,loading:false})};
    if(name==='@/hooks/use-load' && !(name in dependencies))return {useLoad:()=>({data:null,refresh:()=>{}})};
    if(name==='@/lib/profile/edit-queries')return {loadOwnProfile:()=>Promise.resolve(null),loadOwnProfileCached:()=>Promise.resolve(null)};
    if(name==='@/hooks/use-chat' && !(name in dependencies))return {useChatSummary:()=>null};
    if(name==='@/lib/discovery/model' && !(name in dependencies))return {safePhoto:()=>null,hideViewerJourneys:rows=>rows.map(r=>r.journey),discoveryJourneys:rows=>rows.map(r=>r.journey)};
    if(name==='@/hooks/use-discovery-viewer' && !(name in dependencies))return {useDiscoveryViewer:()=>({pending:false,id:null})};
    if(name==='expo-router')return {useNavigation:()=>({isFocused:()=>true}),Stack:{Screen:'StackScreen'},useFocusEffect:()=>{},useGlobalSearchParams:()=>({}),useLocalSearchParams:()=>({}),...dependencies[name]};
    if (name in dependencies) return name==='@/lib/discovery/map'?{worldCamera:{centerCoordinate:[35,18]},...dependencies[name]}:dependencies[name];
    if(name in panelSocial&&name!=='@/lib/discovery/arc-carousel'&&name!=='@/hooks/session-context')return panelSocial[name];if(name==='@/components/branded-loading')return {BrandedLoading:'BrandedLoading'};if(name==='@/components/buddy/buddy-intro')return {BuddyIntro:'BuddyIntro'};throw Error(name);
  }, exports);
  return exports;
}
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (typeof tree.type === 'function') return nodes(tree.type(tree.props));
  return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
}
const colors = { paper: '#fff' };
test('shared Search route highlights Search, Messages highlights Messages and journey pages highlight no tab', () => {
  for (const [path, view, active] of [['/search', undefined, 'search'], ['/search', 'search', 'search'], ['/search', 'stories', 'search'], ['/journey/a', undefined, null], ['/customized/a', undefined, null], ['/account', undefined, 'account'], ['/messages', undefined, 'messages']]) {
    const nav = load('src/components/floating-navigation.tsx', {
      'expo-router': { useNavigation:()=>({isFocused:()=>true}), usePathname: () => path, useGlobalSearchParams: () => ({ view }) },
      'react-native-safe-area-context': {},
    });
    assert.equal(nav.MainNavigationFrame({ children: 'screen' }).props.children.props.children.props.children[1].props.active, active);
  }
});
test('Search and Story share one public list while preserving independent query state', () => {
  let view = 'search', cursor = 0;
  let collection = { data: [{ id: 'a', destination: 'Coast' }, { id: 'b', destination: 'Hills' }].map(journey => ({ journey, creatorId: null })), loading: false };
  const state = [];
  const component = load('src/app/search.tsx', { '@/hooks/use-signed-covers': { useSignedCovers: journeys => journeys },
    'expo-router': { useNavigation:()=>({isFocused:()=>true}), useLocalSearchParams: () => ({ view }), useRouter:()=>({}), useFocusEffect(){} },
    'react-native': { TextInput: 'TextInput', FlatList: 'FlatList', KeyboardAvoidingView: 'KeyboardAvoidingView', RefreshControl: 'RefreshControl' },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '@/components/discovery/explore-tile': { ExploreTile: 'ExploreTile' },
    '@/components/discovery/journey-card': { JourneyCard: 'JourneyCard' },
    '@/components/discovery/ui': { colors, ui: {}, ScreenHeader: 'ScreenHeader', Message: 'Message', LoadingCards: 'LoadingCards' },
    '@/hooks/use-load': { useLoad: () => collection },
    '@/lib/discovery/model': { hideViewerJourneys:rows=>rows.map(r=>r.journey),discoveryJourneys:rows=>rows.map(r=>r.journey), searchJourneys: (rows, query) => rows.filter(row => row.destination.includes(query)) },
    '@/lib/discovery/queries': { loadDiscoveryEntries: () => {} },
  }, initial => { const slot = cursor++; if (!(slot in state)) state[slot] = initial; return [state[slot], value => { state[slot] = value; }]; });
  function render() { cursor = 0; return nodes(component.default()); }
  let all = render();
  all.find(n => n.type === 'TextInput').props.onChangeText('Coast');
  assert.equal(render().find(n => n.type === 'FlatList').props.data.length, 1);
  view = 'stories'; all = render();
  assert.equal(all.find(n => n.type === 'TextInput').props.value, '');
  assert.equal(all.filter(n => n.type === 'FlatList').length, 1);
  assert.equal(all.find(n => n.type === 'FlatList').props.data.length, 2);
  view = 'search';
  assert.equal(render().find(n => n.type === 'TextInput').props.value, 'Coast');
  collection={data:null,loading:true};assert.ok(render().some(n=>n.type==='BrandedLoading'));
  collection={data:[],loading:false,refreshing:true};assert.ok(!render().some(n=>n.type==='BrandedLoading'));
  collection={data:null,loading:false,error:'Offline'};assert.ok(!render().some(n=>n.type==='BrandedLoading'));
});
test('Account uses the loaded profile avatar and falls back after image failure', () => {
  const uri = 'https://example.invalid/signed-avatar';
  let failed = null;
  const nav = load('src/components/floating-navigation.tsx', {
    'expo-router': { useNavigation:()=>({isFocused:()=>true}), useRouter: () => ({ navigate: () => {} }) },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0 }) },
    '@/hooks/use-load': { useLoad: () => ({ data: { avatarPreview: uri }, refresh: () => {} }) },
  }, () => [failed, value => { failed = value; }]);
  let all = nodes(nav.FloatingNavigation({ active: 'account' }));
  const avatar = all.find(n => n.type === 'Image');
  assert.equal(avatar.props.source.uri, uri);
  avatar.props.onError();
  all = nodes(nav.FloatingNavigation({ active: 'account' }));
  assert.ok(!all.some(n => n.type === 'Image'));
  assert.ok(all.some(n => n.props?.accessibilityLabel === 'Open account'));
});
test('Home embeds place search; Account and navigation retain existing routes and geometry', () => {
  for (const bottomInset of [0, 24, 48]) {
  const pushed = []; const refreshOrder=[];
  let compact = false;
  const presentation = {useNavigationAnimation:()=>({compact,progress:{interpolate:({outputRange})=>outputRange[compact?1:0]}})};
  const navigation = load('src/components/floating-navigation.tsx', {
    'expo-router': { useNavigation:()=>({isFocused:()=>true}), useRouter: () => ({ navigate: route => pushed.push(route) }) },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: bottomInset, left: 0, right: 0 }) },
  });
  const home = load('src/app/discover.tsx', {
    '@/hooks/use-navigation-scroll':presentation,
    '@/components/floating-navigation': navigation,
    '../../assets/journey-creator-logo.png': 'supplied-logo',
    'expo-router': { useNavigation:()=>({isFocused:()=>true}), useRouter: () => ({ push: route => pushed.push(route) }), useFocusEffect: () => {} },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: bottomInset }) },
    '@/components/discovery/globe/discovery-globe': { DiscoveryGlobe: 'Globe' },
    '@/components/discovery/discovery-panel': { DiscoveryPanel: 'Panel' },
    '@/components/discovery/ui': { colors }, '@/hooks/use-load': { useLoad: () => ({ data: [], loading: false, refresh:()=>refreshOrder.push('refresh') }) },
    '@/lib/discovery/map': { discoveryPoints: () => ({ features: [] }) },
    '@/lib/discovery/travel': { discoveryRoute: () => null },
    '@/lib/discovery/presentation': { spaceColor: '#080F1E' },
    '@/lib/discovery/queries': { invalidatePublicJourneys:()=>refreshOrder.push('invalidate'), loadPublicJourney: () => {}, loadDiscoveryEntries: () => {} },
  });
  const tree = home.default();
  const all = nodes(tree);
  assert.ok(!all.some(n => ['Journey Creator logo', 'Journey Buddy logo'].includes(n.props?.accessibilityLabel)));
  const page = [tree.props.children].flat()[0], header = page.props.children[1];
  assert.equal(header.props.style[0].flexDirection, 'row');
  // Search and the notification bell (P44); signed out it leads to sign-in and shows no dot.
  const search = header.props.children[0];
  const bell = header.props.children[1];
  assert.equal(bell.props.testID, 'home-notifications');
  assert.equal(bell.props.accessibilityLabel, 'Notifications, sign in to see your inbox');
  assert.ok(!nodes(bell).some(n => n.props?.testID === 'home-notifications-dot'));
  assert.ok(bell.props.style.minWidth >= 48 && bell.props.style.minHeight >= 48);
  const before = pushed.length; bell.props.onPress(); assert.deepEqual(pushed.slice(before), ['/auth']);
  assert.equal(search.props.style.flex, 1);
  assert.equal(search.props.style.minWidth, 0);
  assert.ok(search.props.style.minHeight >= 48);
  const picker = search.props.children;
  assert.equal(picker.type, 'PlacePicker');
  assert.equal(picker.props.label, 'Search places');
  assert.equal(picker.props.homeSearch, true);
  assert.equal(picker.props.autoSuggest, true);
  assert.equal(picker.props.embeddedSuggestions, true);
  assert.equal(picker.props.destinationOnly, undefined, 'Addresses remain searchable');
  assert.equal(picker.props.onPress, undefined, 'Search never navigates');
  assert.equal(header.props.style[0].gap, 8);
  assert.equal(header.props.style[0].minHeight, 52);
  assert.equal(header.props.style[0].position,'absolute');assert.equal(header.props.style[0].backgroundColor,undefined);assert.equal(header.props.style[1].top,4);
  const shade=all.find(n=>n.props?.testID==='home-status-shade');assert.equal(shade.props.pointerEvents,'none');
  assert.equal(all.find(n=>n.type==='Globe').props.headerInset,68);
  assert.equal(all.find(n=>n.type==='Panel').props.topClearance,68);
  for (const width of [320, 360, 412]) {
    const reserved = 2 * header.props.style[0].paddingHorizontal;
    assert.ok(width - reserved >= 150, 'Remaining Search width on common narrow phones');
  }
  assert.deepEqual(tree.props.edges, ['left', 'right']);
  assert.ok(!all.some(n => n.type === 'Text' && ['JC', 'Journey Creator', 'Journey Buddy'].includes(n.props.children)));
  for (const [label, route] of [['Open account', '/account'], ['Search journeys and creators', '/search?view=search'], ['Open messages', '/messages'], ['Create Journey from Home', '/create'], ['Create Journey', '/create']]) {
    all.find(n => n.props?.accessibilityLabel === label).props.onPress();
    assert.equal(pushed.at(-1), route);
  }
  assert.equal(all.filter(n => /notification/i.test(n.props?.accessibilityLabel ?? '')).length, 1, 'Exactly one notification control: the header bell');
  assert.ok(!all.some(n => n.props?.accessibilityLabel === 'Choose a starting point'), 'The ? guidance entry moved to Account settings');
  assert.ok(all.some(n => n.type === 'Globe'));
  assert.ok(all.some(n => n.type === 'Panel'));all.find(n=>n.type==='Panel').props.onRefresh();assert.deepEqual(refreshOrder,['invalidate','refresh']);
  compact=true; const compactHome=nodes(home.default());
  const compactCreate=compactHome.find(n=>n.props?.testID==='home-create-compact');
  assert.equal(compactCreate.props.accessibilityLabel,'Create Journey from Home');
  const shell=Object.assign({},...compactCreate.props.style.filter(Boolean));
  assert.equal(shell.backgroundColor,'transparent');assert.equal(shell.borderWidth,0);assert.equal(shell.paddingHorizontal,0);assert.equal(shell.gap,0);
  const gradient=compactCreate.props.children[1];
  const round=Object.assign({},...gradient.props.style.filter(Boolean));
  assert.deepEqual([round.width,round.height,round.borderRadius],[52,52,26],'Compact Create is a round button');
  assert.equal(shell.alignSelf,'flex-end');assert.equal(shell.width,52,'Only the round button takes taps, never the whole row');
  assert.equal(nodes(gradient).some(n=>n.type==='Text'),false);
  assert.equal(compactCreate.props.children[0].props.style.at(-1).display,'none');
  assert.ok(compactHome.some(n=>n.props?.accessibilityElementsHidden===true));
  assert.equal(compactHome.find(n=>n.type==='Panel').props.bottomClearance, all.find(n=>n.type==='Panel').props.bottomClearance);
  compact=false; assert.ok(nodes(home.default()).some(n=>n.props?.testID==='home-create-expanded'));
  const explore = all.find(n => n.props?.accessibilityLabel === 'Explore');
  const count = pushed.length; explore.props.onPress(); assert.equal(pushed.length, count);
  assert.equal(explore.props.accessibilityState.selected, true);
  assert.equal(explore.props.style({ pressed: false })[1].backgroundColor, '#263F65');
  const nav = all.find(n => [n.props?.children].flat(Infinity).includes(explore));
  assert.equal(nav.props.children.length, 5);
  assert.equal(nav.props.style[0].position, 'absolute');
  const slot = all.find(n => n.props?.pointerEvents === 'box-none' && n.props.style?.[0]?.height === 58);
  assert.equal(slot.props.style[1].bottom, bottomInset + 8);
  assert.ok(nav.props.style[0].zIndex > 0 && nav.props.style[0].elevation > 0);
  assert.ok(nav.props.style[0].backgroundColor.startsWith('rgba('));
  assert.equal(nav.props.onStartShouldSetResponder(), true);
  assert.equal(nav.props.onResponderTerminationRequest(), false);
  const panel = all.find(n => n.type === 'Panel');
  assert.equal(panel.props.bottomClearance, bottomInset + 142);
  assert.ok(!nodes(panel).includes(nav));
  for (const child of nav.props.children.slice(1)) {
    assert.equal(child.props.style({ pressed: false })[0].flex, 1);
    assert.equal(child.props.style({ pressed: false })[0].minHeight, 44);
  }
  }
});
function bellHome({ inbox, params = {}, state = null }) {
  const pushed = [], setParams = [];
  const home = load('src/app/discover.tsx', {
    '@/hooks/use-inbox-unread': { useInboxUnread: () => inbox },
    '@/components/floating-navigation': { FloatingNavigation: 'Navigation' },
    'expo-router': { useNavigation:()=>({isFocused:()=>true}), useRouter: () => ({ push: route => pushed.push(route), setParams: value => setParams.push(value) }), useFocusEffect: () => {}, useLocalSearchParams: () => params },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: 0 }) },
    '@/components/discovery/globe/discovery-globe': { DiscoveryGlobe: 'Globe' },
    '@/components/discovery/discovery-panel': { DiscoveryPanel: 'Panel' },
    '@/components/discovery/ui': { colors }, '@/hooks/use-load': { useLoad: () => ({ data: [], loading: false, refresh() {} }) },
    '@/lib/discovery/map': { discoveryPoints: () => ({ features: [] }) },
    '@/lib/discovery/travel': { discoveryRoute: () => null },
    '@/lib/discovery/presentation': { spaceColor: '#080F1E' },
    '@/lib/discovery/queries': { invalidatePublicJourneys() {}, loadPublicJourney: () => {}, loadDiscoveryEntries: () => {} },
  }, state);
  return { home, pushed, setParams };
}
test('P44: signed-in bell shows the unread dot and opens the Account Inbox', () => {
  for (const unread of [0, 3]) {
    const { home, pushed } = bellHome({ inbox: { signedIn: true, unread } });
    const all = nodes(home.default());
    const bell = all.find(n => n.props?.testID === 'home-notifications');
    assert.equal(bell.props.accessibilityLabel, 'Notifications, ' + unread + ' unread');
    assert.equal(nodes(bell).some(n => n.props?.testID === 'home-notifications-dot'), unread > 0);
    assert.ok(nodes(bell).some(n => n.type === 'Feather' && n.props.name === 'bell'));
    bell.props.onPress();
    assert.deepEqual(pushed, [{ pathname: '/account', params: { collection: 'inbox' } }]);
  }
});
test('P44: Account Guide me (guide=1) opens the starting-point chooser once and consumes the param', () => {
  const opened = [];
  // useState stub: record every setter call so the render-phase request is visible.
  const state = initial => [initial, value => opened.push(value)];
  const { home, setParams } = bellHome({ inbox: { signedIn: false, unread: 0 }, params: { guide: '1' }, state });
  home.default();
  assert.ok(opened.includes(true), 'choosingOutcome set to true for the guide request');
  const quiet = bellHome({ inbox: { signedIn: false, unread: 0 }, params: {}, state: initial => [initial, value => assert.fail('no state change without a request: ' + value)] });
  quiet.home.default();
  assert.deepEqual(quiet.setParams, []);
  assert.deepEqual(setParams, [], 'useEffect is a no-op in this harness; consumption is exercised on device');
});
const journey ={ id: 'journey-a', cover: 'https://example.invalid/portrait.jpg', title: 'Coastal weekend', destination: 'Coast', creatorName: 'Traveler', stops: [{ id: 'stop' }] };
function card(cover = journey.cover, failed = null) {
  const calls = [];
  const component = load('src/components/discovery/home-journey-card.tsx', {
    '@/lib/discovery/model': { journeyFacts: j => j.stops.length + ' stops' }, './ui': { colors },
  }, failed);
  return { calls, all: nodes(component.HomeJourneyCard({ journey: { ...journey, cover }, index: 0, liked: false, likes: null, width: 300, selected: false, onOpen: id => calls.push(['open', id]), onLocate: id => calls.push(['locate', id]) })) };
}
const action = (node, actionName) => node.props.onAccessibilityAction({ nativeEvent: { actionName } });
test('Home card keeps its photo mounted across a renewed link and swaps it when the photo changes', () => {
  const signed = (name, token) => 'https://project.example.test/storage/v1/object/sign/journey-media/' + name + '?token=' + token;
  const photo = cover => card(cover).all.find(n => n.type === 'Image');
  const before = photo(signed('a.jpg', 'one')), after = photo(signed('a.jpg', 'two')), other = photo(signed('b.jpg', 'one'));
  assert.equal(after.key, before.key);
  assert.equal(after.props.source.uri, signed('a.jpg', 'two'));
  assert.notEqual(other.key, before.key);
});
test('Home fills the photo-forward card with the cover, a fixed arc card height and no side panels', () => {
  const { all } = card();
  const images = all.filter(n => n.type === 'Image');
  assert.equal(images.length, 1);
  const photo = images[0];
  assert.equal(photo.props.resizeMode, 'cover');
  assert.equal(photo.props.accessibilityLabel, journey.title + ' cover photo');
  assert.equal(photo.props.blurRadius, undefined);
  assert.equal(photo.props.source.uri, journey.cover);
  const frame = all.find(n => n.props?.children === photo);
  const frameStyle = Object.assign({}, ...[frame.props.style].flat().filter(Boolean));
  assert.equal(frameStyle.overflow, 'hidden');
  assert.equal(frameStyle.width, undefined, 'Cover fills the card (absolute fill), it no longer has a 96dp thumbnail frame');
  assert.equal(frameStyle.height, undefined);
  const root = Object.assign({}, ...all[0].props.style.filter(Boolean));
  assert.equal(root.width, 300);
  assert.equal(root.height, arcCarousel.ARC_CARD_HEIGHT, 'Compact card has one fixed height so the sheet budget is stable');
  assert.equal(root.overflow, 'hidden');
  const overlays = all.filter(n => n.type === 'View' && n.props.pointerEvents === 'none');
  assert.equal(overlays.length, 2, 'Scrim and text overlay never intercept the card press');
});
test('Home retains title, author and count; Locate and Open are card accessibility actions, not buttons', () => {
  const { all, calls } = card();
  const texts = all.filter(n => n.type === 'Text').map(n => [n.props.children].flat().join(''));
  for (const text of [journey.title, 'By Traveler', '1']) assert.ok(texts.includes(text));
  assert.ok(all.some(n => n.type === 'Feather' && n.props.name === 'map-pin'));
  const labels = all.map(n => String(n.props?.accessibilityLabel ?? ''));
  assert.ok(!labels.some(label => label.startsWith('Locate journey') || label.startsWith('Explore journey')), 'Locate and Explore journey buttons are removed');
  assert.equal(all.filter(n => n.type === 'Pressable').length, 1, 'One press target: the whole card');
  const open = all.find(n => n.props?.accessibilityLabel === 'Open journey: Coastal weekend, Coast, 1 stops');
  assert.equal(open.props.accessibilityRole, 'button');
  assert.equal(open.props.accessibilityHint, 'Opens Journey Story');
  assert.deepEqual(open.props.accessibilityActions, [{ name: 'activate', label: 'Open journey' }, { name: 'locate', label: 'Locate on globe' }]);
  open.props.onPress(); action(open, 'locate'); action(open, 'activate'); action(open, 'magicTap');
  assert.deepEqual(calls, [['open', journey.id], ['locate', journey.id], ['open', journey.id]], 'Unknown actions do nothing');
});
test('Home card press can be overridden by the carousel (side tap centres) without touching the open action', () => {
  const calls = [];
  const component = load('src/components/discovery/home-journey-card.tsx', { '@/lib/discovery/model': { journeyFacts: () => '1 stops' } });
  const all = nodes(component.HomeJourneyCard({ journey, index: 7, liked: false, likes: null, width: 300, selected: true, onOpen: id => calls.push(['open', id]), onLocate: id => calls.push(['locate', id]), onPress: index => calls.push(['press', index]) }));
  const open = all.find(n => n.type === 'Pressable');
  open.props.onPress();
  assert.deepEqual(calls, [['press', 7]], 'onPress(index) replaces the default open');
  action(open, 'activate');
  assert.deepEqual(calls, [['press', 7], ['open', journey.id]], 'Screen-reader Open journey still opens directly');
  assert.deepEqual(open.props.accessibilityState, { selected: true });
});
test('Home cards show a display-only like count, including 0', () => {
  {
    for (const [likes, label] of [[0, '0 likes'], [1, '1 like'], [12, '12 likes']]) {
      const component = load('src/components/discovery/home-journey-card.tsx', {
        '@/lib/discovery/model': { journeyFacts: j => j.stops.length + ' stops' }, './ui': { colors },
      });
      const calls = [];
      const all = nodes(component.HomeJourneyCard({ journey, index: 0, liked: false, likes, width: 300, selected: false, onOpen: id => calls.push(['open', id]), onLocate: id => calls.push(['locate', id]) }));
      const count = all.filter(n => n.type === 'Text' && n.props.accessibilityLabel === label);
      assert.equal(count.length, 1, label);
      assert.equal([count[0].props.children].flat().join(''), '♡ ' + likes);
      assert.equal(count[0].props.onPress, undefined, 'Like count is display-only');
      assert.equal(count[0].props.numberOfLines, 1);
      const row = all.find(n => [n.props?.children].flat().includes(count[0]));
      assert.equal(row.props.style.flexDirection, 'row', 'Count shares the facts line so card height is unchanged');
      const facts = [row.props.children].flat().find(n => n?.props?.accessibilityLabel === '1 stops');
      assert.ok(facts);
      assert.equal(facts.props.style.flexDirection, 'row', 'Icon counters stay on the facts line');
      assert.equal(facts.props.style.flexShrink, 1, 'Facts shrink before the count');
      assert.equal(Object.assign({}, ...count[0].props.style.filter(Boolean)).flexShrink, 0, 'Count is never pushed off the card');
      const open = all.find(n => n.props?.accessibilityLabel === 'Open journey: Coastal weekend, Coast, 1 stops, ' + label);
      assert.equal(open.props.accessibilityHint, 'Opens Journey Story');
      open.props.onPress();
      action(open, 'locate'); action(open, 'activate');
      assert.deepEqual(calls, [['open', journey.id], ['locate', journey.id], ['open', journey.id]]);
      assert.ok(!all.some(n => /like/i.test(String(n.props?.accessibilityLabel ?? '')) && n.type === 'Pressable' && !String(n.props.accessibilityLabel).startsWith('Open journey')), 'No like toggle on Home');
    }
    for (const likes of [null, undefined, NaN, -1, 1.5]) {
      const component = load('src/components/discovery/home-journey-card.tsx', {
        '@/lib/discovery/model': { journeyFacts: j => j.stops.length + ' stops' }, './ui': { colors },
      });
      const all = nodes(component.HomeJourneyCard({ journey, index: 0, liked: false, likes, width: 300, selected: false, onOpen() {}, onLocate() {} }));
      assert.ok(!all.some(n => n.type === 'Text' && [n.props.children].flat().join('').includes('♡')), 'Unknown count shows nothing');
      assert.ok(all.some(n => n.props?.accessibilityLabel === 'Open journey: Coastal weekend, Coast, 1 stops'));
    }
  }
});
test('missing/failed photos retain fallback and a changed URI recovers', () => {
  for (const [uri, failed] of [[null, null], [journey.cover, journey.cover]]) {
    assert.ok(card(uri, failed).all.some(n => n.type === 'JourneyArt'));
  }
  assert.equal(card('https://example.invalid/new.jpg', journey.cover).all.filter(n => n.type === 'Image').length, 1);
});

test('Home heart fills red only for the verified current viewer; the card takes liked/likes props and never loads or writes', () => {
  for (const [liked, likes] of [[false, 12], [true, 13]]) {
    const component = load('src/components/discovery/home-journey-card.tsx', {
      '@/lib/discovery/model': { journeyFacts: () => '1 stops' }, './ui': { colors },
      '@/hooks/use-journey-social': { useJourneySocial: () => assert.fail('The card must not own a per-cell social hook') },
    });
    const all = nodes(component.HomeJourneyCard({ journey: { ...journey, likes: 99 }, index: 0, liked, likes, width: 300, selected: false, onOpen() {}, onLocate() {} }));
    const label = liked ? '13 likes, liked by you' : '12 likes';
    const heart = all.find(n => n.props?.accessibilityLabel === label);
    assert.ok(heart, 'Props win over journey.likes');
    assert.equal([heart.props.children].flat().join(''), liked ? '♥ 13' : '♡ 12');
    const style = Object.assign({}, ...heart.props.style.filter(Boolean));
    assert.equal(style.color, liked ? '#FF8896' : '#FFFFFF', 'Liked heart is a lighter red that stays readable over photography');
    assert.equal(heart.props.onPress, undefined);
    assert.equal(heart.props.maxFontSizeMultiplier, 1.3);
  }
  const component = load('src/components/discovery/home-journey-card.tsx', { '@/lib/discovery/model': { journeyFacts: () => '1 stops' } });
  const texts = nodes(component.HomeJourneyCard({ journey, index: 0, liked: false, likes: 3, width: 300, selected: false, onOpen() {}, onLocate() {} })).filter(n => n.type === 'Text');
  assert.ok(texts.length >= 5 && texts.every(n => n.props.maxFontSizeMultiplier === 1.3), 'Every card text caps font scaling so the fixed-height card cannot overflow');
});

test('Home image failure falls back, a new URI recovers and card measurement remains live', () => {
  let failedUri = null;
  const component = load('src/components/discovery/home-journey-card.tsx', {
    '@/lib/discovery/model': { journeyFacts: j => j.stops.length + ' stops' }, './ui': { colors },
  }, () => [failedUri, value => { failedUri = value; }]);
  let measured;
  const props = { journey, width: 300, selected: true, onOpen() {}, onLocate() {}, onHeight: value => { measured = value; } };
  let tree = component.HomeJourneyCard(props);
  tree.props.onLayout({ nativeEvent: { layout: { height: 132 } } });
  assert.equal(measured, 132);
  const openLabel = 'Open journey: Coastal weekend, Coast, 1 stops';
  assert.equal(nodes(tree).find(n => n.props?.accessibilityLabel === openLabel).props.accessibilityState.selected, true);
  assert.equal(nodes(component.HomeJourneyCard({ ...props, selected: false })).find(n => n.props?.accessibilityLabel === openLabel).props.accessibilityState.selected, false);
  nodes(tree).find(n => n.type === 'Image').props.onError();
  assert.equal(failedUri, journey.cover);
  assert.ok(nodes(component.HomeJourneyCard(props)).some(n => n.type === 'JourneyArt'));
  tree = component.HomeJourneyCard({ ...props, journey: { ...journey, cover: 'https://example.invalid/landscape.jpg' } });
  assert.equal(nodes(tree).find(n => n.type === 'Image').props.source.uri, 'https://example.invalid/landscape.jpg');
  const {HomeControlIcon}=load('src/components/discovery/home-control-icon.tsx',{});
  const world=HomeControlIcon({name:'world'});
  assert.equal(world.props.style[0].width,24);assert.equal(world.props.style[1],false,'World keeps its original icon size');
});

test('Home missing and failed covers use deterministic journey art in the same frame, never the stock photo', () => {
  for (const [uri, failed] of [[null, null], [journey.cover, journey.cover]]) {
    const { all } = card(uri, failed);
    const art = all.find(n => n.type === 'JourneyArt');
    assert.equal(art.props.accessibilityLabel, undefined, 'Decorative: the card Pressable already names the journey');
    assert.ok(all.some(n => n.type === 'Pressable' && n.props.accessibilityLabel === 'Open journey: Coastal weekend, Coast, 1 stops'));
    assert.equal(art.props.seed, 'seed:journey-a:1', 'Seeded from the journey');
    assert.equal(art.props.stops, journey.stops);
    assert.equal(art.props.compact, true);
    assert.equal(art.props.showDestination, undefined, 'The card already prints the destination');
    assert.equal(all.filter(n => n.type === 'Image').length, 0, 'No stock placeholder or map image is requested');
    const frame = all.find(n => [n.props?.children].flat().includes(art));
    const frameStyle = Object.assign({}, ...[frame.props.style].flat().filter(Boolean));
    assert.equal(frameStyle.overflow, 'hidden', 'Art fills the same absolute cover frame as the photo');
    assert.equal(frameStyle.width, undefined);
  }
});
test('Journey generic fallback has a distinct caption and honest accessibility label',()=>{
 const {TravelPhotoPlaceholder}=load('src/components/discovery/travel-photo-placeholder.tsx',{});
 const tree=TravelPhotoPlaceholder({variant:'stop'});
 assert.match(tree.props.accessibilityLabel,/Default travel photo/);
 assert.equal(nodes(tree).find(n=>n.type==='Text').props.children,'See this stop');
});

test('sheet overlay clearance keeps peek/compact controls above pill and expanded final actions scrollable', () => {
  for (const expanded of [false, true]) for (const availableHeight of [190, 436, 720]) for (const bottomClearance of [94, 118, 150]) for (const topClearance of [0, 96, 500]) {
    let sheetArea, published, bounds;
    const offset = { current: 0 };
    const component = load('src/components/discovery/discovery-panel.tsx', {
      'react-native': panelRn,
      '@/hooks/use-discovery-sheet': { useDiscoverySheet: (area, onHeight, onInteraction, sizes) => {
        sheetArea = area; bounds = sizes; onHeight(44);
        return { height: 44, expanded, offset, responders: { handle: {}, content: {} } };
      } },
      './home-journey-card': { HomeJourneyCard: 'Card' }, './ui': { colors },
    });
    const tree = component.DiscoveryPanel({ journeys: [journey], availableHeight, availableWidth: 360, bottomClearance, topClearance, onHeight: h => { published = h; } });
    const clearance = Math.min(bottomClearance, availableHeight - 44);
    assert.equal(sheetArea, availableHeight - clearance - Math.min(topClearance, Math.max(0, availableHeight - clearance - 44)));
    assert.equal(bounds.collapsed, Math.min(sheetArea, 266), 'Collapsed sheet budgets its chrome and full compact card');
    assert.ok(bounds.expanded >= bounds.collapsed && bounds.expanded <= sheetArea);
    assert.equal(published, 44 + clearance);
    assert.equal(tree.props.style[1].height, 44 + clearance);
    assert.ok(published <= availableHeight);
    const all = nodes(tree);
    const lists = all.filter(n => n.type === 'FlatList' || n.type === 'AnimatedFlatList');
    assert.equal(lists.length, 2);
    const compact = lists.find(n => n.type === 'AnimatedFlatList'), vertical = lists.find(n => n.type === 'FlatList');
    assert.equal(compact.props.horizontal, true);
    const active = expanded ? vertical : compact;
    const hidden = expanded ? compact : vertical;
    // One journey is never repeated by the loop, so the compact list holds exactly one cell.
    assert.equal(active.props.data.length, 1);
    assert.equal(hidden.props.data.length, 0, 'Hidden Home list cannot request image sources');
    assert.equal(hidden.props.ListEmptyComponent, null);
    assert.equal(hidden.props.ListFooterComponent ?? null, null);
    assert.equal(active.props.initialNumToRender, expanded ? 3 : 5);
    assert.equal(active.props.maxToRenderPerBatch, 2);
    assert.equal(active.props.windowSize, expanded ? 3 : 7);
    assert.ok(vertical.props.contentContainerStyle.at(-1).paddingBottom > clearance);
    vertical.props.onScroll({ nativeEvent: { contentOffset: { y: 60 } } });
    assert.equal(offset.current, 60);
    const parent = all.find(n => n.props?.style?.[1]?.marginBottom !== undefined);
    if (!expanded) assert.equal(parent.props.style[1].marginBottom, clearance);
    else assert.equal(parent, undefined, 'Expanded list takes the clearance as its own bottom padding');
  }
});
test('shared navigation selects each destination and frame includes only standard browsing routes', () => {
  for (const active of ['explore', 'search', 'create', 'messages', 'account', null]) {
    const routes = [];
    const nav = load('src/components/floating-navigation.tsx', {
      'expo-router': { useNavigation:()=>({isFocused:()=>true}), useRouter: () => ({ navigate: route => routes.push(route) }) },
      'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 24, left: 0, right: 0 }) },
    });
    const tree = nav.FloatingNavigation({ active });
    const buttons = nodes(tree).filter(n => n.type === 'Pressable');
    assert.equal(buttons.length, 5);
    for (const [i, key] of ['explore', 'search', 'create', 'messages', 'account'].entries()) {
      assert.equal(buttons[i].props.accessibilityState.selected, active === key);
      const count = routes.length;
      buttons[i].props.onPress();
      if (active === key) assert.equal(routes.length, count);
      else assert.equal(routes.at(-1), ['/discover', '/search?view=search', '/create', '/messages', '/account'][i]);
    }
    const ring = nodes(buttons[0]).map(n => Object.assign({}, ...[n.props?.style].flat(Infinity).filter(v => v && typeof v === 'object'))).find(v => v.borderRadius === 11);
    assert.equal(ring.borderColor, active === 'explore' ? '#91BEFF' : '#F1F5FC', 'Explore is blue only while selected');
    assert.equal(tree.props.style[1].bottom, 32);
    assert.equal(tree.props.children.props.style[0].backgroundColor, 'rgba(21, 34, 56, 0.98)');
  }
  for (const path of ['/search', '/create', '/account', '/journey/a', '/customized/a', '/profile/traveler', '/', '/discover', '/auth', '/draft/a', '/travel/a', '/customize/a']) {
    const nav = load('src/components/floating-navigation.tsx', { 'expo-router': { useNavigation:()=>({isFocused:()=>true}), usePathname: () => path }, 'react-native-safe-area-context': {} });
    const tree = nav.MainNavigationFrame({ children: 'screen' }).props.children.props.children;
    const expected = ['/search', '/create', '/account', '/journey/a', '/customized/a', '/profile/traveler'].includes(path);
    assert.equal(Boolean(tree.props.children[1]), expected, path);
    assert.equal(Boolean(tree.props.children[0].props.style[1]), expected);
    if (expected) assert.equal(tree.props.children[0].props.style[1].paddingBottom, 72);
  }
});
test('Home retains navigation and its live globe through loading, refreshing and errors',()=>{
  let collection={data:[],loading:false};
  const home=load('src/app/discover.tsx',{
    '@/components/floating-navigation':{FloatingNavigation:'Navigation'},
    '../../assets/journey-creator-logo.png':'logo',
    'expo-router':{useNavigation:()=>({isFocused:()=>true}), useRouter:()=>({}),useFocusEffect:()=>{}},
    'react-native-safe-area-context':{SafeAreaView:'SafeAreaView',useSafeAreaInsets:()=>({bottom:24})},
    '@/components/discovery/globe/discovery-globe':{DiscoveryGlobe:'Globe'},
    '@/components/discovery/discovery-panel':{DiscoveryPanel:'Panel'},
    '@/hooks/use-load':{useLoad:()=>({refresh(){},...collection})},
    '@/lib/discovery/map':{discoveryPoints:()=>({features:[]})},'@/lib/discovery/travel':{discoveryRoute:()=>null},
    '@/lib/discovery/presentation':{spaceColor:'#080F1E'},'@/lib/discovery/queries':{loadPublicJourney:()=>{},loadDiscoveryEntries:()=>{}},
  });
  const tree = home.default(), all = nodes(tree), page = [tree.props.children].flat()[0], children = page.props.children;
  assert.equal([tree.props.children].flat().filter(Boolean).map(n => n.type).join(), "View,BuddyIntro", "Only the modal first-use intro sits beside the page");
  assert.equal(children.filter(Boolean).length, 6, 'Buddy floating overlay adds no Home layout node');
  assert.equal(children[2].type, 'View');
  assert.equal(children[5].type, 'Navigation');
  assert.equal(all.find(n => n.type === 'Navigation').props.active, 'explore');
  assert.ok(all.some(n => n.type === 'Globe'));
  collection={data:null,loading:true};let loadingTree=home.default();
  assert.ok(nodes(loadingTree).some(n=>n.type==='BrandedLoading'));
  assert.ok(nodes(loadingTree).some(n=>n.type==='Globe'),'Live map stays mounted under the overlay');
  collection={data:[],loading:false,refreshing:true};assert.ok(!nodes(home.default()).some(n=>n.type==='BrandedLoading'));
  collection={data:null,loading:false,error:'Offline'};assert.ok(!nodes(home.default()).some(n=>n.type==='BrandedLoading'));
});

test('Home retains light native-screen status icons during dark loading and globe display',()=>{
 let cursor=0,collection={data:null,loading:true};const slots=[];
 const memo=(fn,deps)=>{const i=cursor++;if(!slots[i]||deps.some((v,j)=>v!==slots[i].deps[j]))slots[i]={deps,value:fn()};return slots[i].value;};
 const hooks={useState:initial=>{const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},useCallback:(fn,deps)=>memo(()=>fn,deps),useMemo:memo};
 const focus=fn=>{const i=cursor++;if(slots[i]?.fn!==fn){slots[i]?.cleanup?.();slots[i]={fn,cleanup:fn()};}};
 const Home=load('src/app/discover.tsx',{
  'expo-router':{useNavigation:()=>({isFocused:()=>true}), useRouter:()=>({}),useFocusEffect:focus},
  'react-native':{Platform:{OS:'android'},Keyboard:{dismiss(){}}},
  'react-native-safe-area-context':{SafeAreaView:'SafeAreaView',useSafeAreaInsets:()=>({top:30,bottom:20})},
  '@/components/floating-navigation':{FloatingNavigation:'Navigation'},'@/components/discovery/globe/discovery-globe':{DiscoveryGlobe:'Globe'},'@/components/discovery/discovery-panel':{DiscoveryPanel:'Panel'},
  '@/hooks/use-load':{useLoad:()=>({refresh(){},...collection})},'@/lib/discovery/map':{worldCamera:{centerCoordinate:[35,18]},discoveryPoints:()=>({features:[]})},'@/lib/discovery/travel':{discoveryRoute:()=>null},'@/lib/discovery/presentation':{spaceColor:'#080F1E'},'@/lib/discovery/queries':{loadDiscoveryEntries(){},loadPublicJourney(){}},
 },null,hooks).default;
 const render=()=>{cursor=0;return Home();};
 let tree=render();assert.ok(nodes(tree).some(n=>n.type==='BrandedLoading'));assert.equal(nodes(tree).find(n=>n.type==='StackScreen').props.options.statusBarStyle,'light');
 collection={data:[],loading:false};tree=render();assert.ok(!nodes(tree).some(n=>n.type==='BrandedLoading'));assert.equal(nodes(tree).find(n=>n.type==='StackScreen').props.options.statusBarStyle,'light');
 tree=render();assert.equal(nodes(tree).filter(n=>n.type==='StackScreen').length,1);
 assert.equal(nodes(tree).filter(n=>n.type==='StatusBar').length,0,'Native route owns transition style without a competing Expo status component');slots.forEach(s=>s?.cleanup?.());

});
test('Home image lists expose data only in active layout and More keeps every journey reachable',()=>{
 let expanded=false,cursor=0;const slots=[];const rows=Array.from({length:61},(_,i)=>({...journey,id:String(i)}));
 const component=load('src/components/discovery/discovery-panel.tsx',{
  'react-native':panelRn,
  '@/hooks/use-discovery-sheet':{useDiscoverySheet:()=>({height:200,expanded,offset:{current:0},responders:{handle:{},content:{}}})},'./home-journey-card':{HomeJourneyCard:'Card'},'./ui':{colors},
 },initial=>{const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];});
 const render=()=>{cursor=0;return nodes(component.DiscoveryPanel({journeys:rows,availableHeight:720,availableWidth:360,onHeight(){}}));};
 const compact=()=>render().find(n=>n.type==='AnimatedFlatList'),grid=()=>render().find(n=>n.type==='FlatList');
 const ids=list=>[...new Set(list.props.data.map(cell=>cell.journey.id))];
 // Compact: the first page only, as loop copies; the compact layout has no More footer any more.
 assert.equal(ids(compact()).length,24);assert.equal(grid().props.data.length,0);assert.equal(grid().props.ListFooterComponent,null);assert.equal(grid().props.ListEmptyComponent,null);
 assert.equal(compact().props.ListFooterComponent,undefined,'No compact More journeys footer');
 // Expanded grid still pages with More, and the compact carousel then covers the same journeys.
 expanded=true;
 for(const size of [24,48]) {
  const active=grid();assert.equal(active.props.data.length,size);assert.equal(compact().props.data.length,0);assert.equal(compact().props.ListEmptyComponent,null);
  active.props.ListFooterComponent.props.onPress();
 }
 assert.equal(grid().props.data.length,61);assert.equal(grid().props.ListFooterComponent.type,'Text','All journeys reached: end-of-list copy replaces More');
 expanded=false;assert.equal(ids(compact()).length,61);assert.equal(grid().props.data.length,0);
});

test('expanded Home uses fixed three-column Search tiles with inner seams; compact arc cards keep Open and Locate handlers',()=>{
 let expanded=true;const calls=[];const rows=Array.from({length:5},(_,i)=>({...journey,id:String(i)}));
 const {DiscoveryPanel}=load('src/components/discovery/discovery-panel.tsx',{
  'react-native':panelRn,
  '@/hooks/use-discovery-sheet':{useDiscoverySheet:()=>({height:200,expanded,offset:{current:0},responders:{handle:{},content:{}}})},
  './home-journey-card':{HomeJourneyCard:'Card'},'./ui':{colors},
 });
 const render=()=>nodes(DiscoveryPanel({journeys:rows,selectedId:'1',availableHeight:720,availableWidth:360,onOpen:id=>calls.push(['open',id]),onLocate:id=>calls.push(['locate',id])}));
 let tree=render();const grid=tree.find(n=>n.type==='FlatList');
 assert.equal(grid.key,'home-grid-3');assert.equal(grid.props.numColumns,3);assert.equal(grid.props.columnWrapperStyle.gap,0);
 const container=Object.assign({},...grid.props.contentContainerStyle.filter(Boolean));assert.equal(container.paddingHorizontal,0);assert.equal(container.gap,0);
 for(let index=0;index<5;index++) {
  const tile=grid.props.renderItem({item:rows[index],index});assert.equal(tile.type,'ExploreTile');assert.equal(tile.props.columns,3);
  assert.deepEqual(tile.props.separators,{left:index%3!==0,top:index>=3});assert.equal(tile.props.selected,index===1);
 }
 const tile=grid.props.renderItem({item:rows[1],index:1});tile.props.onOpen();tile.props.onLocate();assert.deepEqual(calls,[['open','1'],['locate','1']]);
 calls.length=0;
 expanded=false;tree=render();const compact=tree.find(n=>n.type==='AnimatedFlatList');assert.equal(compact.props.horizontal,true);assert.equal(compact.props.numColumns,undefined);
 assert.equal(compact.props.snapToInterval,arcCarousel.arcInterval(arcCarousel.arcCardWidth(360)),'One snap step per card');
 assert.equal(compact.props.data.length,5*rows.length,'5 loop copies for 5 journeys');
 assert.equal(compact.props.keyExtractor(compact.props.data[7]),'2:1','Cell key is journey id plus loop copy, so repeats stay unique');
 const cell=compact.props.renderItem({item:{journey:rows[0],copy:0},index:12});const card=cell.props.children;
 assert.equal(card.type,'Card');assert.equal(card.props.expanded,undefined,'expanded prop is gone');assert.equal(card.props.width,arcCarousel.arcCardWidth(360));assert.equal(typeof card.props.onHeight,'function');assert.equal(typeof card.props.onPress,'function');
 card.props.onOpen('x');card.props.onLocate('y');assert.deepEqual(calls,[['open','x'],['locate','y']]);
 assert.equal(tree.find(n=>n.type==='FlatList').key,grid.key,'Hidden and active grids keep one stable layout identity');
});

test('Home explicit refresh retries failed cached images without resetting panel, list or More state',()=>{
 for(const layoutExpanded of [false,true]) {
 const state=()=>{let cursor=0;const slots=[];return {reset(){cursor=0;},hook:initial=>{const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];}};};
 const homeState=state(),panelState=state();let expanded=false;const offset={current:87};
 const photo={...journey,coverThumbnail:'https://example.invalid/thumb.jpg'};
 const rows=Array.from({length:61},(_,i)=>({...photo,id:String(i)}));
 const Home=load('src/app/discover.tsx',{
  '@/components/floating-navigation':{FloatingNavigation:'Navigation'},'expo-router':{useNavigation:()=>({isFocused:()=>true}), useRouter:()=>({}),useFocusEffect(){}},
  'react-native-safe-area-context':{SafeAreaView:'SafeAreaView',useSafeAreaInsets:()=>({bottom:24})},
  '@/components/discovery/globe/discovery-globe':{DiscoveryGlobe:'Globe'},'@/components/discovery/discovery-panel':{DiscoveryPanel:'Panel'},
  '@/hooks/use-load':{useLoad:()=>({data:rows.map(journey=>({journey})),loading:false,refresh(){}})},
  '@/lib/discovery/map':{discoveryPoints:()=>({features:[]})},'@/lib/discovery/travel':{discoveryRoute:()=>null},
  '@/lib/discovery/presentation':{spaceColor:'#080F1E'},'@/lib/discovery/queries':{loadPublicJourney(){},loadDiscoveryEntries(){}},
 },homeState.hook).default;
 const Panel=load('src/components/discovery/discovery-panel.tsx',{
  'react-native':panelRn,
  '@/hooks/use-discovery-sheet':{useDiscoverySheet:()=>({height:200,expanded,offset,responders:{handle:{},content:{}}})},'./home-journey-card':{HomeJourneyCard:'Card'},'./ui':{colors},
 },panelState.hook).DiscoveryPanel;
 const props=()=>{homeState.reset();return nodes(Home()).find(n=>n.type==='Panel').props;};
 let panelProps=props();const list=()=>{panelState.reset();return nodes(Panel({...panelProps,availableHeight:720,availableWidth:360})).find(n=>n.type===(expanded?'FlatList':'AnimatedFlatList'));};
 const shown=()=>expanded?list().props.data.length:new Set(list().props.data.map(c=>c.journey.id)).size;
 expanded=true;list().props.ListFooterComponent.props.onPress();expanded=layoutExpanded;assert.equal(shown(),48);
 let key,cardState,Card;
 const image=()=>{const el=list().props.renderItem(expanded?{item:rows[0],index:0}:{item:{journey:rows[0],copy:0},index:0});const cell=expanded?el:el.props.children;if(key!==cell.key){key=cell.key;cardState=state();const components=load(expanded?'src/components/discovery/explore-tile.tsx':'src/components/discovery/home-journey-card.tsx',{'expo-router':{useNavigation:()=>({isFocused:()=>true}), useRouter:()=>({})},'./journey-photo':{JourneyPhoto:'JourneyPhoto'},'@/lib/discovery/model':{journeyFacts:()=>''},'./ui':{colors}},cardState.hook);Card=expanded?components.ExploreTile:components.HomeJourneyCard;}cardState.reset();return nodes(Card(cell.props)).find(n=>n.type==='Image'||n.type==='JourneyPhoto');};
 const uri=()=>{const media=image();return media?.props.uri??media?.props.source?.uri;};
 assert.equal(uri(),photo.coverThumbnail);image().props.onError();assert.equal(uri(),photo.cover);image().props.onError();assert.equal(image(),undefined);
 const failedKey=key,listKey=list().key;panelProps.onRefresh();panelProps=props();assert.equal(panelProps.photoRetry,1);
 assert.equal(uri(),photo.coverThumbnail,'Retry retains the same cacheable signed URL');assert.notEqual(key,failedKey);
 if(expanded){assert.equal(list().key,listKey);assert.equal(list().props.extraData,1);}
 else{assert.equal(Number(listKey.split(':').at(-3)),0);assert.equal(Number(list().key.split(':').at(-3)),1,'Explicit refresh re-keys the carousel (it reopens on the newest journey by design)');assert.ok(String(list().props.extraData).startsWith('1:'));}
 assert.equal(shown(),48);assert.equal(expanded,layoutExpanded);assert.equal(offset.current,87);
 }
});
test('R2: Home shows "Unfinished trip" with Resume for the signed-in user copy and keeps the panel clear',()=>{
  const routes=[];let trip=null;
  const home=load('src/app/discover.tsx',{
    '@/components/floating-navigation':{FloatingNavigation:'Navigation'},
    'expo-router':{useNavigation:()=>({isFocused:()=>true}), useRouter:()=>({push:route=>routes.push(route)}),useFocusEffect:()=>{}},
    'react-native-safe-area-context':{SafeAreaView:'SafeAreaView',useSafeAreaInsets:()=>({bottom:24})},
    '@/components/discovery/globe/discovery-globe':{DiscoveryGlobe:'Globe'},'@/components/discovery/discovery-panel':{DiscoveryPanel:'Panel'},
    '@/hooks/use-load':{useLoad:()=>({refresh(){},data:[],loading:false})},
    '@/lib/discovery/map':{discoveryPoints:()=>({features:[]})},'@/lib/discovery/travel':{discoveryRoute:()=>null},
    '@/lib/discovery/presentation':{spaceColor:'#080F1E'},'@/lib/discovery/queries':{loadPublicJourney:()=>{},loadDiscoveryEntries:()=>{}},
    '@/hooks/use-trip-recovery':{useUnfinishedTrip:()=>trip},
  });
  let all=nodes(home.default());const clearance=all.find(n=>n.type==='Panel').props.bottomClearance;
  assert.equal(all.some(n=>n.props?.testID==='home-unfinished-trip'),false,'No copy: no card');
  trip={journeyId:'11111111-1111-4111-8111-111111111111',customized:false,title:'Coast trip'};all=nodes(home.default());
  const card=all.find(n=>n.props?.testID==='home-unfinished-trip');assert.ok(card);
  assert.ok(nodes(card).some(n=>n.type==='Text'&&[n.props.children].flat().join('')==='Unfinished trip: Coast trip'));
  assert.ok(typeof card.props.onLayout==='function','Measured for Buddy protected bounds');
  assert.ok(all.find(n=>n.type==='Panel').props.bottomClearance>clearance,'The panel keeps clear of the card');
  nodes(card).find(n=>n.props?.accessibilityLabel==='Resume unfinished trip: Coast trip').props.onPress();
  assert.deepEqual(routes.at(-1),{pathname:'/travel/[id]',params:{id:trip.journeyId}});
  trip={...trip,journeyId:'55555555-5555-4555-8555-555555555555',customized:true};
  nodes(nodes(home.default()).find(n=>n.props?.testID==='home-unfinished-trip')).find(n=>n.props?.accessibilityRole==='button').props.onPress();
  assert.deepEqual(routes.at(-1),{pathname:'/travel/[id]',params:{id:trip.journeyId,customized:'1'}});
});


test('compact navigation retains five accessible 44dp targets in the stable full-height slot',()=>{
  let compact=false;
  const nav=load('src/components/floating-navigation.tsx',{
    '@/hooks/use-navigation-scroll':{useNavigationAnimation:()=>({compact,progress:{interpolate:({outputRange})=>outputRange[compact?1:0]}})},
    'expo-router':{useNavigation:()=>({isFocused:()=>true}), useRouter:()=>({navigate(){}})},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({bottom:24,left:0,right:0})},
  });
  const full=nav.FloatingNavigation({active:'search'});compact=true;
  const small=nav.FloatingNavigation({active:'search'}), all=nodes(small);
  assert.equal(small.props.style[0].height,full.props.style[0].height);
  assert.equal(small.props.style[1].bottom,full.props.style[1].bottom);
  const bar=all.find(n=>n.props?.testID==='navigation-compact');assert.ok(bar.props.style[1].left>0);
  assert.equal(all.filter(n=>n.type==='Pressable').length,5);
  for(const button of all.filter(n=>n.type==='Pressable')){assert.ok(button.props.accessibilityLabel);assert.ok(button.props.style({pressed:false})[0].minHeight>=44);}
  assert.equal(all.find(n=>n.props?.children?.type==='Text' && n.props.style?.overflow==='hidden').props.style.height,0);
});
