import React from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RootNavigator } from "./navigation/RootNavigator";
import { MobileProvider } from "./services/MobileContext";

export default function App() {
  return (
    <SafeAreaProvider>
      <MobileProvider>
        <StatusBar style="dark" />
        <RootNavigator />
      </MobileProvider>
    </SafeAreaProvider>
  );
}
