import { appMobileTheme, lightPilotTheme } from './helpers/dark-pilot-harness.mjs';
import { buddyGeometryStub } from './helpers/buddy-geometry-stub.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// P45 speed pass 1: discovery list contract guard, concurrent profile avatar signing, cached navigation
// avatar profile, and no duplicate load on the first focus of Home and Search. Synthetic data only.
process.env.EXPO_PUBLIC_STORED_THUMBNAILS_ENABLED = 'true';

function load(file, modules = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', code)(name => { assert.ok(name in modules, name); return modules[name]; }, exports);
  return exports;
}
const tick = () => new Promise(setImmediate);
const signal = () => new AbortController().signal;
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const requestCache = load('src/lib/discovery/request-cache.ts');
const discoveryModel = load('src/lib/discovery/model.ts', { '../../types/journey': { travelerTypes: ['solo', 'couple', 'friends', 'family'] } });
const imageVariants = load('src/lib/media/image-variants.ts');
const profileModel = load('src/lib/profile/model.ts', { '../discovery/model': discoveryModel });

// ---- Discovery photo signing ----
const coverPath = (journey) => `journey-media/${uid(900)}/${uid(journey)}/cover/${uid(5000 + journey)}.full-v1.jpg`;
const stopPath = (journey, stop) => `journey-media/${uid(900)}/${uid(journey)}/stops/${uid(7000 + stop)}/${uid(8000 + journey * 10 + stop)}.full-v1.jpg`;
function discovery(rows) {
  const signs = [];
  const client = {
    rpc() { return { abortSignal: async () => ({ data: rows, error: null }) }; },
    storage: { from() { return { async createSignedUrls(paths) { signs.push(paths); return { data: paths.map(path => ({ signedUrl: 'https://test.invalid/' + path + '?t=1' })), error: null }; } }; } },
  };
  const api = load('src/lib/discovery/queries.ts', {
    '../supabase/public': { publicSupabase: client }, './model': discoveryModel, './journey-detail-cache': { journeyDetailCache: { clear() {} } },
    './request-cache': requestCache, '../media/image-variants': imageVariants,
  });
  return { api, signs };
}
const cardRow = n => ({ id: uid(n), title: 'Journey ' + n, is_demo: false, traveler_type: 'solo', cover_image_path: coverPath(n),
  stops: [1, 2, 3].map(s => ({ id: 'stop-' + n + '-' + s, name: 'Stop ' + s, position: s, photo_path: stopPath(n, s) })) });

