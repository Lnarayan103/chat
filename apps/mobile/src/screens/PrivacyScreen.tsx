import React from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useMobile } from "../services/MobileContext";
import { colors } from "../theme";

export function PrivacyScreen() {
  const { session, privacySettings, blockedUsers, updatePrivacy, unblockUser, logout } = useMobile();

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Account</Text>
        <Text style={styles.sub}>
          {session?.user.displayName} (@{session?.user.username})
        </Text>
        <Text style={styles.mono}>{session?.device.deviceId}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Privacy Controls (Synced Live)</Text>

        <View style={styles.row}>
          <View style={styles.rowBody}>
            <Text style={styles.label}>Read receipts</Text>
            <Text style={styles.desc}>Disable to suppress read ticks both ways.</Text>
          </View>
          <Switch
            value={privacySettings?.readReceiptsEnabled ?? true}
            onValueChange={(v) => void updatePrivacy({ readReceiptsEnabled: v })}
            trackColor={{ true: colors.accent }}
          />
        </View>

        <View style={styles.row}>
          <View style={styles.rowBody}>
            <Text style={styles.label}>Typing indicators</Text>
            <Text style={styles.desc}>Enforced at Socket.IO server layer.</Text>
          </View>
          <Switch
            value={privacySettings?.typingIndicatorsEnabled ?? true}
            onValueChange={(v) => void updatePrivacy({ typingIndicatorsEnabled: v })}
            trackColor={{ true: colors.accent }}
          />
        </View>

        <View style={styles.row}>
          <View style={styles.rowBody}>
            <Text style={styles.label}>Unknown device alerts</Text>
            <Text style={styles.desc}>Alert on new device logins.</Text>
          </View>
          <Switch
            value={privacySettings?.unknownDeviceAlertEnabled ?? true}
            onValueChange={(v) => void updatePrivacy({ unknownDeviceAlertEnabled: v })}
            trackColor={{ true: colors.accent }}
          />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Blocked Users ({blockedUsers.length})</Text>
        {blockedUsers.length === 0 ? (
          <Text style={styles.desc}>No blocked users.</Text>
        ) : (
          blockedUsers.map((b) => (
            <View key={b.userId} style={styles.row}>
              <View style={styles.rowBody}>
                <Text style={styles.label}>{b.displayName}</Text>
                <Text style={styles.desc}>@{b.username}</Text>
              </View>
              <Pressable style={styles.btnSecondary} onPress={() => void unblockUser(b.userId)}>
                <Text style={styles.btnSecondaryText}>Unblock</Text>
              </Pressable>
            </View>
          ))
        )}
      </View>

      <Pressable style={styles.logoutBtn} onPress={() => void logout()}>
        <Text style={styles.logoutText}>Sign out of this device</Text>
      </Pressable>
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
  cardTitle: { fontSize: 15, fontWeight: "700", color: colors.textPrimary, marginBottom: 10 },
  sub: { fontSize: 14, color: colors.textPrimary, fontWeight: "600" },
  mono: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 12
  },
  rowBody: { flex: 1 },
  label: { fontSize: 14, fontWeight: "600", color: colors.textPrimary },
  desc: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  btnSecondary: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong
  },
  btnSecondaryText: { fontSize: 12.5, fontWeight: "600", color: colors.textPrimary },
  logoutBtn: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 4
  },
  logoutText: { color: colors.danger, fontWeight: "700", fontSize: 14 }
});
