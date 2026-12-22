import React from 'react';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { GuardPage } from './pages/GuardPage';
import { ModelsPage } from './pages/ModelsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TasksPage } from './pages/TasksPage';
import { WorkbenchPage } from './pages/WorkbenchPage';
import { StudioProvider, useStudio } from './store/useStudioStore';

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
    <StudioProvider>
      <AppShell>
        <PageRouter />
      </AppShell>
    </StudioProvider>
  );
}

export default App;