// Regression guard for the list contract (not a proof of the speed change): the list load signs nothing and
// keeps stop photos null; only the visible covers are signed afterwards through signCovers.
test('list-contract guard: loading 24 discovery cards signs nothing; signing the 24 visible covers uses 48 cover paths and never stop photos', async () => {
  const h = discovery(Array.from({ length: 24 }, (_, i) => cardRow(i + 1)));
  const entries = await h.api.loadDiscoveryEntries(signal());
  assert.equal(entries.length, 24);
  assert.equal(h.signs.flat().length, 0, 'the list load signs nothing');
  for (const { journey } of entries) {
    assert.equal(journey.cover, null);
    assert.match(journey.coverPath, /^journey-media\/.*\/cover\//);
    assert.ok(journey.stops.length > 0);
    for (const stop of journey.stops) {
      assert.equal(stop.photo ?? null, null);
      assert.equal(stop.photoThumbnail ?? null, null);
    }
  }
  const signed = await h.api.signCovers(entries.map(entry => entry.journey), signal());
  const paths = h.signs.flat();
  assert.ok(paths.length <= 48, 'signed ' + paths.length);
  assert.equal(paths.length, 48, 'cover + stored thumbnail for each of the 24');
  assert.ok(paths.every(path => path.includes('/cover/')), 'only cover objects are signed');
  for (const journey of signed) {
    assert.match(journey.cover, /^https:\/\/test\.invalid\//);
    assert.match(journey.coverThumbnail, /^https:\/\/test\.invalid\//);
    for (const stop of journey.stops) assert.equal(stop.photo ?? null, null);
  }
});

test('default resolvePhotos still signs stop photos for profile, saved and journey callers', async () => {
  const h = discovery([]);
  const journey = { id: uid(1), cover: coverPath(1), stops: [1, 2].map(s => ({ id: 's' + s, photo: stopPath(1, s) })) };
  const [plain] = await h.api.resolvePhotos([journey], signal());
  assert.equal(h.signs.flat().length, 2 + 2 * 2, 'cover + thumb and photo + thumb for two stops');
  assert.match(plain.cover, /^https:\/\//);
  for (const stop of plain.stops) { assert.match(stop.photo, /^https:\/\//); assert.match(stop.photoThumbnail, /^https:\/\//); }
});

// ---- Public profile avatar signing ----
function publicProfile(options = {}) {
  const events = [], journeysPending = deferred();
  const profileRow = { id: uid(1), username: 'real_user', display_name: 'Synthetic', bio: '', avatar_path: 'profile-avatars/' + uid(1) + '/a.jpg' };
  const client = {
    rpc(name) { return { abortSignal: async () => ({ data: name === 'get_public_profile' ? profileRow : [], error: null }) }; },
    storage: { from(bucket) { return { async createSignedUrls(paths) {
      events.push('avatar-sign:' + bucket); if (options.avatarThrows) throw new Error('offline');
      return { data: [options.avatarError ? { error: 'x' } : { signedUrl: 'https://test.invalid/avatar' }], error: null }; } }; } },
  };
  const api = load('src/lib/profile/queries.ts', {
    '../discovery/model': discoveryModel, '../supabase/public': { publicSupabase: client }, './model': profileModel,
    '../discovery/queries': { resolvePhotos: (journeys) => { events.push('journeys-start'); return journeysPending.promise.then(() => journeys); } },
  });
  return { api, events, journeysPending };
}
test('loadPublicProfile starts avatar signing before journey signing finishes, same result', async () => {
  const h = publicProfile();
  const pending = h.api.loadPublicProfile('real_user', signal());
  await tick();
  assert.deepEqual(h.events, ['journeys-start', 'avatar-sign:profile-avatars']);
  h.journeysPending.resolve();
  const result = await pending;
  assert.equal(result.profile.avatar, 'https://test.invalid/avatar');
  assert.deepEqual(result.journeys, []);
});
test('loadPublicProfile avatar signing stays fail-soft (null avatar, profile still loads)', async () => {
  for (const options of [{ avatarThrows: true }, { avatarError: true }]) {
    const h = publicProfile(options);
    const pending = h.api.loadPublicProfile('real_user', signal());
    await tick(); h.journeysPending.resolve();
    const result = await pending;
    assert.equal(result.profile.avatar, null);
    assert.equal(result.profile.username, 'real_user');
  }
});

// ---- Own profile cache ----
function ownProfileApi() {
  let now = 0, viewer = uid(1);
  const reads = [];
  const rows = { [uid(1)]: { id: uid(1), display_name: 'A', username: 'user_a', bio: '', avatar_path: null }, [uid(2)]: { id: uid(2), display_name: 'B', username: 'user_b', bio: '', avatar_path: null } };
  let updateError = null, signOutError = null, gate = null;
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: viewer } }, error: null }), signOut: async () => ({ error: signOutError }) },
    from() {
      let payload, id; const b = {
        select() { return b; }, eq(_key, value) { id = value; return b; }, abortSignal() { return b; }, update(value) { payload = value; return b; },
        async maybeSingle() {
          reads.push({ id, write: Boolean(payload) });
          if (!payload) {
            const snapshot = rows[id];
            if (gate) { const held = gate; gate = null; held.reached.resolve(); await held.release.promise; }
            return { data: snapshot, error: null };
          }
          if (updateError) return { data: null, error: updateError };
          rows[id] = { ...rows[id], ...payload }; return { data: rows[id], error: null };
        },
      };
      return b;
    },
    storage: { from: () => ({ async createSignedUrl() { return { data: { signedUrl: 'https://test.invalid/a' }, error: null }; } }) },
  };
  const editModel = load('src/lib/profile/edit-model.ts', { '../discovery/model': discoveryModel, './model': profileModel });
  const api = load('src/lib/profile/edit-queries.ts', {
    '../supabase/client': { supabase: client }, '../discovery/request-cache': { createRequestCache: (max, ttl) => requestCache.createRequestCache(max, ttl, () => now) },
    '../create/id': { randomUUID: () => uid(99) }, '../create/photo-device': { readPreparedPhoto: async () => new ArrayBuffer(1) },
    '../create/photo-model': { MAX_PHOTO_BYTES: 15 * 1024 * 1024, MAX_PHOTO_SIDE: 2048 }, './edit-model': editModel, './account-memory': load('src/lib/profile/account-memory.ts', { '../media/image-cache-key': load('src/lib/media/image-cache-key.ts') }),
  });
  const profileReads = () => reads.filter(r => !r.write).length;
  return { api, reads, profileReads, setViewer: v => { viewer = v; }, setNow: v => { now = v; }, setUpdateError: v => { updateError = v; }, setSignOutError: v => { signOutError = v; },
    // The next plain profile read captures its row, then waits; release() lets it return that old row.
    holdNextRead() { const g = gate = { reached: deferred(), release: deferred() }; return { reached: g.reached.promise, release: () => g.release.resolve() }; }, client };
}
const edit = { displayName: 'Synthetic', username: 'user_a', bio: 'Hello', avatarPath: null };

