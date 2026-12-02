import React, { useState } from 'react';
import type { DemoRoleId } from '../shared/types.ts';
import { AppShell, type NavSectionId } from './components/AppShell.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { ProgrammesPage } from './pages/ProgrammesPage.tsx';
import { DutiesPage } from './pages/DutiesPage.tsx';
import { WorkersPage } from './pages/WorkersPage.tsx';
import { ApprovalsPage } from './pages/ApprovalsPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { CoveragePage } from './pages/CoveragePage.tsx';
import { TestsPage } from './pages/TestsPage.tsx';
import { AuditPage } from './pages/AuditPage.tsx';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSectionId>('coverage');
  const [demoRole, setDemoRole] = useState<DemoRoleId>('ld_manager');
  const [selectedWorkerForDuties, setSelectedWorkerForDuties] = useState<
    string | undefined
  >(undefined);

  const handleInspectWorkerDuties = (workerId: string) => {
    setSelectedWorkerForDuties(workerId);
    setActiveSection('duties');
  };

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      demoRole={demoRole}
      onChangeRole={setDemoRole}
    >
      {activeSection === 'home' && (
        <HomePage demoRole={demoRole} onNavigate={setActiveSection} />
      )}
      {activeSection === 'programmes' && <ProgrammesPage demoRole={demoRole} />}
      {activeSection === 'duties' && (
        <DutiesPage
          demoRole={demoRole}
          initialWorkerFilter={selectedWorkerForDuties}
          onClearInitialWorkerFilter={() => setSelectedWorkerForDuties(undefined)}
        />
      )}
      {activeSection === 'workers' && (
        <WorkersPage
          demoRole={demoRole}
          onInspectWorkerDuties={handleInspectWorkerDuties}
        />
      )}
      {activeSection === 'approvals' && <ApprovalsPage demoRole={demoRole} />}
      {activeSection === 'dashboard' && <DashboardPage demoRole={demoRole} />}
      {activeSection === 'reports' && (
        <ReportsPage demoRole={demoRole} onNavigate={setActiveSection} />
      )}
      {activeSection === 'coverage' && <CoveragePage />}
      {activeSection === 'tests' && <TestsPage />}
      {activeSection === 'audit' && <AuditPage />}
    </AppShell>
  );
}
