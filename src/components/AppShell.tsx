import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  CheckSquare,
  ClipboardList,
  FileText,
  FlaskConical,
  Home,
  Menu,
  ShieldCheck,
  TableProperties,
  Users,
  X,
} from 'lucide-react';
import type { DemoRoleId } from '../../shared/types.ts';
import { DEMO_ROLES } from '../../shared/types.ts';

export type NavSectionId =
  | 'home'
  | 'programmes'
  | 'duties'
  | 'workers'
  | 'approvals'
  | 'dashboard'
  | 'reports'
  | 'coverage'
  | 'tests'
  | 'audit';

export interface NavItem {
  id: NavSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'programmes', label: 'Programmes', icon: Briefcase },
  { id: 'duties', label: 'Duties', icon: ClipboardList },
  { id: 'workers', label: 'Workers', icon: Users },
  { id: 'approvals', label: 'Approvals', icon: CheckSquare },
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'coverage', label: 'Coverage', icon: TableProperties },
  { id: 'tests', label: 'Tests', icon: FlaskConical },
  { id: 'audit', label: 'Audit', icon: ShieldCheck },
];

interface AppShellProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  demoRole: DemoRoleId;
  onChangeRole: (role: DemoRoleId) => void;
  children: React.ReactNode;
}

export function AppShell({
  activeSection,
  onSelectSection,
  demoRole,
  onChangeRole,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 4);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const currentNav =
    NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];
  const currentRoleDef =
    DEMO_ROLES.find((r) => r.id === demoRole) ?? DEMO_ROLES[0];

  const handleNavClick = (id: NavSectionId) => {
    onSelectSection(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-app text-ink flex flex-col lg:flex-row overflow-x-clip">
      {/* Desktop Sidebar (#0E1729) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-chrome border-r border-subtle sticky top-0 h-screen print:hidden">
        <div className="h-16 px-6 flex items-center border-b border-subtle">
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="text-left font-display text-base font-bold tracking-tight text-ink hover:text-accent transition-colors whitespace-nowrap rounded-lg"
          >
            Senior L&amp;D System
          </button>
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex-1 overflow-y-auto px-3 py-4 space-y-1"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap min-h-[40px] ${
                  isActive
                    ? 'bg-raised text-ink border border-subtle shadow-xs'
                    : 'text-ink-secondary hover:text-ink hover:bg-raised/60 border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-accent' : 'text-ink-muted'
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-subtle space-y-1 text-xs text-ink-muted">
          <p className="font-medium text-ink-secondary">Fictional sample data</p>
          <p>Multi-site retail organisation</p>
          <p className="text-ink-muted">Step 16 of 16 · Test &amp; Audit</p>
        </div>
      </aside>

      {/* Mobile Top Header (56px height, stays strictly below 15% mobile sticky cap) */}
      <header
        className={`lg:hidden sticky top-0 z-30 h-14 bg-chrome border-b border-subtle px-4 flex items-center justify-between gap-3 transition-shadow print:hidden ${
          scrolled ? 'ds-header-scrolled' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 -ml-2 text-ink-secondary hover:text-ink hover:bg-raised rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
          <span className="font-display text-sm font-semibold text-ink truncate">
            {currentNav.label}
          </span>
        </div>

        <label className="sr-only" htmlFor="mobile-role-select">
          Demo role
        </label>
        <select
          id="mobile-role-select"
          value={demoRole}
          onChange={(e) => onChangeRole(e.target.value as DemoRoleId)}
          className="ds-input text-xs font-medium px-2.5 py-2 min-h-[44px] max-w-[160px] truncate"
        >
          {DEMO_ROLES.map((role) => (
            <option key={role.id} value={role.id}>
              {role.label}
            </option>
          ))}
        </select>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 ds-backdrop"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-chrome h-full flex flex-col border-r border-subtle shadow-[var(--shadow-modal)]">
            <div className="h-14 px-4 flex items-center justify-between border-b border-subtle">
              <span className="font-display text-base font-bold text-ink whitespace-nowrap">
                Senior L&amp;D System
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-ink-secondary hover:text-ink hover:bg-raised rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav
              aria-label="Mobile navigation"
              className="flex-1 overflow-y-auto p-3 space-y-1"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-3 text-sm font-medium rounded-lg transition-colors whitespace-nowrap min-h-[44px] ${
                      isActive
                        ? 'bg-raised text-ink border border-subtle'
                        : 'text-ink-secondary hover:text-ink hover:bg-raised/60 border border-transparent'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-accent' : 'text-ink-muted'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-subtle text-xs text-ink-muted space-y-1">
              <p className="font-medium text-ink-secondary">
                Fictional sample data
              </p>
              <p>Multi-site retail organisation</p>
              <p className="text-ink-muted">
                Active role: {currentRoleDef.label} · {currentRoleDef.authority}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Desktop Top Bar (#0E1729, soft shadow on scroll) */}
        <header
          className={`hidden lg:flex h-16 bg-chrome border-b border-subtle px-8 items-center justify-between gap-8 sticky top-0 z-20 transition-shadow print:hidden ${
            scrolled ? 'ds-header-scrolled' : ''
          }`}
        >
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="text-ink-muted whitespace-nowrap">Workspace</span>
            <span className="text-subtle" aria-hidden="true">
              /
            </span>
            <span className="font-semibold text-ink whitespace-nowrap">
              {currentNav.label}
            </span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="text-xs text-ink-muted whitespace-nowrap">
              Demo role · {currentRoleDef.authority}
            </span>
            <div
              role="group"
              aria-label="Demo role switcher"
              className="flex items-center gap-1 p-1 bg-app rounded-lg border border-subtle"
            >
              {DEMO_ROLES.map((role) => {
                const active = role.id === demoRole;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => onChangeRole(role.id)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                      active
                        ? 'bg-primary text-white'
                        : 'text-ink-secondary hover:text-ink hover:bg-raised'
                    }`}
                  >
                    {role.label}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 max-w-6xl w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
