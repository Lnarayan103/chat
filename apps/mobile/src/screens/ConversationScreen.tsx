import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import type { RouteProp } from "@react-navigation/native";
import { useRoute } from "@react-navigation/native";
import { useMobile } from "../services/MobileContext";
import { colors } from "../theme";
import type { RootStackParamList } from "../navigation/RootNavigator";

export function ConversationScreen() {
  const route = useRoute<RouteProp<RootStackParamList, "Conversation">>();
  const { api } = useMobile();
  const [loading, setLoading] = useState(true);
  const [envelopeCount, setEnvelopeCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!api) return;
    let active = true;
    setLoading(true);
    const load =
      route.params.kind === "private"
        ? api.listMessages(route.params.id, { limit: 50 }).then((r) => r.messages.length)
        : api.listGroupMessages(route.params.id, { limit: 50 }).then((r) => r.messages.length);

    load
      .then((count) => {
        if (active) setEnvelopeCount(count);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to fetch envelopes");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, route.params.id, route.params.kind]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.banner}>
        <Text style={styles.bannerTitle}>Phase 11D E2EE Persistence Required</Text>
        <Text style={styles.bannerText}>
          This Android foundation connects securely to the live API and Socket.IO gateway, but
          refuses to send plaintext or use temporary in-memory keys. Real Signal Protocol + MLS
          message encryption/decryption unlocks in Phase 11D once encrypted SQLCipher +
          expo-secure-store + Hermes WebCrypto are wired.
        </Text>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 24 }} color={colors.accent} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Server Ciphertext Status</Text>
          <Text style={styles.cardSub}>
            Thread type: {route.params.kind === "private" ? "Signal 1:1" : "RFC 9420 MLS Group"}
          </Text>
          <Text style={styles.cardSub}>
            Encrypted envelopes stored on server: {envelopeCount}
          </Text>
          <Text style={styles.note}>
            Ciphertexts are intentionally kept opaque until local encrypted key persistence is
            active on this device.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgApp },
  content: { padding: 16, gap: 14 },
  banner: {
    backgroundColor: colors.warnSoft,
    borderWidth: 1,
    borderColor: "#f2dfb7",
    borderRadius: 12,
    padding: 14
  },
  bannerTitle: { fontSize: 13.5, fontWeight: "700", color: colors.warn, marginBottom: 4 },
  bannerText: { fontSize: 12.5, lineHeight: 18, color: colors.warn },
  card: {
    backgroundColor: colors.bgPanel,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16
  },
  cardTitle: { fontSize: 15, fontWeight: "700", color: colors.textPrimary, marginBottom: 8 },
  cardSub: { fontSize: 13, color: colors.textSecondary, marginBottom: 4 },
  note: { fontSize: 12, color: colors.textMuted, marginTop: 8, lineHeight: 17 },
  error: { color: colors.danger, textAlign: "center", marginTop: 20 }
});
