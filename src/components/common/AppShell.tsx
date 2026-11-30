import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Heart,
  LayoutDashboard,
  Link2,
  ListMusic,
  ListOrdered,
  Menu,
  Pause,
  Play,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { useVault } from '../../contexts/VaultContext';
import type { WorkspaceTab } from '../../types/music';
import { formatDuration } from '../../utils/audioQuality';

interface NavItem {
  id: WorkspaceTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'import', label: 'Import Playlist', shortLabel: 'Import', icon: Link2 },
  { id: 'playlists', label: 'My Playlists', shortLabel: 'Playlists', icon: ListMusic },
  { id: 'explorer', label: 'Track Explorer', shortLabel: 'Explorer', icon: Compass },
  { id: 'downloads', label: 'Downloads', shortLabel: 'Saved', icon: Download },
  { id: 'queue', label: 'Download Queue', shortLabel: 'Queue', icon: ListOrdered },
  { id: 'favorites', label: 'Favorites', shortLabel: 'Likes', icon: Heart },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeTab,
    setActiveTab,
    downloads,
    playlists,
    favorites,
    settings,
    preview,
    togglePreviewPlayback,
    stopPreview,
    toasts,
    dismissToast,
  } = useVault();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const activeQueueCount = downloads.filter(
    (d) => d.status === 'downloading' || d.status === 'pending'
  ).length;

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const accentBtnClass =
    settings.accentColor === 'blue'
      ? 'bg-blue-600 hover:bg-blue-500 text-white'
      : 'bg-violet-600 hover:bg-violet-500 text-white';

  const activeNavClass =
    settings.accentColor === 'blue'
      ? 'bg-blue-600/15 text-blue-500 dark:text-blue-400 border-blue-500/30'
      : 'bg-violet-600/15 text-violet-600 dark:text-violet-400 border-violet-500/30';

  const getBadgeCount = (id: WorkspaceTab): number | null => {
    if (id === 'playlists' && playlists.length > 0) return playlists.length;
    if (id === 'queue' && activeQueueCount > 0) return activeQueueCount;
    if (id === 'favorites' && favorites.length > 0) return favorites.length;
    return null;
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#080B14] text-slate-900 dark:text-slate-100">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B0F1C] transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
        aria-label="Workspace navigation"
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.08]">
          {!collapsed && (
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-violet-500"
            >
              MusicVault
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors ml-auto"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const count = getBadgeCount(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                title={collapsed ? item.label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium border transition-colors whitespace-nowrap ${
                  isActive
                    ? activeNavClass
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {!collapsed && (
                  <>
                    <span className="truncate">{item.label}</span>
                    {count !== null && (
                      <span className="ml-auto text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {count}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen pb-16 lg:pb-0">
        {/* Clean Top Header Bar */}
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-[#0B0F1C]/80 backdrop-blur-md flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <h1 className="font-display font-semibold text-base sm:text-lg text-slate-900 dark:text-white truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {preview.track && (
              <div className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#131A2C] border border-slate-200 dark:border-white/10 max-w-xs">
                <button
                  type="button"
                  onClick={togglePreviewPlayback}
                  aria-label={preview.isPlaying ? 'Pause audio preview' : 'Resume audio preview'}
                  className="p-1 rounded text-violet-500 hover:bg-violet-500/10"
                >
                  {preview.isPlaying ? (
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <div className="min-w-0 text-xs">
                  <div className="font-medium text-slate-900 dark:text-white truncate max-w-[140px]">
                    {preview.track.title}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {formatDuration(preview.currentTime)} / {formatDuration(preview.duration)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={stopPreview}
                  aria-label="Stop audio preview"
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <Square className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${accentBtnClass}`}
            >
              <Link2 className="w-4 h-4" aria-hidden="true" />
              <span>Quick Import</span>
            </button>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </main>
      </div>

      {/* Mobile Navigation Drawer for full 8-workspace access */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-white dark:bg-[#0B0F1C] border-r border-slate-200 dark:border-white/10 p-4 flex flex-col z-10">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-white/10">
              <span className="font-display font-bold text-lg text-slate-900 dark:text-white">
                MusicVault
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="mt-4 space-y-1 flex-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const count = getBadgeCount(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium border ${
                      isActive
                        ? activeNavClass
                        : 'border-transparent text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                    {count !== null && (
                      <span className="ml-auto text-xs font-mono tabular-nums text-slate-500">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Mobile Compact Bottom Navigation (<= 60px high, < 8% of 844px viewport) */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 dark:bg-[#0B0F1C]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10 grid grid-cols-5"
      >
        {(
          [
            NAV_ITEMS[0],
            NAV_ITEMS[1],
            NAV_ITEMS[2],
            NAV_ITEMS[5],
            NAV_ITEMS[7],
          ] as NavItem[]
        ).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? 'text-violet-600 dark:text-violet-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span className="truncate max-w-[64px]">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-blocking Toast Stack */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-16 lg:bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] sm:w-96 pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-xl bg-white dark:bg-[#141A2C] border border-slate-200 dark:border-white/15 shadow-xl text-sm"
            >
              <span
                className={
                  toast.type === 'error'
                    ? 'text-red-500 dark:text-red-400'
                    : toast.type === 'warning'
                      ? 'text-amber-600 dark:text-amber-400'
                      : toast.type === 'success'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-700 dark:text-slate-200'
                }
              >
                {toast.text}
              </span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
