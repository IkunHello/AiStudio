import React from 'react';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { GuardPage } from './pages/GuardPage';
import { ModelsPage } from './pages/ModelsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TasksPage } from './pages/TasksPage';
import { WorkbenchPage } from './pages/WorkbenchPage';
import { StudioProvider, useStudio } from './store/useStudioStore';

class StudioErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          className="flex min-h-screen items-center justify-center p-6"
          style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
        >
          <div className="surface-card max-w-md p-6 space-y-3 text-center">
            <h1 className="text-[17px] font-semibold">页面渲染异常</h1>
            <p className="font-mono-num text-[12px] break-all" style={{ color: 'var(--text-secondary)' }}>
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => {
                window.localStorage.removeItem('kun-ai-conn-v3');
                window.location.reload();
              }}
              className="btn-primary rounded-[10px] px-4 py-2 text-[12.5px] font-medium cursor-pointer"
            >
              重置连接并刷新
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const PageRouter: React.FC = () => {
  const { page } = useStudio();

  switch (page) {
    case 'dashboard':
      return <DashboardPage />;
    case 'workbench':
      return <WorkbenchPage />;
    case 'models':
      return <ModelsPage />;
    case 'tasks':
      return <TasksPage />;
    case 'guard':
      return <GuardPage />;
    case 'settings':
      return <SettingsPage />;
  }
};

export function App() {
  return (
    <StudioErrorBoundary>
      <StudioProvider>
        <AppShell>
          <PageRouter />
        </AppShell>
      </StudioProvider>
    </StudioErrorBoundary>
  );
}

export default App;
