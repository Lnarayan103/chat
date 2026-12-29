import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { useMobile } from "../services/MobileContext";
import { colors } from "../theme";

export function AuthScreen() {
  const { serverUrl, login, register } = useMobile();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [urlInput, setUrlInput] = useState(serverUrl);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [deviceName, setDeviceName] = useState("Android Phone");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        await login(username, password, deviceName, urlInput);
      } else {
        await register({
          username,
          displayName,
          email: email || undefined,
          password,
          deviceName,
          urlOverride: urlInput
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <Text style={styles.brandTitle}>Narayan Chat</Text>
          <Text style={styles.brandSub}>Self-hosted Android client · Phase 11C Foundation</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.tabs}>
            <Pressable
              style={[styles.tab, mode === "login" && styles.tabActive]}
              onPress={() => {
                setMode("login");
                setError(null);
              }}
            >
              <Text style={[styles.tabText, mode === "login" && styles.tabTextActive]}>Sign in</Text>
            </Pressable>
            <Pressable
              style={[styles.tab, mode === "register" && styles.tabActive]}
              onPress={() => {
                setMode("register");
                setError(null);
              }}
            >
              <Text style={[styles.tabText, mode === "register" && styles.tabTextActive]}>
                Create account
              </Text>
            </Pressable>
          </View>

          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Text style={styles.label}>Self-hosted Server URL</Text>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="http://10.0.2.2:5000"
            value={urlInput}
            onChangeText={setUrlInput}
          />

          <Text style={styles.label}>Username</Text>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="e.g. narayan"
            value={username}
            onChangeText={setUsername}
          />

          {mode === "register" && (
            <>
              <Text style={styles.label}>Display Name</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Narayan"
                value={displayName}
                onChangeText={setDisplayName}
              />
              <Text style={styles.label}>Email (optional)</Text>
              <TextInput
                style={styles.input}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="you@example.com"
                value={email}
                onChangeText={setEmail}
              />
            </>
          )}

          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            placeholder={mode === "register" ? "At least 10 characters" : "Enter password"}
            value={password}
            onChangeText={setPassword}
          />

          <Text style={styles.label}>Device Label</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Pixel 8"
            value={deviceName}
            onChangeText={setDeviceName}
          />

          <Pressable
            style={[styles.button, busy && styles.buttonDisabled]}
            disabled={busy}
            onPress={() => void handleSubmit()}
          >
            {busy ? (
              <ActivityIndicator color={colors.accentInk} />
            ) : (
              <Text style={styles.buttonText}>
                {mode === "login" ? "Sign in" : "Create account"}
              </Text>
            )}
          </Pressable>

          <Text style={styles.note}>
            Session tokens are stored in hardware-backed Android Keystore via expo-secure-store
            (backup disabled). Persistent Signal/MLS E2EE key storage (SQLCipher + Hermes
            WebCrypto) arrives in Phase 11D — no mock encryption is enabled.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgApp },
  scroll: { padding: 20, justifyContent: "center", flexGrow: 1 },
  brand: { marginBottom: 20, alignItems: "center" },
  brandTitle: { fontSize: 26, fontWeight: "700", color: colors.accent },
  brandSub: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  card: {
    backgroundColor: colors.bgPanel,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: colors.bgSubtle,
    borderRadius: 8,
    padding: 4,
    marginBottom: 16
  },
  tab: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: 6 },
  tabActive: { backgroundColor: colors.bgPanel },
  tabText: { fontSize: 13, fontWeight: "600", color: colors.textSecondary },
  tabTextActive: { color: colors.textPrimary },
  label: { fontSize: 12, fontWeight: "600", color: colors.textSecondary, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    backgroundColor: colors.bgPanel,
    color: colors.textPrimary
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 6
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: colors.accentInk, fontWeight: "700", fontSize: 14 },
  errorBox: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 8,
    padding: 10,
    marginBottom: 12
  },
  errorText: { color: colors.danger, fontSize: 13 },
  note: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 14,
    lineHeight: 16,
    textAlign: "center"
  }
});
