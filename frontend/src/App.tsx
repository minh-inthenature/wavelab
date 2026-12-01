import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AppLayout } from './components/layout/AppLayout';
import { useBackendHealth } from './hooks/useBackendHealth';
import { AudioLabPage } from './pages/AudioLab/AudioLabPage';
import { DashboardPage } from './pages/Dashboard/DashboardPage';
import { LearningStudioPage } from './pages/LearningStudio/LearningStudioPage';
import { SettingsPage } from './pages/Settings/SettingsPage';

export function App() {
  const healthState = useBackendHealth();

  return (
    <BrowserRouter>
      <AppLayout healthState={healthState}>
        <ErrorBoundary>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/learning-studio" element={<LearningStudioPage />} />
            <Route
              path="/learning-studio/:submodule"
              element={<LearningStudioPage />}
            />
            <Route path="/audio-lab" element={<AudioLabPage />} />
            <Route
              path="/settings"
              element={<SettingsPage healthState={healthState} />}
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ErrorBoundary>
      </AppLayout>
    </BrowserRouter>
  );
}

export default App;