test('loadOwnProfileCached reuses one backend read per user id within the TTL and expires after 60s', async () => {
  const h = ownProfileApi();
  const first = await h.api.loadOwnProfileCached(uid(1), signal());
  const second = await h.api.loadOwnProfileCached(uid(1), signal());
  assert.equal(h.profileReads(), 1);
  assert.equal(second, first);
  h.setNow(59999); await h.api.loadOwnProfileCached(uid(1), signal()); assert.equal(h.profileReads(), 1);
  h.setNow(60001); await h.api.loadOwnProfileCached(uid(1), signal()); assert.equal(h.profileReads(), 2);
});
test('loadOwnProfileCached keeps users separate and loadOwnProfile stays uncached', async () => {
  const h = ownProfileApi();
  await h.api.loadOwnProfileCached(uid(1), signal());
  h.setViewer(uid(2));
  const other = await h.api.loadOwnProfileCached(uid(2), signal());
  assert.equal(h.profileReads(), 2);
  assert.equal(other.username, 'user_b');
  h.setViewer(uid(1));
  await h.api.loadOwnProfileCached(uid(1), signal()); assert.equal(h.profileReads(), 2);
  await h.api.loadOwnProfile(uid(1), signal()); await h.api.loadOwnProfile(uid(1), signal());
  assert.equal(h.profileReads(), 4, 'edit and account screens keep reading the backend each time');
});
test('updateOwnProfile clears the cached profile on success', async () => {
  const h = ownProfileApi();
  await h.api.loadOwnProfileCached(uid(1), signal());
  await h.api.updateOwnProfile({ ...edit, bio: 'Changed' }, uid(1), signal());
  const before = h.profileReads();
  const fresh = await h.api.loadOwnProfileCached(uid(1), signal());
  assert.equal(h.profileReads(), before + 1);
  assert.equal(fresh.bio, 'Changed');
});
test('updateOwnProfile clears the cached profile on failure too (validation, rejected and unconfirmed saves)', async () => {
  const cases = [
    { run: h => h.api.updateOwnProfile({ ...edit, username: 'x' }, uid(1), signal()), label: 'validation' },
    { run: h => { h.setUpdateError({ code: '23505' }); return h.api.updateOwnProfile(edit, uid(1), signal()); }, label: 'conflict' },
    { run: h => { h.setUpdateError({ code: 'PGRST301' }); return h.api.updateOwnProfile(edit, uid(1), signal()); }, label: 'unconfirmed' },
  ];
  for (const { run, label } of cases) {
    const h = ownProfileApi();
    await h.api.loadOwnProfileCached(uid(1), signal());
    await assert.rejects(run(h), undefined, label);
    const before = h.profileReads();
    await h.api.loadOwnProfileCached(uid(1), signal());
    assert.equal(h.profileReads(), before + 1, label + ' must not leave the old copy cached');
  }
});

