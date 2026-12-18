import { StyleSheet, Text } from 'react-native';

import { colors } from './theme';

/** "Created by Alice", small and grey, under a preset or chip stack a friend made. Nothing for your own. */
export function CreatedByTag({ name }: { name: string | null }) {
  return name ? <Text style={styles.tag}>{`Created by ${name}`}</Text> : null;
}

const styles = StyleSheet.create({ tag: { color: colors.muted, fontSize: 13, fontStyle: 'italic' } });
