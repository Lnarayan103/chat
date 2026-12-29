import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import type { CallRecordDTO, TurnCredentialsResponse } from "@narayan-chat/shared";
import { useMobile } from "../services/MobileContext";
import { colors } from "../theme";

export function CallsScreen() {
  const { api } = useMobile();
  const [calls, setCalls] = useState<CallRecordDTO[]>([]);
  const [turnInfo, setTurnInfo] = useState<TurnCredentialsResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    setError(null);
    try {
      const [historyRes, turnRes] = await Promise.all([
        api.getCallHistory({ limit: 30 }),
        api.getTurnCredentials().catch(() => null)
      ]);
      setCalls(historyRes.calls);
      setTurnInfo(turnRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load call history");
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
    >
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Calling & TURN Relay Status</Text>
        <Text style={styles.meta}>
          TURN relay configured: {turnInfo?.turnConfigured ? "Yes (ephemeral REST auth)" : "No (STUN only)"}
        </Text>
        {turnInfo && (
          <Text style={styles.meta}>
            ICE servers: {turnInfo.iceServers.length} · TTL: {turnInfo.ttlSeconds}s · Policy:{" "}
            {turnInfo.transportPolicy}
          </Text>
        )}
        <Text style={styles.note}>
          Live Android microphone/camera streaming requires the native `react-native-webrtc` dev
          build plugin and FCM/ConnectionService push wiring for background incoming calls.
        </Text>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Call History ({calls.length})</Text>
        {calls.length === 0 ? (
          <Text style={styles.meta}>No calls recorded yet.</Text>
        ) : (
          calls.map((c) => (
            <View key={c.id} style={styles.row}>
              <Text style={styles.label}>
                {c.type.toUpperCase()} · {c.status}
              </Text>
              <Text style={styles.meta}>
                {new Date(c.createdAt).toLocaleString()}
                {c.durationSeconds > 0 ? ` · ${c.durationSeconds}s` : ""}
              </Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgApp },
  content: { padding: 14, gap: 14 },
  card: {
    backgroundColor: colors.bgPanel,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16
  },
  cardTitle: { fontSize: 15, fontWeight: "700", color: colors.textPrimary, marginBottom: 8 },
  row: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  label: { fontSize: 13.5, fontWeight: "600", color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  note: { fontSize: 11.5, color: colors.textMuted, marginTop: 8, lineHeight: 16 },
  error: { color: colors.danger, fontSize: 12.5, textAlign: "center" }
});