test('signOutAccount clears the own-profile cache after a successful sign-out only', async () => {
  const authModel = load('src/lib/auth/model.ts');
  for (const failing of [false, true]) {
    const h = ownProfileApi();
    const auth = load('src/lib/auth/queries.ts', { '../supabase/client': { supabase: h.client }, '../profile/edit-queries': h.api, '../social/sharing': { emailConfirmedUrl: () => null }, './model': authModel, '../notifications/sign-out': { beforeSignOut: async () => {}, signOutFailed() {} } });
    await h.api.loadOwnProfileCached(uid(1), signal());
    assert.equal(h.profileReads(), 1);
    if (failing) { h.setSignOutError({ message: 'offline' }); await assert.rejects(auth.signOutAccount()); } else await auth.signOutAccount();
    await h.api.loadOwnProfileCached(uid(1), signal());
    assert.equal(h.profileReads(), failing ? 1 : 2, failing ? 'a failed sign-out keeps the cache' : 'sign-out must drop the previous user copy');
  }
});
test('a cached profile read still in flight when updateOwnProfile finishes does not repopulate the cache with the old value', async () => {
  const h = ownProfileApi();
  const gate = h.holdNextRead();
  const inFlight = h.api.loadOwnProfileCached(uid(1), signal());
  await gate.reached;
  await h.api.updateOwnProfile({ ...edit, bio: 'Changed' }, uid(1), signal());
  gate.release();
  const old = await inFlight;
  assert.equal(old.bio, '', 'the in-flight caller still gets its own (old) result');
  const before = h.profileReads();
  const fresh = await h.api.loadOwnProfileCached(uid(1), signal());
  assert.equal(h.profileReads(), before + 1, 'the old value must not have been cached');
  assert.equal(fresh.bio, 'Changed');
});

// ---- First focus does not load twice (Home and Search) ----
function hooks() {
  const slots = []; let cursor = 0, effects = [];
  const memo = (fn, deps) => { const i = cursor++; if (!slots[i] || deps.some((v, j) => v !== slots[i].deps[j])) slots[i] = { value: fn(), deps }; return slots[i].value; };
  const api = {
    useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps),
    useRef: v => { const i = cursor++; return slots[i] ??= { current: v }; },
    useState: v => { const i = cursor++; if (!(i in slots)) slots[i] = typeof v === 'function' ? v() : v; return [slots[i], x => { slots[i] = typeof x === 'function' ? x(slots[i]) : x; }]; },
    useEffect: (fn, deps) => { const i = cursor++; if (!slots[i] || deps.some((v, j) => v !== slots[i].deps[j])) { slots[i]?.cleanup?.(); const slot = { deps }; slots[i] = slot; effects.push(() => { slot.cleanup = fn(); }); } },
  };
  return { api, render(fn) { cursor = 0; effects = []; const tree = fn(); effects.forEach(f => f()); return tree; }, dispose() { slots.forEach(s => s?.cleanup?.()); } };
}
const jsx = (type, props, key) => ({ type, props, key });
const walk = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...[tree.props?.children].flat(Infinity).flatMap(walk)];
const nativeStubs = { StyleSheet: { create: x => x }, Platform: { OS: 'web' }, Keyboard: { dismiss() {} }, Animated: { View: 'AnimatedView' } };
for (const name of ['View', 'Text', 'Pressable', 'FlatList', 'TextInput', 'KeyboardAvoidingView', 'RefreshControl', 'Image']) nativeStubs[name] = name;

