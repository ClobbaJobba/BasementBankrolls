import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { colors, radius, space } from '../../ui/theme';
import { chipColor, chipTotal, MAX_CHIP_COUNT, type ChipCounts, type PokerChip } from './chips';

/** What the chip counter hands back: the chips' value, a wish to type an amount, or nothing. */
export type ChipCountResult = { kind: 'cents'; cents: number; counts: ChipCounts } | { kind: 'manual' } | null;

export interface ChipCountRequest {
  title: string;
  message?: string;
  chips: PokerChip[];
  /** Counts to start from (a buy-in starts from the standard stack). */
  initial?: ChipCounts;
  /** The main button, given the total, e.g. (t) => `Buy in ${t}`. */
  confirmLabel(total: string): string;
  currency: string;
  /** True when no chips is a real answer, like a player who busted cashing out $0. */
  allowZero?: boolean;
  /** Cash-outs: how many of each colour are still in the pot, shown on each row. */
  available?: ChipCounts;
}

const clamp = (n: number) => Math.max(0, Math.min(MAX_CHIP_COUNT, Math.floor(n)));

interface SheetProps extends ChipCountRequest {
  visible: boolean;
  onFinish(result: ChipCountResult): void;
  /** iPhone only: the sheet has finished closing. */
  onDismiss?(): void;
}

/**
 * A sheet listing each chip colour with its value and a count to fill in (type it, or tap
 * − and +). The total updates as you go. "Type an amount instead" is there for odd cases,
 * like a player who left with chips that don't match the set.
 */
export function ChipCountSheet({
  visible,
  title,
  message,
  chips,
  initial,
  confirmLabel,
  currency,
  allowZero,
  available,
  onFinish,
  onDismiss,
}: SheetProps) {
  // Every colour gets a number, so what's sent says exactly how many of each.
  const [counts, setCounts] = useState<ChipCounts>(() => ({ ...Object.fromEntries(chips.map((c) => [c.color, 0])), ...initial }));
  // Bumped when − or + changes a count, so the text box shows the new number.
  const [version, setVersion] = useState(0);
  const total = chipTotal(chips, counts);
  const money = (c: number) => formatMoney(c, currency);

  const setCount = (color: string, n: number, fromStepper: boolean) => {
    setCounts((c) => ({ ...c, [color]: clamp(n) }));
    if (fromStepper) setVersion((v) => v + 1);
  };
  /** Every colour back to 0, so a custom pile can be counted up from nothing. */
  const zeroAll = () => {
    setCounts(Object.fromEntries(chips.map((c) => [c.color, 0])));
    setVersion((v) => v + 1);
  };
  const anyChips = chips.some((c) => (counts[c.color] ?? 0) > 0);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => onFinish(null)} onDismiss={onDismiss}>
      <View style={styles.sheet}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <View style={styles.toolbar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Zero all chips"
              accessibilityState={{ disabled: !anyChips }}
              disabled={!anyChips}
              onPress={zeroAll}
              hitSlop={8}
              style={({ pressed }) => [styles.zero, !anyChips && styles.disabled, pressed && styles.pressed]}
            >
              <Text style={styles.zeroText}>Zero all</Text>
            </Pressable>
          </View>
          {chips.map((chip) => {
            const c = chipColor(chip.color);
            const n = counts[chip.color] ?? 0;
            const left = available ? (available[chip.color] ?? 0) : null;
            return (
              <View key={chip.color} style={styles.row}>
                <View style={[styles.swatch, { backgroundColor: c.hex }]} />
                <View style={styles.rowText}>
                  <Text style={styles.chipName}>{c.label}</Text>
                  <Text style={styles.chipValue}>{`${money(chip.valueCents)} each · ${money(chip.valueCents * n)}`}</Text>
                  {left !== null ? (
                    <Text style={[styles.chipValue, n > left && styles.over]}>
                      {n > left ? `Only ${Math.max(0, left)} in the pot` : `${left} in the pot`}
                    </Text>
                  ) : null}
                </View>
                <Stepper label={`Fewer ${c.label.toLowerCase()}`} onPress={() => setCount(chip.color, n - 1, true)}>
                  −
                </Stepper>
                <TextInput
                  key={`${chip.color}-${version}`}
                  defaultValue={String(n)}
                  onChangeText={(t) => setCount(chip.color, Number(t.replace(/\D/g, '')) || 0, false)}
                  keyboardType="number-pad"
                  selectTextOnFocus
                  accessibilityLabel={`${c.label} chips`}
                  style={styles.count}
                />
                <Stepper label={`More ${c.label.toLowerCase()}`} onPress={() => setCount(chip.color, n + 1, true)}>
                  +
                </Stepper>
              </View>
            );
          })}
          <Text style={styles.total} accessibilityLiveRegion="polite">{`Total ${money(total)}`}</Text>
          <Button
            title={confirmLabel(money(total))}
            disabled={allowZero ? total < 0 : total <= 0}
            onPress={() => onFinish({ kind: 'cents', cents: total, counts })}
          />
          <Button title="Type an amount instead" variant="secondary" onPress={() => onFinish({ kind: 'manual' })} />
          <Button title="Cancel" variant="secondary" onPress={() => onFinish(null)} />
        </ScrollView>
      </View>
    </Modal>
  );
}

