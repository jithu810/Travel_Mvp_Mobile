// Shared synthetic doubles for tests that execute src/components/discovery/discovery-panel.tsx
// (the Home arc carousel): real pure helpers, real social controller, counted social port, and a
// react-native stub with Animated.FlatList, AccessibilityInfo and AppState. No network, no real data.
import { readFileSync } from 'node:fs';
import ts from 'typescript';

export function loadPure(file, dependencies = {}) {
  const exports = {};
  const source = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', source)(name => { if (name in dependencies) return dependencies[name]; throw Error('pure module needs ' + name); }, exports);
  return exports;
}
export const arcModule = loadPure('src/lib/discovery/arc-carousel.ts');
const discoveryModel = (() => { try { return loadPure('src/lib/discovery/model.ts'); } catch { return null; } })();
export const socialModel = loadPure('src/lib/social/model.ts', { '../discovery/model': discoveryModel ?? {} });

// react-native stub. `options.screenReader` is what isScreenReaderEnabled resolves to; `emit` fires change events.
export function arcRn({ screenReader = false, reduceMotion = false } = {}) {
  const listeners = { reduceMotionChanged: new Set(), screenReaderChanged: new Set() }, appState = new Set();
  const rn = {
    Animated: { View: 'AnimatedView', add: (a, b) => a + b, FlatList: 'AnimatedFlatList',
      Value: class { constructor(v) { this.value = v; } setValue(v) { this.value = v; } interpolate() { return 'interpolated'; } },
      event: (_mapping, options) => event => options?.listener?.(event) },
    FlatList: 'FlatList',
    AccessibilityInfo: {
      isReduceMotionEnabled: () => Promise.resolve(reduceMotion), isScreenReaderEnabled: () => Promise.resolve(screenReader),
      addEventListener: (name, fn) => { listeners[name].add(fn); return { remove: () => listeners[name].delete(fn) }; },
    },
    AppState: { addEventListener: (_name, fn) => { appState.add(fn); return { remove: () => appState.delete(fn) }; } },
  };
  return Object.assign(rn, { emit: (name, value) => listeners[name].forEach(fn => fn(value)), foreground: () => appState.forEach(fn => fn('active')), appStateListeners: appState });
}

// Module map for the panel's new dependencies. `reads` records every journey id the (fake) social port reads.
export function arcPanelModules({ userId = null, reads = [], likes = 7 } = {}) {
  return {
    '@/lib/discovery/arc-carousel': arcModule, '@/lib/social/model': socialModel,
    '@/lib/social/queries': { socialPort: (id) => ({ read: async () => { reads.push(id); return { liked: false, saved: false, likes }; }, write: async () => { throw new Error('Home never writes'); } }) },
    '@/hooks/use-signed-covers': signedCoversStub,
    '@/hooks/session-context': { useSessionState: () => ({ session: userId ? { user: { id: userId } } : null, loading: false, error: null }) },
  };
}
// Pass-through double for src/hooks/use-signed-covers.ts: the real hook signs through the network queue, so
// panel harnesses see the journeys unchanged (cover/coverPath exactly as the test supplied them).
export const signedCoversStub = { useSignedCovers: journeys => journeys };
export const syncStore = (_subscribe, getSnapshot) => getSnapshot();
