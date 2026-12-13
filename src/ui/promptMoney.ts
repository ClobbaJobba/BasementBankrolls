import { Alert } from 'react-native';

import { parseMoney } from '../lib/money';

const problems = {
  empty: 'Enter an amount.',
  invalid: "That doesn't look like an amount.",
  negative: "Amounts can't be negative.",
  too_precise: 'Use at most two decimal places.',
} as const;

/**
 * Asks for an amount with the iPhone's built-in prompt and returns it in cents, or null if
 * cancelled. Keeps asking (with the problem explained) until the amount makes sense.
 */
export function promptMoney(title: string, message?: string, initialCents?: number): Promise<number | null> {
  return new Promise((resolve) => {
    const ask = (msg?: string, value?: string) =>
      Alert.prompt(
        title,
        msg,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
          {
            text: 'OK',
            onPress: (text?: string) => {
              const r = parseMoney(text ?? '');
              if (r.ok) resolve(r.cents);
              else ask(problems[r.error], text);
            },
          },
        ],
        'plain-text',
        value ?? (initialCents !== undefined ? (initialCents / 100).toFixed(2) : ''),
        'decimal-pad',
      );
    ask(message);
  });
}
