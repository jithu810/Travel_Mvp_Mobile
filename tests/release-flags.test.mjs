import { appMobileTheme, lightPilotTheme } from './helpers/dark-pilot-harness.mjs';
import { buddyGeometryStub } from './helpers/buddy-geometry-stub.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const transpile = file => ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;

function loadFlags(dev) {
  const exports = {};
  new Function('exports', '__DEV__', transpile('src/lib/release-flags.ts'))(exports, dev);
  return exports;
}

function withMessagesEnv(value, run) {
  const previous = process.env.EXPO_PUBLIC_MESSAGES_ENABLED;
  try {
    if (value === undefined) delete process.env.EXPO_PUBLIC_MESSAGES_ENABLED; else process.env.EXPO_PUBLIC_MESSAGES_ENABLED = value;
    return run();
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_MESSAGES_ENABLED; else process.env.EXPO_PUBLIC_MESSAGES_ENABLED = previous;
  }
}

test('Messages flag: off in every build, dev builds included, unless the env says true', () => {
  const cases = [
    // [__DEV__, env value, expected]
    [false, undefined, false], [false, 'false', false], [false, 'TRUE', false], [false, '1', false], [false, 'true', true],
    [true, undefined, false], [true, 'true', true], [true, 'false', false],
    [undefined, undefined, false], [undefined, 'true', true],
  ];
  for (const [dev, value, expected] of cases) {
    withMessagesEnv(value, () => assert.equal(loadFlags(dev).messagesEnabled(), expected, `__DEV__=${dev} env=${value}`));
  }
});

test('Buddy AI flag follows __DEV__ only, so no release build shows the prototype panel', () => {
  assert.equal(loadFlags(true).buddyAiEnabled(), true);
  assert.equal(loadFlags(false).buddyAiEnabled(), false);
  assert.equal(loadFlags(undefined).buddyAiEnabled(), false);
});

test('EAS profiles: every profile hides Messages', () => {
  const eas = JSON.parse(readFileSync('eas.json', 'utf8'));
  assert.equal(eas.build.development.env.EXPO_PUBLIC_MESSAGES_ENABLED, 'false');
  assert.equal(eas.build.preview.env.EXPO_PUBLIC_MESSAGES_ENABLED, 'false');
  assert.equal(eas.build.production.env.EXPO_PUBLIC_MESSAGES_ENABLED, 'false');
  for (const profile of ['preview', 'production']) assert.equal(eas.build[profile].env.EXPO_PUBLIC_BUDDY_CHAT_URL, undefined);
});

function renderNavigation(enabled) {
  const exports = {}, chatReads = [];
  const jsx = (type, props, key) => ({ type, props, key });
  const modules = {
    react: { useState: initial => [initial, () => {}], useCallback: fn => fn },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { StyleSheet: { create: value => value }, Animated: { View: 'AnimatedView' }, Image: 'Image', Pressable: 'Pressable', Text: 'Text', View: 'View', useWindowDimensions: () => ({ width: 360, height: 780 }) },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0 }) },
    'expo-router': { useNavigation:()=>({isFocused:()=>true}), useRouter: () => ({ navigate() {} }), useFocusEffect() {}, useGlobalSearchParams: () => ({}), usePathname: () => '/search' },
    '@/theme/dark-pilot': lightPilotTheme, '@/theme/mobile-theme': appMobileTheme,
    '@expo/vector-icons/Feather': { __esModule: true, default: 'Feather' }, '@/hooks/use-tab-navigation': { useOpenTab: () => () => {} }, '@/hooks/use-inbox-unread': { useInboxUnread: () => ({ signedIn: false, unread: 0 }) },
    '@/hooks/session-context': { useSessionState: () => ({ session: null }) },
    '@/hooks/use-load': { useLoad: () => ({ data: null, refresh() {} }) },
    '@/lib/profile/edit-queries': { loadOwnProfile: async () => null, loadOwnProfileCached: async () => null },
    '@/lib/discovery/model': { safePhoto: () => null },
    '@/hooks/use-buddy-geometry': buddyGeometryStub,
    '@/hooks/use-chat': { useChatSummary: () => { chatReads.push(1); return null; } },
    '@/hooks/use-navigation-scroll': { NavigationCompactContext: { Provider: 'CompactProvider' }, NavigationControlContext: { Provider: 'ControlProvider' }, useNavigationAnimation: () => ({ compact: false, progress: { interpolate: ({ outputRange }) => outputRange[0] } }) },
    '@/lib/release-flags': { messagesEnabled: () => enabled, buddyAiEnabled: () => false },
  };
  new Function('require', 'exports', transpile('src/components/floating-navigation.tsx'))(name => { assert.ok(name in modules, name); return modules[name]; }, exports);
  const tree = exports.FloatingNavigation({ active: 'search' });
  const buttons = tree.props.children.props.children.map(button => button.props.accessibilityLabel);
  // Render the icons too, so the Messages badge would run its chat read if its tab existed.
  for (const button of tree.props.children.props.children) {
    const icon = button.props.children[0].props.children;
    const rendered = icon.type(icon.props);
    if (rendered?.props?.children) [rendered.props.children].flat().forEach(child => { if (typeof child?.type === 'function') child.type(child.props); });
  }
  return { buttons, chatReads: chatReads.length };
}

test('Navigation: Messages off shows five tabs with Notifications and starts no chat reads; on adds Messages', () => {
  const off = renderNavigation(false);
  assert.deepEqual(off.buttons, ['Explore', 'Search journeys and creators', 'Create Journey', 'Open notifications', 'Open account']);
  assert.equal(off.chatReads, 0);
  const on = renderNavigation(true);
  assert.deepEqual(on.buttons, ['Explore', 'Search journeys and creators', 'Create Journey', 'Open messages', 'Open notifications', 'Open account']);
  assert.equal(on.chatReads, 1);
});

test('Every Messages entry point checks the flag; chat routes redirect home when it is off', () => {
  const share = readFileSync('src/components/journey/social-actions.tsx', 'utf8');
  assert.match(share, /if \(messagesEnabled\(\) && social\.auth\.session && chatUrl\) setChatSheet\(true\); else shareOutside\(\);/);
  const profile = readFileSync('src/components/profile/profile-connections.tsx', 'utf8');
  assert.match(profile, /\{messagesEnabled\(\) && <ProfileAction icon="send" label="Message"/);
  for (const file of ['src/app/messages.tsx', 'src/app/chat/[id].tsx']) {
    const source = readFileSync(file, 'utf8');
    assert.match(source, /return messagesEnabled\(\) \? <\w+Screen \/> : <Redirect href="\/" \/>;/, file);
    assert.equal((source.match(/export default/g) || []).length, 1, file);
  }
  assert.match(readFileSync('src/app/account.tsx', 'utf8'), /\{buddyAiEnabled\(\) && <BuddyChatPanel/);
});
