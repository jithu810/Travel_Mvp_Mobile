import { Text, View } from 'react-native';
import { minPasswordLength, passwordStrength } from '@/lib/auth/password';
import { signupStyles as styles } from './signup-styles';

const fills = [null, styles.strengthWeak, styles.strengthFair, styles.strengthGood, styles.strengthStrong];

export function PasswordStrengthMeter({ password }: { password: string }) {
  const { score, label } = passwordStrength(password);
  return <View style={styles.strength}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.strengthBars}>
      {[1, 2, 3, 4].map(bar => <View key={bar} style={[styles.strengthBar, bar <= score && fills[score]]} />)}
    </View>
    <Text accessibilityLiveRegion="polite" accessibilityLabel={label ? 'Password strength: ' + label : undefined} style={[styles.strengthText, label !== '' && styles.strengthLabel]}>
      {label || `At least ${minPasswordLength} characters`}
    </Text>
  </View>;
}
