import React, { useEffect, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useNavigation } from "@react-navigation/native";
import type { PublicUserDTO } from "@narayan-chat/shared";
import { useMobile } from "../services/MobileContext";
import { colors } from "../theme";
import type { RootStackParamList } from "../navigation/RootNavigator";

export function ChatsScreen() {
  const { api, session, connected, conversations, refreshAll, startPrivateChat, typingByConv } =
    useMobile();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PublicUserDTO[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!api || query.trim().length < 2) {
      setResults([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      api
        .searchUsers(query.trim())
        .then((res) => {
          if (!active) return;
          setResults(res.users.filter((u) => u.id !== session?.user.id));
        })
        .catch(() => {
          if (active) setResults([]);
        });
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, query, session?.user.id]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.statusBar}>
        <View style={[styles.dot, connected && styles.dotOnline]} />
        <Text style={styles.statusText}>
          {connected ? "Socket connected" : "Reconnecting…"} · {session?.device.deviceId}
        </Text>
      </View>

      <TextInput
        style={styles.search}
        placeholder="Search username to start chat…"
        autoCapitalize="none"
        value={query}
        onChangeText={setQuery}
      />

      {results.length > 0 && (
        <View style={styles.searchBox}>
          <Text style={styles.sectionLabel}>Users</Text>
          {results.map((u) => (
            <Pressable
              key={u.id}
              style={styles.row}
              onPress={() => {
                void startPrivateChat(u.id).then((conv) => {
                  setQuery("");
                  navigation.navigate("Conversation", {
                    kind: "private",
                    id: conv.id,
                    title: u.displayName
                  });
                });
              }}
            >
              <Text style={styles.rowTitle}>{u.displayName}</Text>
              <Text style={styles.rowSub}>@{u.username}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <FlatList
        data={conversations}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
        ListEmptyComponent={
          <Text style={styles.empty}>
            No conversations yet. Search a username above to create a private conversation.
          </Text>
        }
        renderItem={({ item }) => {
          const peer = item.participantProfiles?.find((p) => p.id !== session?.user.id);
          const title = peer?.displayName || peer?.username || "Encrypted Chat";
          const typing = Boolean(typingByConv[item.id]);
          return (
            <Pressable
              style={styles.row}
              onPress={() =>
                navigation.navigate("Conversation", { kind: "private", id: item.id, title })
              }
            >
              <Text style={styles.rowTitle}>{title}</Text>
              <Text style={[styles.rowSub, typing && styles.typing]}>
                {typing ? "typing…" : `Signal 1:1 · ${item.lastMessageSeq} envelopes`}
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgApp },
  statusBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: colors.bgPanel,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.textMuted },
  dotOnline: { backgroundColor: "#17936e" },
  statusText: { fontSize: 12, color: colors.textSecondary },
  search: {
    margin: 12,
    borderRadius: 999,
    backgroundColor: colors.bgPanel,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 16,
    paddingVertical: 10,
    color: colors.textPrimary
  },
  searchBox: {
    marginHorizontal: 12,
    marginBottom: 8,
    backgroundColor: colors.bgPanel,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden"
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
    textTransform: "uppercase",
    paddingHorizontal: 14,
    paddingTop: 10
  },
  row: {
    backgroundColor: colors.bgPanel,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  rowTitle: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
  rowSub: { fontSize: 12.5, color: colors.textSecondary, marginTop: 3 },
  typing: { color: colors.accent, fontWeight: "600" },
  empty: { padding: 28, textAlign: "center", color: colors.textMuted, fontSize: 13 }
});
