import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { cleanCode, EMAIL_CODE_LENGTH, sendEmailCode, verifyEmailCode } from '../../lib/emailSignIn';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { APP_ICON } from './appIcon';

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
 * Two steps: type your email and get a 6-digit code, then type the code into six boxes (like an
 * invite code). The last digit signs you in. The first time an email is used, an account is made.
 */
export function EmailSignIn({ onStep }: { onStep?: (step: 'email' | 'code') => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStepState] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  function setStep(s: 'email' | 'code') {
    setStepState(s);
    onStep?.(s);
  }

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
    return result;
  }

  async function checkCode(value = code) {
    if (value.length !== EMAIL_CODE_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    const result = await verifyEmailCode(email, value);
    setBusy(false);
    // On success the auth listener notices the new session and the app moves on.
    if (result !== 'signed_in') setError(verifyErrors[result]);
  }

  if (step === 'email') {
    return (
      <View style={styles.wrap}>
        <TextField
          label="Email"
          variant="inline"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="send"
          onSubmitEditing={() => void sendCode()}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title="Email me a code" onPress={() => void sendCode()} busy={busy} disabled={!email.trim()} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.nav}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Use a different email"
          onPress={() => {
            setError(null);
            setResent(false);
            setStep('email');
          }}
          hitSlop={10}
          style={styles.navSide}
        >
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Text style={styles.navTitle} accessibilityRole="header">
          Enter code
        </Text>
        <View style={styles.navSide} />
      </View>
      <View style={styles.center}>
        <Image source={APP_ICON} style={styles.icon} accessibilityIgnoresInvertColors />
        <View style={styles.pill}>
          <Text style={styles.pillText} numberOfLines={1}>{`✉️ ${email.trim()}`}</Text>
        </View>
      </View>
      <View style={styles.boxes}>
        {Array.from({ length: EMAIL_CODE_LENGTH }, (_, i) => (
          <View key={i} style={[styles.box, i === code.length && styles.boxOn]}>
            <Text style={styles.boxText}>{code[i] ?? ''}</Text>
          </View>
        ))}
        <TextInput
          accessibilityLabel="Code"
          value={code}
          onChangeText={(t) => {
            const c = cleanCode(t);
            setCode(c);
            setError(null);
            if (c.length === EMAIL_CODE_LENGTH) void checkCode(c);
          }}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={EMAIL_CODE_LENGTH}
          autoFocus
          caretHidden
          style={styles.hiddenInput}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button title="Sign in" onPress={() => void checkCode()} busy={busy} disabled={code.length !== EMAIL_CODE_LENGTH} />
      <Pressable
        accessibilityRole="button"
        onPress={async () => {
          if ((await sendCode()) === 'sent') setResent(true);
        }}
        hitSlop={8}
        style={styles.resend}
      >
        <Text style={styles.resendText}>{resent ? 'New code sent' : 'Send a new code'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  error: { color: colors.danger, fontSize: 14, textAlign: 'center' },
  nav: { flexDirection: 'row', alignItems: 'center', paddingTop: space.sm },
  navSide: { width: 80 },
  back: { color: colors.accent, fontSize: 16, fontWeight: '600' },
  navTitle: { flex: 1, textAlign: 'center', color: colors.text, fontSize: 16, fontWeight: '700' },
  center: { alignItems: 'center', gap: space.lg, paddingVertical: space.lg },
  icon: { width: 72, height: 72, borderRadius: 18 },
  pill: { maxWidth: '100%', paddingHorizontal: space.md - 4, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  pillText: { color: colors.text, fontSize: 16, fontWeight: '700' },
  boxes: { flexDirection: 'row', gap: space.sm },
  box: {
    flex: 1,
    height: 62,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { borderColor: colors.accent },
  boxText: { color: colors.text, fontSize: 27, fontWeight: '800' },
  hiddenInput: { ...StyleSheet.absoluteFill, opacity: 0.02, color: 'transparent' },
  resend: { alignItems: 'center', paddingVertical: space.sm },
  resendText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
});
