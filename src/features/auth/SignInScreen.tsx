import * as AppleAuthentication from 'expo-apple-authentication';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { signInWithApple } from '../../lib/appleSignIn';
import { useAuth } from '../../lib/auth';
import { Screen } from '../../ui/Screen';
import { colors, space } from '../../ui/theme';
import { Body, Title } from '../../ui/Title';
import { EmailSignIn } from './EmailSignIn';

/**
 * Inside Expo Go, Apple would issue the token for Expo Go's own app ID, which our
 * Supabase project rejects, so only email sign-in is offered there.
 */
const appleAvailable = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

export function SignInScreen() {
  const { setSuggestedName } = useAuth();
  const [error, setError] = useState<string | null>(null);

  async function onApple() {
    setError(null);
    const result = await signInWithApple();
    if (result.status === 'signed_in') setSuggestedName(result.suggestedName);
    if (result.status === 'failed') setError("Couldn't sign in with Apple. Please try again.");
  }

  return (
    <Screen scroll>
      <View style={styles.hero}>
        <Title>Basement Bankrolls</Title>
        <Body muted>Track your home game: buy-ins, flips, leaderboards and bankroll.</Body>
      </View>
      <View style={styles.options}>
        {appleAvailable ? (
          <>
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
              cornerRadius={12}
              style={styles.apple}
              onPress={onApple}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Text style={styles.or}>or</Text>
          </>
        ) : null}
        <EmailSignIn />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { paddingTop: space.xl * 2, paddingBottom: space.xl, gap: space.sm },
  options: { gap: space.md },
  apple: { height: 52, width: '100%' },
  error: { color: colors.danger, textAlign: 'center' },
  or: { color: colors.muted, textAlign: 'center' },
});
