import React from "react";
import { ChatPane } from "./components/ChatPane";
import { DevicesView } from "./components/DevicesView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PrivacyView } from "./components/PrivacyView";
import { Sidebar } from "./components/Sidebar";
import { AuthPage } from "./pages/AuthPage";
import { AppProvider, useApp } from "./store/AppContext";

function WorkspaceShell() {
  const { session, activeTab, selectedThread } = useApp();

  if (!session) {
    return <AuthPage />;
  }

  const showMobileDetail =
    activeTab === "privacy" || activeTab === "devices" || selectedThread !== null;

  return (
    <div className={`app-shell ${showMobileDetail ? "mobile-detail" : ""}`}>
      <Sidebar />
      {activeTab === "privacy" ? (
        <PrivacyView />
      ) : activeTab === "devices" ? (
        <DevicesView />
      ) : (
        <ChatPane />
      )}
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <WorkspaceShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
