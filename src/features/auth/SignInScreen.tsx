import * as AppleAuthentication from 'expo-apple-authentication';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { signInWithApple } from '../../lib/appleSignIn';
import { useAuth } from '../../lib/auth';
import { Screen } from '../../ui/Screen';
import { colors, space } from '../../ui/theme';
import { APP_ICON } from './appIcon';
import { EmailSignIn } from './EmailSignIn';

/**
 * Inside Expo Go, Apple would issue the token for Expo Go's own app ID, which our
 * Supabase project rejects, so only email sign-in is offered there.
 */
const appleAvailable = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

/** The app icon and name, then Sign in with Apple, or your email (which then asks for the code). */
export function SignInScreen() {
  const { setSuggestedName } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [codeStep, setCodeStep] = useState(false);

  async function onApple() {
    setError(null);
    const result = await signInWithApple();
    if (result.status === 'signed_in') setSuggestedName(result.suggestedName);
    if (result.status === 'failed') setError("Couldn't sign in with Apple. Please try again.");
  }

  return (
    <Screen scroll>
      {codeStep ? null : (
        <View style={styles.hero}>
          <Image source={APP_ICON} style={styles.icon} accessibilityIgnoresInvertColors />
          <Text style={styles.name} accessibilityRole="header">
            Basement Poker
          </Text>
        </View>
      )}
      <View style={styles.options}>
        {appleAvailable && !codeStep ? (
          <>
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
              cornerRadius={12}
              style={styles.apple}
              onPress={onApple}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.or}>
              <View style={styles.line} />
              <Text style={styles.orText}>or</Text>
              <View style={styles.line} />
            </View>
          </>
        ) : null}
        <EmailSignIn onStep={(s) => setCodeStep(s === 'code')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.md, paddingTop: space.xl * 2, paddingBottom: space.xl },
  icon: { width: 112, height: 112, borderRadius: 26 },
  name: { color: colors.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.3 },
  options: { gap: space.md },
  apple: { height: 52, width: '100%' },
  error: { color: colors.danger, textAlign: 'center' },
  or: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  orText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