function homeScreen({ mountedFocused = true } = {}) {
  const h = hooks(); let loads = 0, foreground; let focusFns = [], index = 0, cleanups = [];
  const useLoad = load('src/hooks/use-load.ts', { react: h.api }).useLoad;
  const loadDiscoveryEntries = async () => { loads++; return []; };
  const Home = load('src/app/discover.tsx', {
    react: h.api, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    '@/theme/dark-pilot': lightPilotTheme, '@/theme/mobile-theme': appMobileTheme, '@/components/branded-loading': { BrandedLoading: 'BrandedLoading' },
    '@/components/create/place-picker': { PlacePicker: 'PlacePicker' },
    '@/hooks/use-navigation-scroll': { useNavigationAnimation: () => ({ compact: false, progress: { interpolate: () => 0 } }) },
    '@/components/floating-navigation': { navigationHeight: 58 }, '@/hooks/use-journey-buddy': { useBuddyScreen() {} }, '@/hooks/use-buddy-geometry': buddyGeometryStub,
    'expo-router': { Stack: { Screen: 'StackScreen' }, useFocusEffect: fn => { focusFns[index++] = fn; }, useLocalSearchParams: () => ({}), useNavigation: () => ({ isFocused: () => mountedFocused }), useRouter: () => ({ push() {}, setParams() {} }) },
    '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' }, '@/hooks/use-tab-navigation': { useOpenTab: () => () => {} }, '@/hooks/use-inbox-unread': { useInboxUnread: () => ({ signedIn: false, unread: 0 }) },
    'react-native': { ...nativeStubs, AppState: { addEventListener: (_n, fn) => { foreground = fn; return { remove() {} }; } } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@/components/discovery/globe/discovery-globe': { DiscoveryGlobe: 'Globe' }, '@/components/discovery/discovery-panel': { DiscoveryPanel: 'Panel' },
    '@/hooks/use-discovery-viewer': { useDiscoveryViewer: () => ({ pending: false, id: null }) }, '@/hooks/use-load': { useLoad },
    '@/lib/discovery/map': { worldCamera: { centerCoordinate: [35, 18] }, discoveryPoints: () => ({ features: [] }) }, '@/lib/discovery/model': { hideViewerJourneys: rows => rows.map(r => r.journey), onlyViewerJourneysCopy: 'x' },
    '@/lib/discovery/travel': { discoveryRoute: () => null }, '@/lib/discovery/presentation': { spaceColor: '#080F1E' },
    '@/lib/discovery/queries': { invalidatePublicJourneys() {}, loadDiscoveryEntries, loadPublicJourney: async () => null },
    '@/lib/first-outcome': { firstOutcomeRoute: () => '/create' }, '@/components/buddy/buddy-intro': { BuddyIntro: 'BuddyIntro' }, '@/components/notifications/push-prompt': { PushPrompt: 'PushPrompt' }, '@/hooks/use-trip-recovery': { useUnfinishedTrip: () => null },
  }).default;
  return {
    loads: () => loads, render() { index = 0; return h.render(Home); },
    focus() { cleanups = focusFns.map(fn => fn()); }, blur() { cleanups.forEach(fn => typeof fn === 'function' && fn()); cleanups = []; },
    foreground: next => foreground(next), dispose: () => h.dispose(),
  };
}
function searchScreen({ mountedFocused = true, signedIn = false } = {}) {
  const h = hooks(); let loads = 0, savedLoads = 0, focus, foreground, cleanup;
  const useLoad = load('src/hooks/use-load.ts', { react: h.api }).useLoad;
  const loadDiscoveryEntries = async () => { loads++; return []; };
  const Search = load('src/app/search.tsx', { '@/hooks/use-signed-covers': { useSignedCovers: journeys => journeys },
    react: h.api, 'react/jsx-runtime': { jsx, jsxs: jsx }, '@/theme/dark-pilot': lightPilotTheme, '@/theme/mobile-theme': appMobileTheme,
    '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' }, '@/components/first-outcome-hint': { FirstOutcomeHint: 'FirstOutcomeHint' },
    '@/hooks/use-buddy-geometry': buddyGeometryStub, '@/hooks/use-journey-buddy': { useBuddyScreen() {} }, '@/lib/release-flags': { messagesEnabled: () => true, buddyAiEnabled: () => false },
    '@/lib/discovery/journey-feed-session': { journeyFeedSessions: { create: () => null } },
    'react-native': { ...nativeStubs, AppState: { addEventListener: (_n, fn) => { foreground = fn; return { remove() {} }; } } }, 'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'expo-router': { useRouter: () => ({ push() {} }), useLocalSearchParams: () => ({}), useNavigation: () => ({ isFocused: () => mountedFocused }), useFocusEffect: fn => { focus = fn; } },
    '@/hooks/session-context': { useSessionState: () => ({ session: signedIn ? { user: { id: uid(1) }, access_token: 'synthetic-token' } : null, loading: false, error: null }) }, '@/hooks/use-load': { useLoad },
    '@/lib/social/saved-queries': { loadSavedJourneys: async () => { savedLoads++; return []; } },
    '@/components/discovery/compact-search-input': { CompactSearchInput: 'TextInput' }, '@/components/journey/journey-action-icon': { JourneyActionIcon: 'Icon' }, '@/components/branded-loading': { BrandedLoading: 'BrandedLoading' },
    '@/components/discovery/explore-tile': { ExploreTile: 'ExploreTile' }, '@/components/discovery/journey-card': { JourneyCard: 'JourneyCard' },
    '@/components/discovery/ui': { colors: {}, ui: {}, ScreenHeader: 'Header', Message: 'Message', LoadingCards: 'LoadingCards' },
    '@/lib/discovery/queries': { invalidatePublicJourneys() {}, loadDiscoveryEntries }, '@/hooks/use-discovery-viewer': { useDiscoveryViewer: () => ({ pending: false, id: null }) },
    '@/lib/discovery/model': { hideViewerJourneys: rows => rows.map(r => r.journey), discoveryJourneys: rows => rows.map(r => r.journey), searchJourneys: rows => rows },
  }).default;
  return {
    loads: () => loads, savedLoads: () => savedLoads, render: () => h.render(Search), focus() { cleanup = focus(); }, blur() { cleanup?.(); }, foreground: next => foreground(next), dispose: () => h.dispose(),
    // Switches the Search screen to Saved through its own button (call after the first load has settled).
    showSaved() { walk(h.render(Search)).find(n => n.props?.accessibilityLabel === 'Show saved journeys').props.onPress(); },
  };
}