function Stepper({ label, onPress, children }: { label: string; onPress(): void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.stepper, pressed && styles.pressed]}
    >
      <Text style={styles.stepperText}>{children}</Text>
    </Pressable>
  );
}

/**
 * The chip counter as a promise, like promptMoney: render `sheet` somewhere, then
 * `await count(request)`. On iPhone the answer comes once the sheet has fully closed
 * (Modal's onDismiss), so an alert shown straight after, like the cash-out
 * confirmation, isn't lost behind the closing sheet.
 */
export function useChipCount(): { sheet: ReactNode; count(request: ChipCountRequest): Promise<ChipCountResult> } {
  const [open, setOpen] = useState<{ request: ChipCountRequest; key: number } | null>(null);
  const [visible, setVisible] = useState(false);
  const pending = useRef<{ resolve(r: ChipCountResult): void; result: ChipCountResult } | null>(null);

  const settle = useCallback(() => {
    const p = pending.current;
    pending.current = null;
    setOpen(null);
    p?.resolve(p.result);
    // (A second call, from the backup timer or onDismiss, finds nothing pending.)
  }, []);

  const count = useCallback(
    (request: ChipCountRequest) =>
      new Promise<ChipCountResult>((resolve) => {
        pending.current?.resolve(null);
        pending.current = { resolve, result: null };
        setOpen((o) => ({ request, key: (o?.key ?? 0) + 1 }));
        setVisible(true);
      }),
    [],
  );

  const finish = (result: ChipCountResult) => {
    if (pending.current) pending.current.result = result;
    setVisible(false);
    if (Platform.OS !== 'ios') settle();
  };

  // Backup in case onDismiss never comes (it can be skipped for a page sheet): settle once
  // the slide-down animation is surely over.
  const closing = open !== null && !visible;
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(settle, 600);
    return () => clearTimeout(timer);
  }, [closing, settle]);

  return {
    count,
    sheet: open ? (
      <ChipCountSheet key={open.key} {...open.request} visible={visible} onFinish={finish} onDismiss={settle} />
    ) : null,
  };
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm },
  message: { color: colors.muted, fontSize: 15 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.sm,
  },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 3, borderColor: colors.border, borderStyle: 'dashed' },
  rowText: { flex: 1 },
  chipName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  chipValue: { color: colors.muted, fontSize: 13, fontVariant: ['tabular-nums'] },
  stepper: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperText: { color: colors.accent, fontSize: 20, fontWeight: '700' },
  count: {
    minWidth: 52,
    textAlign: 'center',
    color: colors.text,
    fontSize: 17,
    fontVariant: ['tabular-nums'],
    paddingVertical: space.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  total: { color: colors.accent, fontSize: 20, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  toolbar: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: -space.xs },
  zero: {
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  zeroText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  over: { color: colors.loss, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
