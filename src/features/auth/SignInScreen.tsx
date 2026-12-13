import * as AppleAuthentication from 'expo-apple-authentication';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { signInWithApple } from '../../lib/appleSignIn';
import { useAuth } from '../../lib/auth';
import { Screen } from '../../ui/Screen';
import { colors, space } from '../../ui/theme';
import { Body, Title } from '../../ui/Title';

export function SignInScreen() {
  const { setSuggestedName } = useAuth();
  const [error, setError] = useState<string | null>(null);

  async function onPress() {
    setError(null);
    const result = await signInWithApple();
    if (result.status === 'signed_in') setSuggestedName(result.suggestedName);
    if (result.status === 'failed') setError("Couldn't sign in with Apple. Please try again.");
  }

  return (
    <Screen>
      <View style={styles.hero}>
        <Title>Basement Bankrolls</Title>
        <Body muted>Track your home game: buy-ins, flips, leaderboards and bankroll.</Body>
      </View>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={12}
        style={styles.apple}
        onPress={onPress}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, justifyContent: 'center', gap: space.sm },
  apple: { height: 52, width: '100%' },
  error: { color: colors.danger, textAlign: 'center' },
});
