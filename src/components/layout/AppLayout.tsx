'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import {
  clearWorkspaceCache,
  DataService,
  onWorkspaceCacheClear,
} from '@/lib/storage';
import { INDIAN_STATES } from '@/lib/gst';
import { isValidGSTIN } from '@/lib/validation';
import { Invoice, Item, WorkspaceContext as WorkspaceCtxType } from '@/types/database';
import { useToast } from '@/components/ui/Toast';

interface ShellContextValue {
  workspace: WorkspaceCtxType | null;
  refreshWorkspace: () => Promise<void>;
}

const ShellContext = createContext<ShellContextValue>({
  workspace: null,
  refreshWorkspace: async () => {},
});

export function useWorkspace() {
  return useContext(ShellContext);
}

interface ShellCache {
  workspace: WorkspaceCtxType;
  lowStockItems: Item[];
  overdueInvoices: Invoice[];
  fetchedAt: number;
}

let shellCache: ShellCache | null = null;
const CACHE_TTL_MS = 30_000;

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const pathname = usePathname();
  const { showToast } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceCtxType | null>(
    () => shellCache?.workspace ?? null
  );
  const [loading, setLoading] = useState(() => !shellCache);
  const [authError, setAuthError] = useState('');

  const [lowStockItems, setLowStockItems] = useState<Item[]>(
    () => shellCache?.lowStockItems ?? []
  );
  const [overdueInvoices, setOverdueInvoices] = useState<Invoice[]>(
    () => shellCache?.overdueInvoices ?? []
  );

  const [onboardingForm, setOnboardingForm] = useState({
    companyName: '',
    ownerName: '',
    state: 'Maharashtra',
    gstin: '',
  });
  const [onboardingSubmitting, setOnboardingSubmitting] = useState(false);
  const [onboardingError, setOnboardingError] = useState('');

  useEffect(() => {
    return onWorkspaceCacheClear(() => {
      shellCache = null;
      setWorkspace(null);
      setLowStockItems([]);
      setOverdueInvoices([]);
    });
  }, []);

  const loadWorkspace = useCallback(
    async (forceRefresh = false) => {
      const cacheFresh =
        !forceRefresh &&
        shellCache &&
        Date.now() - shellCache.fetchedAt < CACHE_TTL_MS;

      if (cacheFresh && shellCache) {
        setWorkspace(shellCache.workspace);
        setLowStockItems(shellCache.lowStockItems);
        setOverdueInvoices(shellCache.overdueInvoices);
        setLoading(false);
        return;
      }

      if (!shellCache) {
        setLoading(true);
      }
      setAuthError('');

      try {
        const ctx = await DataService.getWorkspaceContext();

        // Purge stale data if session switched user or company
        if (
          shellCache &&
          (shellCache.workspace.userId !== ctx.userId ||
            shellCache.workspace.company?.id !== ctx.company?.id)
        ) {
          shellCache = null;
        }

        setWorkspace(ctx);

        let nextLow: Item[] = [];
        let nextOverdue: Invoice[] = [];
        if (!ctx.needsOnboarding) {
          const alerts = await DataService.getNotifications();
          nextLow = alerts.lowStockItems || [];
          nextOverdue = alerts.overdueInvoices || [];
        }

        setLowStockItems(nextLow);
        setOverdueInvoices(nextOverdue);
        shellCache = {
          workspace: ctx,
          lowStockItems: nextLow,
          overdueInvoices: nextOverdue,
          fetchedAt: Date.now(),
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to load workspace.';
        if (msg.toLowerCase().includes('authentication') || msg.toLowerCase().includes('401')) {
          clearWorkspaceCache();
          const redirectTarget =
            pathname && pathname !== '/login' ? `?redirect=${encodeURIComponent(pathname)}` : '';
          router.replace(`/login${redirectTarget}`);
          return;
        }
        setAuthError(msg);
      } finally {
        setLoading(false);
      }
    },
    [router, pathname]
  );

  useEffect(() => {
    loadWorkspace(false);
  }, [loadWorkspace]);

  const refreshWorkspace = useCallback(async () => {
    await loadWorkspace(true);
  }, [loadWorkspace]);

  const handleBootstrapWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnboardingError('');

    if (!onboardingForm.companyName.trim()) {
      setOnboardingError('Company name is required.');
      return;
    }
    if (onboardingForm.gstin.trim() && !isValidGSTIN(onboardingForm.gstin)) {
      setOnboardingError('GSTIN must be a valid 15-character format (e.g. 27AABCK4921M1Z5).');
      return;
    }

    setOnboardingSubmitting(true);
    try {
      await DataService.bootstrapWorkspace({
        companyName: onboardingForm.companyName.trim(),
        ownerName: onboardingForm.ownerName.trim() || workspace?.userEmail.split('@')[0] || 'Owner',
        state: onboardingForm.state,
        gstin: onboardingForm.gstin.trim().toUpperCase() || undefined,
      });
      showToast('Company workspace initialized in PostgreSQL.');
      await refreshWorkspace();
    } catch (err: unknown) {
      setOnboardingError(err instanceof Error ? err.message : 'Failed to initialize workspace.');
    } finally {
      setOnboardingSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center p-gutter-xl">
        <div className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
          <span className="material-symbols-outlined text-headline-lg text-light-primary animate-spin">
            progress_activity
          </span>
          <p className="font-title text-title-sm text-light-on-surface">
            Loading StockFlow PostgreSQL workspace...
          </p>
        </div>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center p-gutter-xl">
        <div className="max-w-lg w-full bg-light-surface-container-lowest border border-border-strong rounded p-gutter-xl flex flex-col gap-gutter-md">
          <div className="flex items-center gap-gutter-sm text-danger">
            <span className="material-symbols-outlined text-headline-md">error</span>
            <h2 className="font-headline text-headline-md">Database Connection Error</h2>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">{authError}</p>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => refreshWorkspace()}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => router.push('/login')}
              className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
            >
              Go to Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (workspace?.needsOnboarding) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center p-gutter-md">
        <div className="max-w-lg w-full bg-light-surface-container-lowest border border-border-strong rounded p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm border-b border-border-subtle pb-gutter-md">
            <div className="w-10 h-10 rounded bg-light-primary flex items-center justify-center shrink-0">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="3" y="3" width="8" height="8" rx="1" fill="#FFFFFF" />
                <rect x="13" y="3" width="8" height="8" rx="1" fill="#FFA997" />
                <rect x="3" y="13" width="8" height="8" rx="1" fill="#FFA997" />
                <rect x="13" y="13" width="8" height="8" rx="1" fill="#FFFFFF" />
              </svg>
            </div>
            <div>
              <h1 className="font-headline text-headline-md text-light-on-surface">
                Initialize Your Company Workspace
              </h1>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Signed in as {workspace.userEmail}. Configure your GST business profile to begin.
              </p>
            </div>
          </div>

          {onboardingError && (
            <div className="p-gutter-sm rounded bg-danger-container text-on-danger-container font-body text-body-sm">
              {onboardingError}
            </div>
          )}

          <form onSubmit={handleBootstrapWorkspace} className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Legal Company Name *
              </label>
              <input
                type="text"
                required
                value={onboardingForm.companyName}
                onChange={(e) =>
                  setOnboardingForm({ ...onboardingForm, companyName: e.target.value })
                }
                placeholder="e.g. Kulkarni Precision Works Pvt. Ltd."
                className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Owner / Director Name *
              </label>
              <input
                type="text"
                required
                value={onboardingForm.ownerName}
                onChange={(e) =>
                  setOnboardingForm({ ...onboardingForm, ownerName: e.target.value })
                }
                placeholder="Your full name"
                className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-md text-light-on-surface">
                  Home State (GST Place of Supply) *
                </label>
                <select
                  value={onboardingForm.state}
                  onChange={(e) =>
                    setOnboardingForm({ ...onboardingForm, state: e.target.value })
                  }
                  className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body text-light-on-surface focus:border-light-primary focus:ring-0"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-md text-light-on-surface">
                  GSTIN (Optional 15-Digit)
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={onboardingForm.gstin}
                  onChange={(e) =>
                    setOnboardingForm({
                      ...onboardingForm,
                      gstin: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="27AABCK4921M1Z5"
                  className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono uppercase text-light-on-surface focus:border-light-primary focus:ring-0"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={onboardingSubmitting}
              className="mt-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
            >
              {onboardingSubmitting ? 'Creating Workspace...' : 'Create Company Workspace'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const activeAlertsEnabled = workspace?.settings?.enable_stock_alerts ?? true;

  return (
    <ShellContext.Provider value={{ workspace, refreshWorkspace }}>
      <div className="min-h-screen flex bg-light-surface">
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          company={workspace?.company || null}
          profile={workspace?.profile || null}
          lowStockBadgeCount={activeAlertsEnabled ? lowStockItems.length : 0}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <Header
            onMenuToggle={() => setSidebarOpen(!sidebarOpen)}
            profile={workspace?.profile || null}
            lowStockItems={activeAlertsEnabled ? lowStockItems : []}
            overdueInvoices={overdueInvoices}
          />

          <main className="flex-1 p-gutter-md lg:p-gutter-xl max-w-[1440px] w-full mx-auto flex flex-col gap-gutter-xl">
            {children}
          </main>
        </div>
      </div>
    </ShellContext.Provider>
  );
};
