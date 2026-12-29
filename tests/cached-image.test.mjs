import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
import { cachedImageStub, imageCacheKeyModule } from './helpers/cached-image-stub.mjs';
import { lightPilotTheme } from './helpers/dark-pilot-harness.mjs';

const { imageCacheKey, photoIdentity } = imageCacheKeyModule;
const base = 'https://project.example.test/storage/v1/object/sign/journey-media/owner/photo.jpg';
const first = base + '?token=one', renewed = base + '?token=two';
const jsx = (type, props, key) => ({ type, props, key });
function load(path, modules) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', code)(name => {
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (name === '@/theme/dark-pilot') return lightPilotTheme;
    assert.ok(name in modules, 'Unexpected dependency: ' + name);
    return modules[name];
  }, exports);
  return exports;
}
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
function native(available) {
  const modules = { expo: { requireOptionalNativeModule: name => { assert.equal(name, 'ExpoImage'); return available ? {} : null; } }, 'react-native': { Image: 'Image' }, '@/lib/media/image-cache-key': imageCacheKeyModule };
  // Absent on purpose for older clients: requiring it would fail the test.
  if (available) modules['expo-image'] = { Image: 'ExpoImage' };
  return load('src/components/discovery/cached-image.native.tsx', modules);
}

test('a renewed signed link keeps one cache key without the token; different photos never share one', () => {
  assert.equal(imageCacheKey(first), base);
  assert.equal(imageCacheKey(first), imageCacheKey(renewed));
  assert.notEqual(imageCacheKey(first), imageCacheKey(first.replace('photo.jpg', 'photo.thumb.jpg')));
  assert.notEqual(imageCacheKey(first), imageCacheKey(first.replace('project.', 'other.')));
});

test('other addresses keep their full address as identity', () => {
  for (const uri of ['file:///local/photo.jpg', 'https://example.test/photo.jpg?size=1', base, 'http://project.example.test/storage/v1/object/sign/a/b?token=x', 'https://example.test/?next=/storage/v1/object/sign/a?token=x']) {
    assert.equal(imageCacheKey(uri), undefined, uri);
    assert.equal(photoIdentity(uri), uri);
  }
});

test('phones load the current link and store it under the stable key', () => {
  const onLoad = () => {}, onError = () => {};
  const { CachedImage } = native(true);
  const image = CachedImage({ source: { uri: renewed }, resizeMode: 'contain', style: { width: 1 }, accessibilityLabel: 'Cover', onLoad, onError });
  assert.equal(image.type, 'ExpoImage');
  assert.deepEqual(image.props, { source: { uri: renewed, cacheKey: base }, contentFit: 'contain', cachePolicy: 'memory-disk', style: { width: 1 }, accessibilityLabel: 'Cover', onLoad, onError });
  const local = CachedImage({ source: { uri: 'file:///local/photo.jpg' } });
  assert.deepEqual(local.props.source, { uri: 'file:///local/photo.jpg' });
  assert.equal(local.props.contentFit, 'cover');
});

test('older development clients use the standard image and never load expo-image', () => {
  const image = native(false).CachedImage({ source: { uri: first }, accessibilityLabel: 'Cover' });
  assert.equal(image.type, 'Image');
  assert.equal(image.props.source.uri, first);
  assert.equal(image.props.resizeMode, 'cover');
});

test('a loaded photo stays mounted without a spinner when its link is renewed, and a failed one retries', () => {
  const slots = []; let cursor = 0;
  const useState = initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = value; }]; };
  const { JourneyPhoto } = load('src/components/discovery/journey-photo.tsx', {
    react: { useState }, 'react-native': { ActivityIndicator: 'Spinner', StyleSheet: { create: x => x }, Text: 'Text', View: 'View' },
    './cached-image': cachedImageStub, './static-map-photo': { StaticMapLayer: 'Map', useStaticMap: () => ({ active: false }) }, './ui': { colors: {} },
  });
  const render = uri => { cursor = 0; return nodes(JourneyPhoto({ uri, label: 'Cover' })); };
  const image = tree => tree.find(n => n.type === 'Image'), spinning = tree => tree.some(n => n.type === 'Spinner');
  let tree = render(first);
  assert.ok(spinning(tree));
  const mounted = image(tree).key;
  image(tree).props.onLoad();
  assert.ok(!spinning(render(first)));
  tree = render(renewed);
  assert.equal(image(tree).key, mounted, 'same element, no remount');
  assert.equal(image(tree).props.source.uri, renewed);
  assert.ok(!spinning(tree));
  image(tree).props.onError();
  assert.equal(image(render(renewed)), undefined);
  tree = render(first);
  assert.ok(image(tree), 'a new link is tried again');
  assert.ok(spinning(tree), 'the retry shows that it is loading');
  assert.notEqual(image(render(first.replace('photo.jpg', 'next.jpg'))).key, mounted);
});

test('sign-out removes stored photos on phones, survives a failure and does nothing on older clients', async () => {
  const calls = [];
  const cache = (available, fail = false) => load('src/lib/media/photo-cache.native.ts', {
    expo: { requireOptionalNativeModule: name => { assert.equal(name, 'ExpoImage'); return available ? {} : null; } },
    ...(available ? { 'expo-image': { Image: { clearMemoryCache: async () => { calls.push('memory'); if (fail) throw new Error('synthetic'); return true; }, clearDiskCache: async () => { calls.push('disk'); return true; } } } } : {}),
  }).clearPhotoCache();
  await cache(true); assert.deepEqual(calls, ['memory', 'disk']);
  await cache(true, true); assert.equal(calls.length, 4);
  await cache(false); assert.equal(calls.length, 4);
  assert.match(readFileSync('src/app/account.tsx', 'utf8'), /await signOutAccount\(\); void clearPhotoCache\(\);/);
});
