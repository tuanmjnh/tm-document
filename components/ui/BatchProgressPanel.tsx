'use client';

import { motion, AnimatePresence } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
  Layers,
} from 'lucide-react';

export type BatchItemStatus = 'pending' | 'running' | 'done' | 'error';

export interface BatchProgressItem {
  id: string;
  name: string;
  status: BatchItemStatus;
  detail?: string;
  error?: string;
}

export interface BatchProgressState {
  active: boolean;
  finished: boolean;
  total: number;
  completed: number;
  failed: number;
  percent: number;
  currentLabel?: string;
  items: BatchProgressItem[];
}

interface BatchProgressPanelProps {
  state: BatchProgressState;
  labels: {
    title: string;
    running: string;
    completed: string;
    failed: string;
    itemPending: string;
    itemRunning: string;
    itemDone: string;
    itemError: string;
  };
}

export function BatchProgressPanel({ state, labels }: BatchProgressPanelProps) {
  if (!state.active && !state.finished && state.items.length === 0) {
    return null;
  }

  const clampedPercent = Math.max(0, Math.min(100, Math.round(state.percent)));
  const processedCount = state.completed + state.failed;
  const hasErrors = state.failed > 0;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-950/60 p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {state.active ? (
              <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
            ) : hasErrors ? (
              <XCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {state.active
                  ? labels.running
                  : hasErrors
                  ? labels.failed
                  : labels.completed}
              </p>
              {state.currentLabel && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {state.currentLabel}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {processedCount}/{state.total}
            </span>
            <span className="inline-flex items-center rounded-md bg-blue-500/10 dark:bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300">
              {clampedPercent}%
            </span>
          </div>
        </div>

        <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800/90">
          <motion.div
            className={`relative h-full rounded-full ${
              !state.active && !hasErrors
                ? 'bg-emerald-500'
                : !state.active && hasErrors
                ? 'bg-amber-500'
                : 'bg-blue-600 dark:bg-blue-500'
            }`}
            initial={{ width: '0%' }}
            animate={{ width: `${state.active ? Math.max(4, clampedPercent) : clampedPercent}%` }}
            transition={{ type: 'spring', stiffness: 120, damping: 22, mass: 0.6 }}
          >
            {state.active && (
              <motion.div
                className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 to-transparent"
                initial={{ x: '-100%' }}
                animate={{ x: '200%' }}
                transition={{ repeat: Infinity, duration: 1.25, ease: 'linear' }}
              />
            )}
          </motion.div>
        </div>

        {state.items.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Layers className="h-3 w-3" />
              <span>{labels.title}</span>
            </div>
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-800/70 rounded-lg border border-slate-200/70 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50">
              {state.items.map((item, idx) => (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.16 }}
                  className={`flex items-center justify-between gap-2.5 px-3 py-2 text-xs transition-colors ${
                    item.status === 'running'
                      ? 'bg-blue-50/70 dark:bg-blue-950/35'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.status === 'pending' && (
                      <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    )}
                    {item.status === 'running' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                    )}
                    {item.status === 'done' && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                    {item.status === 'error' && (
                      <XCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                        <span className="font-mono-tabular text-slate-400 mr-1">
                          {idx + 1}.
                        </span>
                        {item.name}
                      </p>
                      {(item.detail || item.error) && (
                        <p
                          className={`text-[11px] truncate ${
                            item.error
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {item.error || item.detail}
                        </p>
                      )}
                    </div>
                  </div>

                  <span
                    className={`shrink-0 text-[11px] font-normal ${
                      item.status === 'running'
                        ? 'text-blue-600 dark:text-blue-400'
                        : item.status === 'done'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : item.status === 'error'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {item.status === 'pending'
                      ? labels.itemPending
                      : item.status === 'running'
                      ? labels.itemRunning
                      : item.status === 'done'
                      ? labels.itemDone
                      : labels.itemError}
                  </span>
                </motion.div>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