function navAvatar({ mountedFocused = true, metadata = {} } = {}) {
  const h = hooks(); let focus, loaderCalls = 0;
  const own = ownProfileApi();
  const useLoad = load('src/hooks/use-load.ts', { react: h.api }).useLoad;
  const nav = load('src/components/floating-navigation.tsx', {
    '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' }, '@/hooks/use-tab-navigation': { useOpenTab: () => () => {} }, '@/hooks/use-inbox-unread': { useInboxUnread: () => ({ signedIn: false, unread: 0 }) },
    react: h.api, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { StyleSheet: { create: x => x }, Animated: { View: 'AnimatedView' }, Image: 'Image', Pressable: 'Pressable', Text: 'Text', View: 'View', useWindowDimensions: () => ({ width: 360, height: 780 }) },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0 }) },
    'expo-router': { useRouter: () => ({ navigate() {} }), useGlobalSearchParams: () => ({}), usePathname: () => '/search', useFocusEffect: fn => { focus = fn; }, useNavigation: () => ({ isFocused: () => mountedFocused }) },
    '@/theme/dark-pilot': lightPilotTheme, '@/theme/mobile-theme': appMobileTheme,
    '@/hooks/session-context': { useSessionState: () => ({ session: { user: { id: uid(1), user_metadata: metadata } } }) }, '@/hooks/use-load': { useLoad },
    '@/lib/profile/edit-queries': { loadOwnProfileCached: (id, sig) => { loaderCalls++; return own.api.loadOwnProfileCached(id, sig); } },
    '@/lib/discovery/model': { safePhoto: value => value ?? null }, '@/hooks/use-buddy-geometry': buddyGeometryStub, '@/hooks/use-chat': { useChatSummary: () => null },
    '@/hooks/use-navigation-scroll': { NavigationCompactContext: { Provider: 'CompactProvider' }, NavigationControlContext: { Provider: 'ControlProvider' }, useNavigationAnimation: () => ({ compact: false, progress: { interpolate: ({ outputRange }) => outputRange[0] } }) },
    '@/lib/release-flags': { messagesEnabled: () => true, buddyAiEnabled: () => false },
  });
  const findAvatar = tree => walk(tree).map(node => typeof node.type !== 'function' ? null : node.type.name === 'AccountAvatar' ? node : findAvatar(node.type(node.props))).find(Boolean);
  // Render the account avatar component of the navigation, the part that owns the profile load.
  const render = () => h.render(() => { const avatar = findAvatar(nav.FloatingNavigation({ active: 'account' })); assert.ok(avatar, 'AccountAvatar'); return avatar.type(avatar.props); });
  return { loads: () => loaderCalls, profileReads: own.profileReads, setNow: own.setNow, render, focus() { return focus(); }, dispose: () => h.dispose() };
}

