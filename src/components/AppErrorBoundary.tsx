import { Component, type ErrorInfo, type ReactNode } from "react";

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches unexpected render errors so the app never stays on a blank screen:
 * shows the error text and a button to reload the app.
 */
export default class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[android-calcio] Unexpected UI error:", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          background: "#142a0d",
          color: "#eef4df",
          fontFamily: "Tahoma, Verdana, sans-serif",
        }}
      >
        <div
          style={{
            maxWidth: 520,
            width: "100%",
            background: "rgba(14, 36, 12, 0.85)",
            border: "2px solid #9ab27c",
            borderRadius: 10,
            padding: 18,
            textAlign: "center",
          }}
        >
          <h1 style={{ fontSize: 18, margin: "0 0 8px", color: "#ffe36a" }}>
            Qualcosa è andato storto
          </h1>
          <p style={{ fontSize: 13, margin: "0 0 10px" }}>
            La carriera è salvata sul dispositivo. Ricarica l'app per continuare.
            Se il problema resta, copia il testo qui sotto e invialo.
          </p>
          <pre
            style={{
              fontSize: 11,
              textAlign: "left",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              background: "rgba(0, 0, 0, 0.35)",
              borderRadius: 6,
              padding: 8,
              margin: "0 0 12px",
              maxHeight: 160,
              overflow: "auto",
            }}
          >
            {error.name}: {error.message}
          </pre>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: "8px 16px",
                borderRadius: 6,
                border: "1px solid #6f550b",
                background: "linear-gradient(180deg, #ffe98b, #d4aa2d)",
                color: "#2b2003",
                fontWeight: 700,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              Ricarica l'app
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
              }}
              style={{
                padding: "8px 16px",
                borderRadius: 6,
                border: "1px solid #9ab27c",
                background: "transparent",
                color: "#eef4df",
                fontWeight: 700,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              Riprova
            </button>
          </div>
        </div>
      </div>
    );
  }
}
