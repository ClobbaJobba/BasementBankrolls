import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { cleanCode, EMAIL_CODE_LENGTH, sendEmailCode, verifyEmailCode } from '../../lib/emailSignIn';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { Body } from '../../ui/Title';
import { space } from '../../ui/theme';

const sendErrors = {
  invalid_email: 'Enter a valid email address.',
  too_many: 'Too many codes sent. Wait a few minutes and try again.',
  failed: "Couldn't send the code. Check your connection and try again.",
} as const;

const verifyErrors = {
  wrong_code: "That code didn't work. Check the email or send a new one.",
  failed: "Couldn't check the code. Check your connection and try again.",
} as const;

/**
 * Two steps: type your email and get a 6-digit code, then type the code.
 * The first time an email is used, an account is made for it.
 */
export function EmailSignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setBusy(true);
    setError(null);
    const result = await sendEmailCode(email);
    setBusy(false);
    if (result === 'sent') {
      setCode('');
      setStep('code');
    } else {
      setError(sendErrors[result]);
    }
  }

  async function checkCode() {
    setBusy(true);
    setError(null);
    const result = await verifyEmailCode(email, code);
    setBusy(false);
    // On success the auth listener notices the new session and the app moves on.
    if (result !== 'signed_in') setError(verifyErrors[result]);
  }

  if (step === 'email') {
    return (
      <View style={styles.wrap}>
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={error}
          placeholder="you@example.com"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={sendCode}
        />
        <Button title="Email me a code" onPress={sendCode} busy={busy} disabled={!email.trim()} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Body muted>{`We sent a ${EMAIL_CODE_LENGTH}-digit code to ${email.trim()}.`}</Body>
      <TextField
        label="Code"
        value={code}
        onChangeText={(t) => setCode(cleanCode(t))}
        error={error}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={EMAIL_CODE_LENGTH}
        onSubmitEditing={checkCode}
      />
      <Button title="Sign in" onPress={checkCode} busy={busy} disabled={code.length !== EMAIL_CODE_LENGTH} />
      <Button
        title="Use a different email"
        variant="secondary"
        onPress={() => {
          setError(null);
          setStep('email');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
});
