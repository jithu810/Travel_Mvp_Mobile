import { buddyGeometryStub } from './helpers/buddy-geometry-stub.mjs';
import { appMobileTheme, lightPilotTheme } from './helpers/dark-pilot-harness.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const noneBlocked = { ids: new Set() };
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const jid = n => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`;
const sid = (j, n) => `44444444-4444-4444-${String(4000 + j).padStart(4, '0')}-${String(n).padStart(12, '0')}`;

// ---- Component and screen wiring (mocked React tree, no native rendering) ----
const jsx = (type, props, key) => ({ type, props, key });
function hooks() {
  const slots = []; let cursor = 0, effects = [];
  const changed = (previous, deps) => !previous || !deps || deps.some((dep, i) => dep !== previous[i]);
  const memo = (factory, deps) => { const i = cursor++; if (changed(slots[i]?.deps, deps)) slots[i] = { deps, value: factory() }; return slots[i].value; };
  return {
    react: { createElement: jsx, memo: c => c, useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps),
      useRef: value => { const i = cursor++; return slots[i] ??= { current: value }; },
      useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
      useEffect: (fn, deps) => { const i = cursor++; if (changed(slots[i]?.deps, deps)) { slots[i]?.cleanup?.(); const slot = { deps }; slots[i] = slot; effects.push(() => { slot.cleanup = fn(); }); } } },
    render(fn) { cursor = 0; effects = []; const tree = fn(); effects.forEach(effect => effect()); return tree; },
  };
}
const native = Object.fromEntries(['View', 'Text', 'Image', 'Pressable', 'FlatList', 'ScrollView', 'Modal', 'ActivityIndicator', 'RefreshControl', 'Switch'].map(n => [n, n]));
native.StyleSheet = { create: s => s }; native.useWindowDimensions = () => ({ width: 360, height: 800, fontScale: 1 });
native.AppState = { addEventListener: () => ({ remove() {} }) };
const ui = { colors: {}, ui: {}, Action: 'Action', Message: 'Message' };
const realBadge = {}; new Function('exports', ts.transpileModule(readFileSync('src/lib/profile/badge.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(realBadge);
function load(path, modules, react) {
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  new Function('require', 'exports', '__DEV__', code)(name => { if (name === '@/components/notifications/notification-settings-row') return { NotificationSettingsRow: 'NotificationSettingsRow' }; if (name === '@/lib/media/photo-cache') return { clearPhotoCache: async () => {} }; if (name === '@/components/profile/delete-account-request') return { DeleteAccountRequest: 'DeleteAccountRequest' }; if (name === '@/components/safety/safety-settings') return { BlockedPeopleRow: 'BlockedPeopleRow' }; if (name === '@/hooks/use-blocked-creators') return { useBlockedCreators: () => noneBlocked, useBlockedHold: () => false }; if (name === '@/lib/safety/blocked-list') return { forgetBlocked: async () => {} }; if (name === '@/components/safety/profile-safety') return { useProfileSafety: () => ({ blocked: false, onMore: undefined, sheet: null, notice: null }) }; if (name === '@/lib/release-flags') return { messagesEnabled: () => true, buddyAiEnabled: () => false };
    if (name === '@/lib/discovery/journey-feed-session' && !(name in modules)) return { journeyFeedSessions: { create: () => null } };
    if (name === '@/components/BuddyChatPanel' && !(name in modules)) return { BuddyChatPanel: 'BuddyChatPanel' };
    if (name === '@/lib/chat/outbox-store' && !(name in modules)) return { clearChatOutbox: async () => {} };
    if (name === 'react') return react; if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (name === 'react-native') return native; if (name === '@/theme/dark-pilot') return lightPilotTheme; if (name === '@/theme/mobile-theme') return appMobileTheme;
    if (name === '@/hooks/use-buddy-geometry') return buddyGeometryStub;
    if (name === '@/lib/profile/badge' && !(name in modules)) return realBadge;
    if (name in modules) return modules[name];
    throw Error('Unexpected import ' + name);
  }, exports, false);
  return exports;
}
function all(tree, type) { if (!tree || typeof tree !== 'object') return []; return [...(tree.type === type ? [tree] : []), ...[tree.props?.children].flat(Infinity).flatMap(t => all(t, type))]; }

function accountScreen() {
  const h = hooks(); const states = [];
  const make = data => { const state = { data, loading: false, refreshing: false, error: null, refreshCount: 0, retry() {} }; state.refresh = () => { state.refreshCount++; }; return state; };
  const drafts = make([{ id: 'draft', title: 'Private draft' }]), published = make({ profile: null, journeys: [{ id: jid(1), title: 'Published', stops: [] }] }), saved = make([]), stats = make({ friends: 3, followers: 24, following: 11 });
  let calls = 0, focus, foreground;
  const components = Object.fromEntries(['ProfileHeader', 'ProfileIdentity', 'ProfileCollections', 'ProfileDraftCard', 'ProfileJourneyCard'].map(n => [n, n])); components.profileStyles = {};
  // Screen-level AppState listener for this harness (registered when focus runs).
  native.AppState = { addEventListener: (_n, fn) => { foreground = fn; return { remove() {} }; } };
  const { default: Screen } = load('src/app/account.tsx', {
    'expo-router': { useLocalSearchParams: () => ({}), useRouter: () => ({ push() {}, setParams() {} }), useFocusEffect: fn => { focus = fn; } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' }, '@/components/discovery/ui': ui, '@/components/profile/profile-ui': components,
    '@/components/profile/profile-connections': { ProfileConnections: 'ProfileConnections' }, '@/components/profile/settings-list': { SettingsGroup: 'SettingsGroup', SettingsInfo: 'SettingsInfo', SettingsRow: 'SettingsRow' }, '@/components/safety/policy-links': { PolicyRows: 'PolicyRows' }, '@/components/journey/story-sheet': { StorySheet: 'StorySheet' },
    '@/components/buddy/travel-preferences-settings': { TravelPreferencesSettings: 'TravelPreferencesSettings' },
    '@/hooks/use-draft-covers': { useDraftCovers: () => () => null }, '@/lib/profile/login-name': { loginName: () => '' }, '@/hooks/use-cover-scroll': { useCoverScroll: onScroll => ({ onCoverScroll: onScroll, coverShown: true }) },
    '@/hooks/use-journey-buddy': { useBuddyScreen() {}, useBuddyGreetingsReset: () => () => {}, useBuddyPreference: () => ({ loaded: true, enabled: false }) },
    '@/hooks/session-context': { useSessionState: () => ({ loading: false, error: null, session: { access_token: 't', user: { id: owner, user_metadata: {} } } }) },
    '@/hooks/action-intent': { useActionIntent: () => ({ cancel() {} }) },
    '@/hooks/use-load': { useLoad: () => { const state = [drafts, published, saved, stats][calls++ % 4]; states.push(state); return state; } },
    '@/lib/remix/queries': { loadPrivateDrafts: async () => [], withDraftSources: rows => rows }, '@/hooks/use-draft-credits': { useDraftCredits: () => new Map() },
    '@/lib/profile/queries': { loadPublishedProfileJourneys: async () => [], loadProfileStats: async () => null }, '@/lib/profile/edit-queries': { loadOwnProfile: async () => ({}) }, '@/lib/profile/account-memory': { accountProfile: own => own, recallAccount: () => ({}), rememberAccount() {} },
    '@/lib/discovery/model': { safePhoto: () => null }, '@/lib/auth/queries': { signOutAccount: async () => {} },
    '@/lib/create/recovery-store': { creationRecovery: { clearUser: async () => {} } }, '@/lib/journey/trip-recovery-store': { tripPersistence: { clearUser: async () => {} } },
    '@/lib/social/saved-queries': { loadSavedJourneys: async () => [] },
  }, h.react);
  return { render: () => h.render(Screen), drafts, published, stats, focus: () => focus, foreground: state => foreground(state) };
}

test('Account refreshes its lists on focus, on pull and when the app returns, not when it leaves', () => {
  const a = accountScreen(), counts = () => [a.published.refreshCount, a.stats.refreshCount];
  const list = all(a.render(), 'FlatList')[0];
  assert.equal(list.props.data[0].kind, 'published'); assert.equal(list.props.key, 'journey-grid-3');
  let before = counts(); a.focus()(); assert.ok(counts().every((n, i) => n > before[i]), 'focus');
  before = counts(); list.props.refreshControl.props.onRefresh(); assert.ok(counts().every((n, i) => n > before[i]), 'pull');
  before = counts(); a.foreground('active'); assert.ok(counts()[0] > before[0], 'return');
  before = counts(); const drafts = a.drafts.refreshCount; a.foreground('background'); assert.deepEqual(counts(), before); assert.equal(a.drafts.refreshCount, drafts);
});

test('public profile shows the journeys grid, refreshes on pull and focus, and has no travel map', () => {
  let viewer = null, focus, profileRefreshes = 0, statsRefreshes = 0, calls = 0; const routes = [], h = hooks();
  const base = { loading: false, refreshing: false, error: null, retry() {} };
  const state = { ...base, data: { profile: { id: owner, username: 'creator', displayName: 'Creator', avatar: null, bio: null }, journeys: [{ id: jid(1) }] }, refresh() { profileRefreshes++; } };
  const stats = { ...base, data: { friends: 3, followers: 24, following: 11 }, refresh() { statsRefreshes++; } };
  const { default: Screen } = load('src/app/profile/[username].tsx', {
    'expo-router': { useFocusEffect: fn => { focus = fn; }, useRouter: () => ({ push: r => routes.push(r) }), useLocalSearchParams: () => ({ username: 'creator' }) },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' }, '@/components/discovery/ui': ui, '@/components/branded-loading': { BrandedLoading: 'BrandedLoading' },
    '@/components/profile/profile-ui': { ProfileHeader: 'ProfileHeader', ProfileIdentity: 'ProfileIdentity', ProfileJourneyCard: 'JourneyCard', ProfileCollections: 'ProfileCollections', profileStyles: {} },
    '@/hooks/use-draft-covers': { useDraftCovers: () => () => null }, '@/lib/profile/login-name': { loginName: () => '' }, '@/hooks/use-cover-scroll': { useCoverScroll: onScroll => ({ onCoverScroll: onScroll, coverShown: true }) },
    '@/components/notifications/push-cards': { PushReminderBar: 'PushReminderBar' }, '@/components/profile/profile-connections': { ProfileConnections: 'ProfileConnections' },
    '@/hooks/use-journey-buddy': { useBuddyScreen() {} }, '@/hooks/session-context': { useSessionState: () => ({ session: viewer ? { user: { id: viewer } } : null }) },
    '@/hooks/use-load': { useLoad: () => [state, stats][calls++ % 2] }, '@/lib/profile/queries': { loadPublicProfile() {}, loadProfileStats() {} },
  }, h.react);
  for (viewer of [null, other, owner]) {
    const list = all(h.render(Screen), 'FlatList')[0], tabs = all(list.props.ListHeaderComponent, 'ProfileCollections')[0];
    assert.equal(list.props.data.length, 1); assert.equal(tabs.props.selected, 'published');
    assert.deepEqual([...tabs.props.items], viewer === owner ? ['published', 'saved', 'drafts'] : ['published']);
    const before = [profileRefreshes, statsRefreshes]; list.props.refreshControl.props.onRefresh(); focus();
    assert.deepEqual([profileRefreshes, statsRefreshes], before.map(n => n + 2));
  }
  assert.deepEqual(routes, []);
});

test('Story honors a valid stop param only; absent/invalid params keep existing entry behavior', () => {
  const params = { id: jid(1) };
  const state = { data: { id: jid(1), title: 'Story', stops: [] }, loading: false, refreshing: false, error: null, refresh() {}, retry() {} };
  const stub = new Proxy({}, { get: (_t, key) => key === '__esModule' ? false : String(key) });
  const h = hooks();
  const { default: Screen } = load('src/app/journey/[id].tsx', new Proxy({
    'expo-router': { Stack: { Screen: 'StackScreen' }, useLocalSearchParams: () => params, useRouter: () => ({}), useFocusEffect() {} },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@/hooks/use-load': { useLoad: () => state }, '@/components/discovery/ui': ui,
  }, { has: () => true, get: (target, key) => target[key] ?? stub }), h.react);
  const content = () => all(h.render(Screen), 'SafeAreaView')[0].props.children.props.children[1];
  assert.equal(content().props.initialStop, undefined, 'Absent param: unchanged Story entry');
  for (const invalid of ['first', '', [sid(1, 1)], sid(1, 1) + 'x']) { params.stop = invalid; assert.equal(content().props.initialStop, undefined); }
  params.stop = sid(1, 1); assert.equal(content().props.initialStop, sid(1, 1));
  const source = readFileSync('src/app/journey/[id].tsx', 'utf8');
  assert.match(source, /useState<string \| null>\(feed\?\.initialStop \|\| initialStop \|\| null\)/, 'Feed entry keeps precedence; selection still goes through selectedStopId fallback');
  assert.match(source, /const selectedId = selectedStopId\(journey\.stops, requestedId\);/);
});
