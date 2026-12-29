import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import type { RouteProp } from "@react-navigation/native";
import { useRoute } from "@react-navigation/native";
import { useMobile, type MobileMessageItem } from "../services/MobileContext";
import { colors } from "../theme";
import type { RootStackParamList } from "../navigation/RootNavigator";

export function ConversationScreen() {
  const route = useRoute<RouteProp<RootStackParamList, "Conversation">>();
  const {
    session,
    conversations,
    groups,
    messagesByThread,
    cryptoStatus,
    typingByConv,
    loadThreadMessages,
    sendPrivateText,
    sendGroupText,
    resetCorruptedStores
  } = useMobile();

  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<MobileMessageItem>>(null);

  const threadId = route.params.id;
  const kind = route.params.kind;
  const messages = messagesByThread[threadId] ?? [];
  const isTyping = kind === "private" ? Boolean(typingByConv[threadId]) : false;

  const peerUserId = useMemo(() => {
    if (kind !== "private" || !session) return null;
    const conv = conversations.find((c) => c.id === threadId);
    return conv?.participants.find((id) => id !== session.user.id) ?? null;
  }, [kind, conversations, threadId, session]);

  const groupRecord = useMemo(() => {
    if (kind !== "group") return null;
    return groups.find((g) => g.id === threadId) ?? null;
  }, [kind, groups, threadId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    loadThreadMessages(kind, threadId)
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load messages");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [kind, threadId, loadThreadMessages]);

  const handleSend = async () => {
    if (!cryptoStatus.ready || sending) return;
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    setError(null);
    try {
      if (kind === "private") {
        if (!peerUserId) throw new Error("Peer user ID not found for conversation");
        await sendPrivateText(threadId, peerUserId, text);
      } else {
        if (!groupRecord) throw new Error("MLS group metadata not found");
        await sendGroupText(groupRecord.id, groupRecord.mlsGroupId, text);
      }
      setDraft("");
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Encryption or send failed");
    } finally {
      setSending(false);
    }
  };

  const handleResetStores = () => {
    Alert.alert(
      "Reset Encrypted Storage",
      "If the Android Keystore key was lost or the SQLCipher database is corrupted, resetting will delete unreadable local keys and register a fresh device key bundle. Older messages encrypted to the lost key cannot be recovered.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset & Re-register",
          style: "destructive",
          onPress: () => {
            void resetCorruptedStores();
          }
        }
      ]
    );
  };

  const renderMessage = ({ item }: { item: MobileMessageItem }) => {
    const mine = item.senderId === session?.user.id;
    return (
      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
        {item.plaintext !== null ? (
          <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>{item.plaintext}</Text>
        ) : (
          <Text style={[styles.cipherText, mine && styles.bubbleTextMine]}>
            Encrypted message (unable to decrypt on this device)
          </Text>
        )}
        <Text style={[styles.bubbleMeta, mine && styles.bubbleMetaMine]}>
          {kind === "group" && item.epoch !== undefined ? `epoch ${item.epoch} · ` : ""}
          {new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </Text>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={90}
    >
      {!cryptoStatus.ready && (
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>
            E2EE Storage Locked ({cryptoStatus.errorCode ?? "INITIALIZING"})
          </Text>
          <Text style={styles.bannerText}>
            {cryptoStatus.errorMessage ??
              "Opening SQLCipher database and running Hermes cryptographic self-test. Plaintext or mock sending is strictly blocked."}
          </Text>
          {(cryptoStatus.errorCode === "LOCAL_STORE_KEY_LOST" ||
            cryptoStatus.errorCode === "SQLCIPHER_OPEN_FAILED") && (
            <Pressable style={styles.resetBtn} onPress={handleResetStores}>
              <Text style={styles.resetBtnText}>Reset Corrupted Local Store</Text>
            </Pressable>
          )}
        </View>
      )}

      {cryptoStatus.ready && (
        <View style={styles.readyBar}>
          <Text style={styles.readyBarText}>
            {kind === "private" ? "Signal 1:1" : "MLS Group"} · SQLCipher{" "}
            {cryptoStatus.sqlCipherVersion ?? "active"} ·{" "}
            {cryptoStatus.mlsProvider === "noble" ? "Hermes nobleCrypto" : "WebCrypto"}
          </Text>
        </View>
      )}

      {error && <Text style={styles.error}>{error}</Text>}

      {loading ? (
        <ActivityIndicator style={{ marginTop: 28 }} color={colors.accent} />
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <Text style={styles.empty}>
              No messages yet. End-to-end encrypted payloads only leave this device as ciphertext.
            </Text>
          }
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        />
      )}

      {isTyping && <Text style={styles.typing}>Typing…</Text>}

      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder={
            cryptoStatus.ready
              ? kind === "private"
                ? "Encrypted message…"
                : "Encrypted group message…"
              : "Locked until SQLCipher E2EE is ready"
          }
          placeholderTextColor={colors.textMuted}
          editable={cryptoStatus.ready && !sending}
          multiline
          maxLength={4000}
        />
        <Pressable
          style={[
            styles.sendBtn,
            (!cryptoStatus.ready || !draft.trim() || sending) && styles.sendBtnDisabled
          ]}
          disabled={!cryptoStatus.ready || !draft.trim() || sending}
          onPress={() => void handleSend()}
        >
          <Text style={styles.sendText}>{sending ? "…" : "Send"}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgApp },
  banner: {
    backgroundColor: colors.warnSoft,
    borderBottomWidth: 1,
    borderBottomColor: "#f2dfb7",
    padding: 12
  },
  bannerTitle: { fontSize: 13, fontWeight: "700", color: colors.warn, marginBottom: 3 },
  bannerText: { fontSize: 12, lineHeight: 17, color: colors.warn },
  resetBtn: {
    marginTop: 8,
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.danger
  },
  resetBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "600" },
  readyBar: {
    backgroundColor: colors.bgPanel,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: 6,
    paddingHorizontal: 14
  },
  readyBarText: { fontSize: 11.5, color: colors.accent, fontWeight: "600" },
  listContent: { padding: 14, gap: 8, flexGrow: 1 },
  bubble: {
    maxWidth: "82%",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border
  },
  bubbleMine: {
    alignSelf: "flex-end",
    backgroundColor: colors.accent,
    borderColor: colors.accent
  },
  bubbleOther: {
    alignSelf: "flex-start",
    backgroundColor: colors.bgPanel
  },
  bubbleText: { fontSize: 14.5, color: colors.textPrimary, lineHeight: 20 },
  bubbleTextMine: { color: "#ffffff" },
  cipherText: { fontSize: 12.5, fontStyle: "italic", color: colors.textMuted },
  bubbleMeta: { fontSize: 10.5, color: colors.textMuted, marginTop: 4, alignSelf: "flex-end" },
  bubbleMetaMine: { color: "rgba(255,255,255,0.8)" },
  typing: { fontSize: 12, color: colors.textSecondary, paddingHorizontal: 16, paddingBottom: 4 },
  empty: {
    textAlign: "center",
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 40,
    paddingHorizontal: 20
  },
  error: {
    color: colors.danger,
    backgroundColor: colors.bgPanel,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 12.5,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bgPanel
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.textPrimary,
    backgroundColor: colors.bgApp
  },
  sendBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 16,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center"
  },
  sendBtnDisabled: { opacity: 0.45 },
  sendText: { color: "#ffffff", fontWeight: "700", fontSize: 13.5 }
});
