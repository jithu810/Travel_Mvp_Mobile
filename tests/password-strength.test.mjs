import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const jsx = (type, props) => ({ type, props });
function load(path, modules = {}) {
  const module = { exports: {} };
  const output = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'module', 'exports', output)(name => { assert.ok(name in modules, `Unexpected dependency ${name}`); return modules[name]; }, module, module.exports);
  return module.exports;
}
const rules = load('src/lib/auth/password.ts');
const native = { StyleSheet: { create: x => x }, Platform: { OS: 'android' }, Text: 'Text', View: 'View' };
const { signupStyles } = load('src/components/auth/signup-styles.ts', { 'react-native': native });
const { PasswordStrengthMeter } = load('src/components/auth/password-strength.tsx', { 'react-native': native, 'react/jsx-runtime': { jsx, jsxs: jsx }, '@/lib/auth/password': rules, './signup-styles': { signupStyles } });

// Synthetic values only; the expected scores are what the website's function returns.
const examples = [
  ['', 0], ['a', 1], ['Ab1!xyz', 1], ['password', 1], ['Password1234', 1], ['journeybuddy', 1], ['qwertyuiop', 1],
  ['aaaaaaaaaaaa', 1], ['ababababab', 1], ['12345678', 1], ['mountain', 1], ['mountain7', 2], ['Mountain7', 3],
  ['Mountain7!river', 4], ['green river stones', 4], ['quietorchardlanterns', 3], ['ééééèèèè', 1], ['Éclair-Zürich-92', 4],
  ['🌍🌎🌏🗺🧭🏔🏝🏜', 3], ['z'.repeat(5000), 1],
];
const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
const webPath = '../travel-mvp-web/src/lib/auth/password.ts';

test('strength scores and labels for common words, repeats, passphrases, empty and multi-byte input', () => {
  for (const [value, score] of examples) assert.deepEqual(rules.passwordStrength(value), { score, label: labels[score] }, value.slice(0, 40));
});

test('the rules answer exactly as the website does', { skip: !existsSync(webPath) && 'website repository not present' }, () => {
  const web = load(webPath);
  const values = [...examples.map(example => example[0]), 'x'.repeat(72), 'x'.repeat(73), 'é'.repeat(36), 'é'.repeat(37), '€'.repeat(24), '€'.repeat(25), '🌍'.repeat(18), '🌍'.repeat(19), '\ud800'.repeat(25)];
  for (const value of values) {
    assert.deepEqual(rules.passwordStrength(value), web.passwordStrength(value), value.slice(0, 40));
    for (const confirmation of [value, value + 'x']) assert.equal(rules.newPasswordProblem(value, confirmation), web.newPasswordProblem(value, confirmation), value.slice(0, 40));
  }
});

test('new password rules: length, the 72-byte limit and matching', () => {
  assert.equal(rules.newPasswordProblem('short', 'short'), 'Use at least 8 characters.');
  for (const value of ['x'.repeat(72), 'é'.repeat(36), '€'.repeat(24), '🌍'.repeat(18)]) assert.equal(rules.newPasswordProblem(value, value), null);
  for (const value of ['x'.repeat(73), 'é'.repeat(37), '€'.repeat(25), '🌍'.repeat(19)]) assert.equal(rules.newPasswordProblem(value, value), 'This password is too long. Use a shorter one.');
  assert.equal(rules.newPasswordProblem('password123', 'password124'), 'The passwords don’t match.');
});

test('the meter fills one bar per score in the website colours and names the strength', () => {
  const colours = [null, '#E5484D', '#F0A020', '#3FAE5A', '#1F9D63'];
  for (const value of ['', 'password', 'mountain7', 'Mountain7', 'Mountain7!river']) {
    const { score, label } = rules.passwordStrength(value);
    const [bars, caption] = PasswordStrengthMeter({ password: value }).props.children;
    const fills = bars.props.children.map(bar => Object.assign({}, ...bar.props.style.filter(Boolean)).backgroundColor);
    assert.deepEqual(fills, [1, 2, 3, 4].map(bar => bar <= score ? colours[score] : 'rgba(140,150,160,0.4)'));
    assert.equal(bars.props.importantForAccessibility, 'no-hide-descendants');
    assert.equal(caption.props.children, label || 'At least 8 characters');
    assert.equal(caption.props.accessibilityLabel, label ? 'Password strength: ' + label : undefined);
    assert.equal(caption.props.accessibilityLiveRegion, 'polite');
  }
});
