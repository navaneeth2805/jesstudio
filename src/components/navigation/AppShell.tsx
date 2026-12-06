'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Tv,
  Sparkles,
  FolderKanban,
  Search,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  Scissors,
  LayoutGrid,
  Smartphone,
  Captions,
  CheckSquare,
  UploadCloud,
  Workflow,
  BarChart3,
  Plug,
  Settings,
  Bell,
  LogOut,
  Menu,
  X,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ToastProvider } from '@/components/ui/ToastProvider';

const NAV_GROUPS = [
  {
    label: 'Core',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/create-video', label: 'Create Video', icon: Sparkles },
      { href: '/channels', label: 'Channels', icon: Tv },
      { href: '/projects', label: 'Projects', icon: FolderKanban },
    ],
  },
  {
    label: 'AI Production Studio',
    items: [
      { href: '/research', label: 'Research & Ideas', icon: Search },
      { href: '/scripts', label: 'Scripts', icon: FileText },
      { href: '/storyboards', label: 'Storyboards', icon: Film },
      { href: '/assets', label: 'Assets', icon: ImageIcon },
      { href: '/voiceover', label: 'Voiceover', icon: Mic },
      { href: '/editor', label: 'Video Editor', icon: Scissors },
      { href: '/thumbnails', label: 'Thumbnails', icon: LayoutGrid },
      { href: '/shorts', label: 'Shorts', icon: Smartphone },
      { href: '/subtitles', label: 'Subtitles', icon: Captions },
    ],
  },
  {
    label: 'Workflow & Publishing',
    items: [
      { href: '/approvals', label: 'Approvals', icon: CheckSquare },
      { href: '/publishing', label: 'Publishing', icon: UploadCloud },
      { href: '/automation', label: 'Automation', icon: Workflow },
      { href: '/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'System',
    items: [
      { href: '/integrations', label: 'Integrations', icon: Plug },
      { href: '/settings', label: 'Settings & Billing', icon: Settings },
    ],
  },
];

interface UserInfo {
  id: string;
  email: string;
  full_name: string;
  subscription_plan: string;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  action_url?: string;
  created_at: string;
}

export function AppShell({
  children,
  title,
  subtitle,
}: {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then(async (res) => {
        if (!res.ok) {
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }
        const data = await res.json();
        if (active) {
          setUser(data.user);
          setLoadingAuth(false);
        }
      })
      .catch(() => {
        router.replace('/login');
      });
    return () => {
      active = false;
    };
  }, [pathname, router]);

  useEffect(() => {
    if (!user) return;
    fetch('/api/notifications')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setNotifications(d.notifications || []);
          setUnreadCount(d.unreadCount || 0);
        }
      })
      .catch(() => {});
  }, [user, pathname]);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
  }

  async function markAllRead() {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
  }

  const segments = pathname.split('/').filter(Boolean);

  if (loadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#080B14]">
        <div className="glass-card rounded-2xl px-6 py-5 flex items-center gap-3">
          <div className="w-5 h-5 rounded-full border-2 border-violet-500 border-t-transparent animate-spin" />
          <span className="text-sm text-slate-300">Loading JesStudio WF-13 Workspace...</span>
        </div>
      </div>
    );
  }

  return (
    <ToastProvider>
      <div className="min-h-screen flex bg-[#080B14] text-[#F8FAFC]">
        {/* Mobile backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <aside
          className={cn(
            'fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 glass-card-elevated border-r border-white/10 flex flex-col transition-transform duration-200',
            sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          )}
        >
          <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center font-bold text-white text-sm">
                JS
              </div>
              <div>
                <p className="text-sm font-semibold leading-none text-white">JesStudio</p>
                <p className="text-[10px] text-cyan-300/80 mt-0.5 tracking-wider uppercase">
                  WF-13 Studio
                </p>
              </div>
            </Link>
            <button
              className="lg:hidden text-slate-400 hover:text-white"
              onClick={() => setSidebarOpen(false)}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active =
                      pathname === item.href || pathname.startsWith(`${item.href}/`);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setSidebarOpen(false)}
                        className={cn(
                          'flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all',
                          active
                            ? 'bg-gradient-to-r from-violet-500/20 to-cyan-500/15 text-white border border-violet-500/30 font-medium'
                            : 'text-slate-300/80 hover:text-white hover:bg-white/5 border border-transparent'
                        )}
                      >
                        <Icon
                          className={cn(
                            'w-4 h-4 shrink-0',
                            active ? 'text-cyan-400' : 'text-slate-400'
                          )}
                        />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="p-3 border-t border-white/10">
            <div className="glass-card rounded-xl p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-white truncate">
                  {user?.full_name || user?.email}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  Plan: {user?.subscription_plan || 'FREE'}
                </p>
              </div>
              <button
                onClick={handleLogout}
                title="Log out"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/5"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="sticky top-0 z-30 h-16 glass-card border-b border-white/10 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                className="lg:hidden p-2 rounded-lg btn-glass"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
                <Link href="/dashboard" className="hover:text-white">
                  Workspace
                </Link>
                {segments.map((seg, i) => (
                  <React.Fragment key={seg + i}>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                    <span
                      className={cn(
                        'capitalize truncate',
                        i === segments.length - 1 ? 'text-slate-200 font-medium' : ''
                      )}
                    >
                      {seg.replace(/-/g, ' ')}
                    </span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Link
                href="/create-video"
                className="btn-gradient px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New Video</span>
              </Link>

              <div className="relative">
                <button
                  onClick={() => setNotifOpen((v) => !v)}
                  className="btn-glass p-2 rounded-xl relative"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-violet-500 text-[10px] font-bold flex items-center justify-center text-white">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 glass-card-elevated rounded-2xl p-3 z-50 border border-white/15">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
                      <p className="text-xs font-semibold text-white">Notifications</p>
                      <button
                        onClick={markAllRead}
                        className="text-[11px] text-cyan-400 hover:underline"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto space-y-2">
                      {notifications.length === 0 ? (
                        <p className="text-xs text-slate-400 py-4 text-center">
                          No notifications yet.
                        </p>
                      ) : (
                        notifications.slice(0, 12).map((n) => (
                          <div
                            key={n.id}
                            onClick={() => {
                              setNotifOpen(false);
                              if (n.action_url) router.push(n.action_url);
                            }}
                            className={cn(
                              'p-2.5 rounded-xl cursor-pointer transition border',
                              n.is_read
                                ? 'bg-white/[0.02] border-white/5 text-slate-400'
                                : 'bg-violet-500/10 border-violet-500/25 text-slate-100'
                            )}
                          >
                            <p className="text-xs font-medium">{n.title}</p>
                            <p className="text-[11px] opacity-80 mt-0.5 line-clamp-2">
                              {n.message}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
            {(title || subtitle) && (
              <div className="mb-6">
                {title && (
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    {title}
                  </h1>
                )}
                {subtitle && (
                  <p className="text-sm text-slate-300/80 mt-1">{subtitle}</p>
                )}
              </div>
            )}
            {children}
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
