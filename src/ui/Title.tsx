import { StyleSheet, Text } from 'react-native';

import { colors } from './theme';

export function Title({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" style={styles.title}>
      {children}
    </Text>
  );
}

export function Body({ children, muted }: { children: string; muted?: boolean }) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}

const styles = StyleSheet.create({
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  body: { fontSize: 16, color: colors.text, lineHeight: 22 },
  muted: { color: colors.muted },
});
