'use client';

import React from 'react';
import { cn } from '@/lib/utils';

const STATUS_STYLES: Record<string, string> = {
  CONNECTED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  PASS: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  APPROVED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  GENERATED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  COMPLETED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  PUBLISHED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  VIDEO_READY: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  SCHEDULED: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  SCRIPT_APPROVED: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  PASS_WITH_WARNINGS: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  WARN: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  PENDING: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  REVIEW_REQUIRED: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  SCRIPT_PENDING: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  IDEA_PENDING: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  IN_PROGRESS: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  RENDERING: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  GENERATION_IN_PROGRESS: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  PROMPT_ONLY_NOT_GENERATED: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  NOT_GENERATED: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  NOT_CONNECTED: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  NOT_UPLOADED: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  FAIL: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  FAILED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  REJECTED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  ERROR: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  INFO: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
};

export function StatusBadge({
  status,
  className,
}: {
  status: string | null | undefined;
  className?: string;
}) {
  const key = String(status || 'INFO').toUpperCase();
  const style = STATUS_STYLES[key] || 'bg-white/10 text-slate-200 border-white/15';
  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border tracking-wide',
        style,
        className
      )}
    >
      {key.replace(/_/g, ' ')}
    </span>
  );
}
