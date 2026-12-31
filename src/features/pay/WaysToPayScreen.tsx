import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { getPaymentAccounts, setPaymentAccounts, type PaymentAccounts } from '../../api/paymentAccounts';
import { toApiError } from '../../api/rpc';
import { useAuth } from '../../lib/auth';
import { showZelle } from '../../lib/zelle';
import { useAsync } from '../../lib/useAsync';
import { Card, SectionTitle } from '../../ui/Card';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { Body } from '../../ui/Title';

/** Ways to pay you (route /ways-to-pay, from Edit profile): your Venmo and Zelle, and who sees them. */
export function WaysToPayScreen() {
  const { profile } = useAuth();
  const myId = profile?.id;
  // Wrapped, because null means nothing is saved yet rather than still loading.
  const state = useAsync(async () => ({ saved: myId ? await getPaymentAccounts(myId) : null }), [myId]);

  if (state.data) return <WaysToPayForm saved={state.data.saved} />;
  return state.loading ? <Loading /> : <ErrorView onRetry={state.reload} />;
}

function WaysToPayForm({ saved }: { saved: PaymentAccounts | null }) {
  const was = { venmo: saved?.venmo ?? '', zelle: saved?.zelle ? showZelle(saved.zelle) : '' };
  const [venmo, setVenmo] = useState(was.venmo);
  const [zelle, setZelle] = useState(was.zelle);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const changed = venmo.trim() !== was.venmo || zelle.trim() !== was.zelle;

  async function save() {
    setBusy(true);
    setProblem(null);
    try {
      await setPaymentAccounts(venmo, zelle);
      router.back();
    } catch (e) {
      const { code } = toApiError(e);
      if (code === 'invalid_venmo' || code === 'invalid_zelle') setProblem(code);
      else Alert.alert("Couldn't save that", 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ headerRight: () => <HeaderTextButton title="Save" bold busy={busy} disabled={!changed} onPress={() => void save()} /> }} />
      <TextField
        label="Venmo"
        placeholder="Your Venmo username"
        value={venmo}
        onChangeText={(t) => {
          setVenmo(t);
          setProblem(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={40}
        returnKeyType="done"
        error={problem === 'invalid_venmo' ? 'Venmo usernames only have letters, numbers, - and _.' : null}
        hint="The one after the @ on your Venmo profile."
      />
      <TextField
        label="Zelle"
        placeholder="Phone or email"
        value={zelle}
        onChangeText={(t) => {
          setZelle(t);
          setProblem(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        maxLength={254}
        returnKeyType="done"
        error={problem === 'invalid_zelle' ? 'Enter an email, or a US phone number with its area code.' : null}
        hint="The phone or email your bank uses for Zelle."
      />
      <SectionTitle>Who sees these</SectionTitle>
      <Card>
        <Body muted>They show on your profile to your friends, and to anyone you pay or who pays you in a game: the players while you’re the bank, the bank you’ve bought in with until a week after the game, whoever is taking the bank over from you or giving it to you, and anyone with a debt between you until it’s paid. Nobody else, even if your profile is public.</Body>
      </Card>
      <Body muted>Both are optional. Clear one and save to remove it. People pay you outside the app, which never moves money or opens your Venmo or bank account.</Body>
    </Screen>
  );
}
