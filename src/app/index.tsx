import { StyleSheet, Text, View } from 'react-native';

// Placeholder home screen for Task 1. Real screens arrive in later tasks.
export default function Home() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Basement Bankrolls</Text>
      <Text style={styles.subtitle}>Setup works. Features coming soon.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { fontSize: 28, fontWeight: '700' },
  subtitle: { fontSize: 16, opacity: 0.7 },
});
