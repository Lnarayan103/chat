import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "An unexpected error occurred."
    };
  }

  componentDidCatch(error: unknown): void {
    console.error("Web UI crashed:", error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
            background: "#f4f6f5",
            color: "#1a2421",
            fontFamily: "Inter, system-ui, sans-serif"
          }}
        >
          <div
            style={{
              maxWidth: "440px",
              width: "100%",
              background: "#fff",
              border: "1px solid #d5ddd9",
              borderRadius: "14px",
              padding: "24px",
              textAlign: "center"
            }}
          >
            <h2 style={{ margin: "0 0 8px", fontSize: "18px" }}>Something went wrong</h2>
            <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#52635d" }}>
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                background: "#0f6b52",
                color: "#fff",
                border: "none",
                borderRadius: "8px",
                padding: "10px 18px",
                fontWeight: 600,
                cursor: "pointer"
              }}
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
