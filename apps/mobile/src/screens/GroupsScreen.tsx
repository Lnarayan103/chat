import React, { useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useMobile } from "../services/MobileContext";
import { colors } from "../theme";
import type { RootStackParamList } from "../navigation/RootNavigator";

export function GroupsScreen() {
  const { groups, refreshAll } = useMobile();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [refreshing, setRefreshing] = useState(false);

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
      <FlatList
        data={groups}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
        ListEmptyComponent={
          <Text style={styles.empty}>
            No MLS encrypted groups yet. Group creation and TreeKEM commits on Android activate in
            Phase 11D alongside persistent SQLCipher + Hermes WebCrypto.
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() =>
              navigation.navigate("Conversation", {
                kind: "group",
                id: item.id,
                title: item.name
              })
            }
          >
            <View style={styles.rowTop}>
              <Text style={styles.rowTitle}>{item.name}</Text>
              <Text style={styles.badge}>MLS e{item.currentEpoch}</Text>
            </View>
            <Text style={styles.rowSub}>
              {item.ciphersuite} · {item.lastMessageSeq} envelopes
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgApp },
  row: {
    backgroundColor: colors.bgPanel,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowTitle: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
  badge: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.accent,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999
  },
  rowSub: { fontSize: 12, color: colors.textSecondary, marginTop: 4 },
  empty: { padding: 28, textAlign: "center", color: colors.textMuted, fontSize: 13, lineHeight: 20 }
});
