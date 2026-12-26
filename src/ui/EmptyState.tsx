import { StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
import { colors, radius, space } from './theme';

export interface EmptyStateProps {
  /** One emoji above the title. */
  emoji: string;
  title: string;
  /** One line on why it's empty, or what will show up here. */
  text?: string;
  /** The one button that fixes it, if there is one. */
  action?: { title: string; onPress(): void };
}

/** A friendly card for a list with nothing in it yet: an emoji, a title, why, and one button. */
export function EmptyState({ emoji, title, text, action }: EmptyStateProps) {
  return (
    <View style={styles.card}>
      <Text style={styles.emoji} accessible={false}>
        {emoji}
      </Text>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {text ? <Text style={styles.text}>{text}</Text> : null}
      {action ? (
        <View style={styles.button}>
          <Button title={action.title} onPress={action.onPress} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.lg,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emoji: { fontSize: 44 },
  title: { color: colors.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  text: { color: colors.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  button: { alignSelf: 'stretch', marginTop: space.sm },
});