test('Navigation avatar never shows the login photo while the profile loads, only when the loaded profile has none', async () => {
  const s = navAvatar({ metadata: { avatar_url: 'https://login.test/old.jpg' } });
  try {
    assert.equal(walk(s.render()).some(n => n.type === 'Image'), false, 'Neutral icon while loading'); await tick();
    assert.equal(walk(s.render()).find(n => n.type === 'Image').props.source.uri, 'https://login.test/old.jpg');
  } finally { s.dispose(); }
});
const screens = [['Home', homeScreen], ['Search', searchScreen], ['Navigation avatar', navAvatar]];
for (const [name, make] of screens) {
  test(name + ' focused at mount: mount plus first focus is one load; a later focus refreshes', async () => {
    const s = make({ mountedFocused: true });
    try {
      s.render(); await tick();
      assert.equal(s.loads(), 1, 'mount loads once');
      s.focus(); s.render(); await tick();
      assert.equal(s.loads(), 1, 'first focus must not load again');
      s.focus(); s.render(); await tick();
      assert.equal(s.loads(), 2, 'a later focus refreshes');
    } finally { s.dispose(); }
  });
  test(name + ' mounted unfocused: the first real focus refreshes once, a later focus refreshes again', async () => {
    const s = make({ mountedFocused: false });
    try {
      s.render(); await tick();
      assert.equal(s.loads(), 1, 'mount loads once');
      s.focus(); s.render(); await tick();
      assert.equal(s.loads(), 2, 'first focus after an unfocused mount must refresh');
      s.focus(); s.render(); await tick();
      assert.equal(s.loads(), 3, 'a later focus refreshes');
    } finally { s.dispose(); }
  });
}
for (const [name, make] of screens.slice(0, 2)) {
  test(name + ' foreground refresh is unchanged after the first-focus skip', async () => {
    const s = make();
    try {
      s.render(); await tick(); s.focus(); s.render(); await tick();
      s.foreground('active'); s.render(); await tick();
      assert.equal(s.loads(), 2, 'foreground refresh still loads');
    } finally { s.dispose(); }
  });
}
test('Search mounted unfocused on the saved path: the first focus refreshes saved once, a focused mount does not', async () => {
  for (const mountedFocused of [false, true]) {
    const s = searchScreen({ mountedFocused, signedIn: true });
    try {
      s.render(); await tick(); s.showSaved(); s.render(); await tick();
      assert.equal(s.savedLoads(), 1, 'switching to Saved loads once');
      const publicBefore = s.loads();
      s.focus(); s.render(); await tick();
      assert.equal(s.savedLoads(), mountedFocused ? 1 : 2, mountedFocused ? 'first focus is skipped' : 'first focus refreshes saved');
      assert.equal(s.loads(), publicBefore, 'saved path never reloads public results');
      s.focus(); s.render(); await tick();
      assert.equal(s.savedLoads(), mountedFocused ? 2 : 3, 'a later focus refreshes saved');
    } finally { s.dispose(); }
  }
});
test('Navigation avatar: mount plus first focus is one loader call and one backend read; later focuses hit the 60s cache', async () => {
  const s = navAvatar();
  try {
    s.render(); await tick();
    s.focus(); s.render(); await tick();
    assert.equal(s.loads(), 1); assert.equal(s.profileReads(), 1);
    s.focus(); s.render(); await tick();
    assert.equal(s.loads(), 2, 'a later focus calls the loader');
    assert.equal(s.profileReads(), 1, 'but the cache serves it without a new backend read');
    s.setNow(60001); s.focus(); s.render(); await tick();
    assert.equal(s.loads(), 3); assert.equal(s.profileReads(), 2, 'after the TTL the next focus reads the backend again');
  } finally { s.dispose(); }
});
