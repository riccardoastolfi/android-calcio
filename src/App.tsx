import { useEffect, lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useSettingsStore } from "./store/settingsStore";
import i18n, { changeAppLanguage } from "./i18n";
import InstallPrompt from "./components/InstallPrompt";
import AppErrorBoundary from "./components/AppErrorBoundary";
import SplashScreen from "./components/SplashScreen";
import "./App.css";

const Settings = lazy(() => import("./pages/Settings"));
const SerieASeason = lazy(() => import("./pages/SerieASeason"));
const Instructions = lazy(() => import("./pages/Instructions"));

function LazyFallback() {
  return (
    <div className="min-h-screen bg-gray-100 dark:bg-navy-900 flex items-center justify-center">
      <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

const SCALE_MAP: Record<string, string> = {
  small: "14px",
  normal: "16px",
  large: "18px",
  xlarge: "20px",
};

function App() {
  const { settings, loaded, loadSettings } = useSettingsStore();

  useEffect(() => {
    if (!loaded) loadSettings();
  }, [loaded, loadSettings]);

  useEffect(() => {
    const size = SCALE_MAP[settings.ui_scale] || "16px";
    document.documentElement.style.fontSize = size;
  }, [settings.ui_scale]);

  useEffect(() => {
    document.documentElement.classList.toggle(
      "high-contrast",
      settings.high_contrast,
    );
  }, [settings.high_contrast]);

  // Apply saved language from settings once loaded.
  useEffect(() => {
    if (loaded && settings.language) {
      document.documentElement.lang = settings.language;
      if (settings.language !== i18n.language) {
        void changeAppLanguage(settings.language);
      }
    }
  }, [loaded, settings.language]);

  return (
    <BrowserRouter>
      <AppErrorBoundary>
        <SplashScreen />
        <Suspense fallback={<LazyFallback />}>
          <Routes>
            <Route path="/" element={<SerieASeason />} />
            <Route path="/serie-a" element={<SerieASeason />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/guida" element={<Instructions />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <InstallPrompt />
      </AppErrorBoundary>
    </BrowserRouter>
  );
}

export default App;
