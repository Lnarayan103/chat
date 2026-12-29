import React from "react";
import { ActivityIndicator, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { AuthScreen } from "../screens/AuthScreen";
import { CallsScreen } from "../screens/CallsScreen";
import { ChatsScreen } from "../screens/ChatsScreen";
import { ConversationScreen } from "../screens/ConversationScreen";
import { DevicesScreen } from "../screens/DevicesScreen";
import { GroupsScreen } from "../screens/GroupsScreen";
import { PrivacyScreen } from "../screens/PrivacyScreen";
import { useMobile } from "../services/MobileContext";
import { colors } from "../theme";

export type RootStackParamList = {
  MainTabs: undefined;
  Conversation: { kind: "private" | "group"; id: string; title: string };
};

export type MainTabParamList = {
  Chats: undefined;
  Groups: undefined;
  Calls: undefined;
  Privacy: undefined;
  Devices: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.bgPanel },
        headerTintColor: colors.textPrimary,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.bgPanel, borderTopColor: colors.border }
      }}
    >
      <Tab.Screen name="Chats" component={ChatsScreen} options={{ title: "Chats" }} />
      <Tab.Screen name="Groups" component={GroupsScreen} options={{ title: "Groups" }} />
      <Tab.Screen name="Calls" component={CallsScreen} options={{ title: "Calls" }} />
      <Tab.Screen name="Privacy" component={PrivacyScreen} options={{ title: "Privacy" }} />
      <Tab.Screen name="Devices" component={DevicesScreen} options={{ title: "Devices" }} />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const { booting, session } = useMobile();

  if (booting) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.bgApp }}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <NavigationContainer>
      {!session ? (
        <AuthScreen />
      ) : (
        <Stack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: colors.bgPanel },
            headerTintColor: colors.textPrimary
          }}
        >
          <Stack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false }} />
          <Stack.Screen
            name="Conversation"
            component={ConversationScreen}
            options={({ route }) => ({ title: route.params.title })}
          />
        </Stack.Navigator>
      )}
    </NavigationContainer>
  );
}
