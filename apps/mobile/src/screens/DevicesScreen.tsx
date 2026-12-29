import React, { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import type { CryptoSelfTestResult } from "@narayan-chat/crypto";
import { runHermesCryptoSelfTest } from "../crypto/hermesPolyfill";
import { useMobile } from "../services/MobileContext";
import { colors } from "../theme";

export function DevicesScreen() {
  const { cryptoStatus, linkedDevices, securityEvents, revokeDevice, refreshAll } = useMobile();
  const [refreshing, setRefreshing] = useState(false);
  const [liveSelfTest, setLiveSelfTest] = useState<CryptoSelfTestResult | null>(null);
  const [testingCrypto, setTestingCrypto] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const onRunSelfTest = async () => {
    setTestingCrypto(true);
    try {
      const res = await runHermesCryptoSelfTest();
      setLiveSelfTest(res);
    } finally {
      setTestingCrypto(false);
    }
  };

  const activeTest = liveSelfTest ?? cryptoStatus.selfTest;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
    >
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Local E2EE Storage (Phase 11F Diagnostics)</Text>
        <Text style={styles.label}>
          {cryptoStatus.ready
            ? `Active · SQLCipher ${cryptoStatus.sqlCipherVersion ?? "enabled"}`
            : `Locked (${cryptoStatus.errorCode ?? "INITIALIZING"})`}
        </Text>
        <Text style={styles.meta}>
          cipher_provider: {cryptoStatus.sqlCipherProvider ?? "unavailable"} · cipher_version:{" "}
          {cryptoStatus.sqlCipherVersion ?? "unavailable"}
        </Text>
        <Text style={styles.meta}>
          MLS crypto provider: {cryptoStatus.mlsProvider ?? "pending"} · Hardware-backed Keystore
          guaranteed: {cryptoStatus.keystore.hardwareBackedGuaranteed ? "Yes" : "No (device-dependent)"}
        </Text>
        <Text style={styles.meta}>{cryptoStatus.keystore.note}</Text>
        {activeTest && (
          <View style={{ marginTop: 8 }}>
            <Text style={styles.meta}>
              Hermes self-test: {activeTest.ok ? "PASS (5/5)" : "FAIL"} · subtle:{" "}
              {activeTest.runtime.hasWebCryptoSubtle ? "present" : "absent (using noble)"}
            </Text>
            <Text style={styles.meta}>
              csprng: {activeTest.checks.csprng ? "OK" : "FAIL"} · sha256:{" "}
              {activeTest.checks.sha256 ? "OK" : "FAIL"} · aes256Gcm:{" "}
              {activeTest.checks.aes256Gcm ? "OK" : "FAIL"} · mls:{" "}
              {activeTest.checks.mlsCiphersuite ? "OK" : "FAIL"} · ed25519:{" "}
              {activeTest.checks.ed25519SignVerify ? "OK" : "FAIL"}
            </Text>
          </View>
        )}
        <Pressable
          style={[styles.revokeBtn, { alignSelf: "flex-start", marginTop: 10 }]}
          disabled={testingCrypto}
          onPress={() => void onRunSelfTest()}
        >
          <Text style={[styles.revokeText, { color: colors.accent }]}>
            {testingCrypto ? "Running…" : "Re-run E2EE Self-Test"}
          </Text>
        </Pressable>
        {cryptoStatus.errorMessage && (
          <Text style={styles.revoked}>{cryptoStatus.errorMessage}</Text>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Linked Devices ({linkedDevices.length})</Text>
        {linkedDevices.map((d) => (
          <View key={d.id} style={styles.row}>
            <View style={styles.rowBody}>
              <Text style={styles.label}>
                {d.deviceName} {d.isCurrentDevice ? "(This device)" : ""}
              </Text>
              <Text style={styles.meta}>
                {d.deviceType} · {d.hasSignalKeys ? "Signal keys active" : "No Signal keys"} ·{" "}
                {d.activeSessionsCount} session{d.activeSessionsCount === 1 ? "" : "s"}
              </Text>
              {d.unknownDeviceWarning && (
                <Text style={styles.warn}>Unknown new device alert</Text>
              )}
              {d.revoked && <Text style={styles.revoked}>Revoked</Text>}
            </View>
            {!d.revoked && (
              <Pressable style={styles.revokeBtn} onPress={() => void revokeDevice(d.deviceId)}>
                <Text style={styles.revokeText}>
                  {d.isCurrentDevice ? "Revoke" : "Logout"}
                </Text>
              </Pressable>
            )}
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Security Event History ({securityEvents.length})</Text>
        {securityEvents.length === 0 ? (
          <Text style={styles.meta}>No security events recorded.</Text>
        ) : (
          securityEvents.map((ev) => (
            <View key={ev.id} style={styles.eventRow}>
              <Text style={styles.label}>{ev.eventType.replaceAll("_", " ")}</Text>
              <Text style={styles.meta}>{new Date(ev.createdAt).toLocaleString()}</Text>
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 10
  },
  rowBody: { flex: 1 },
  label: { fontSize: 13.5, fontWeight: "600", color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  warn: { fontSize: 11.5, fontWeight: "600", color: colors.warn, marginTop: 3 },
  revoked: { fontSize: 11.5, fontWeight: "600", color: colors.danger, marginTop: 3 },
  revokeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong
  },
  revokeText: { fontSize: 12.5, fontWeight: "600", color: colors.danger },
  eventRow: {
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border
  }
});
