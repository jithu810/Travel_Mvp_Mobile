import { useState } from 'react';
import { Linking, Pressable, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { openPolicy, policyLabels, type PolicyPage } from '@/lib/safety/links';
import { SettingsRow } from '@/components/profile/settings-list';
import { safetyStyles } from './parts';

function usePolicyLink() {
  const [message, setMessage] = useState<string | null>(null);
  const open = (page: PolicyPage) => { setMessage(null); void openPolicy(page, url => Linking.openURL(url)).then(setMessage); };
  return { message, open };
}

export function PolicyLinks() {
  const s = safetyStyles;
  const link = usePolicyLink();
  return <View>
    {(['privacy', 'terms'] as const).map(page => <Pressable key={page} accessibilityRole="link" accessibilityLabel={policyLabels[page]} onPress={() => link.open(page)} style={s.link}>
      <Text style={s.linkText}>{policyLabels[page]}</Text></Pressable>)}
    {link.message && <Text selectable accessibilityRole="alert" style={s.body}>{link.message}</Text>}
  </View>;
}

// The same links as Account settings rows.
export function PolicyRows() {
  const s = safetyStyles;
  const link = usePolicyLink();
  return <>
    <SettingsRow first icon="shield" label={policyLabels.privacy} end="browser" onPress={() => link.open('privacy')} />
    <SettingsRow icon="file-text" label={policyLabels.terms} end="browser" onPress={() => link.open('terms')} />
    {link.message && <Text selectable accessibilityRole="alert" style={[s.body, { padding: 14 }]}>{link.message}</Text>}
  </>;
}

// The one-line notice on Sign in / Create account.
export function AuthTermsLine({ style }: { style?: StyleProp<TextStyle> }) {
  const s = safetyStyles;
  const link = usePolicyLink();
  return <View>
    <Text style={[style, { textAlign: 'center', fontSize: 12, lineHeight: 18 }]}>By continuing you agree to the{' '}
      <Text accessibilityRole="link" onPress={() => link.open('terms')} style={{ textDecorationLine: 'underline', fontWeight: '700' }}>Terms of Service</Text>
      {' '}and{' '}
      <Text accessibilityRole="link" onPress={() => link.open('privacy')} style={{ textDecorationLine: 'underline', fontWeight: '700' }}>Privacy Policy</Text>.
    </Text>
    {link.message && <Text selectable accessibilityRole="alert" style={[style, s.error]}>{link.message}</Text>}
  </View>;
}
