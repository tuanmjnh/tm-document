'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface BasePageProps {
  children: ReactNode;
  className?: string;
  /** Fill available viewport height with flex-1 min-h-0 for split-pane/editor layouts */
  fillHeight?: boolean;
}

/**
 * Standard BasePage wrapper supporting independent content scroll and min-h-0 flex height.
 */
export function BasePage({ children, className, fillHeight = false }: BasePageProps) {
  return (
    <div
      className={cn(
        'flex flex-col min-h-0 w-full gap-3.5',
        fillHeight ? 'flex-1 h-full' : 'flex-1',
        className
      )}
    >
      {children}
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: ReactNode;
  bottomSlot?: ReactNode;
  className?: string;
}

/**
 * Compact Linear-style page header with title, subtitle, and right-aligned actions.
 */
export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
  bottomSlot,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn('shrink-0 flex flex-col gap-2.5', className)}>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          {eyebrow && (
            <p className="text-[11px] font-normal text-blue-600 dark:text-blue-400 truncate">
              {eyebrow}
            </p>
          )}
          <h1 className="text-sm sm:text-base font-medium tracking-tight text-slate-900 dark:text-slate-100 truncate">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-1.5 max-w-full shrink-0">{actions}</div>
        )}
      </div>
      {bottomSlot && <div className="shrink-0">{bottomSlot}</div>}
    </header>
  );
}

interface BentoCardProps {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  noPadding?: boolean;
}

/**
 * Linear Flat Glassmorphism Bento Card: ultra-thin 1px border, nearly square (rounded-lg).
 */
export function BentoCard({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
  noPadding = false,
}: BentoCardProps) {
  const hasHeader = Boolean(title || subtitle || actions);
  return (
    <section
      className={cn(
        'glass-surface rounded-lg flex flex-col min-h-0',
        !noPadding && 'p-4 sm:p-5',
        className
      )}
    >
      {hasHeader && (
        <div
          className={cn(
            'flex flex-wrap items-start justify-between gap-2.5 shrink-0',
            noPadding ? 'px-4 pt-3.5 pb-2.5 border-b border-slate-200/70 dark:border-white/[0.06]' : 'mb-3'
          )}
        >
          {(title || subtitle) && (
            <div className="min-w-0 flex-1 basis-[180px]">
              {title && (
                <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug break-words">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {subtitle}
                </p>
              )}
            </div>
          )}
          {actions && (
            <div className="flex flex-wrap items-center gap-1.5 max-w-full shrink-0">
              {actions}
            </div>
          )}
        </div>
      )}
      <div className={cn('min-h-0 flex-1 flex flex-col', bodyClassName)}>{children}</div>
    </section>
  );
}

interface CompactButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'xs' | 'sm' | 'md';
}

export function CompactButton({
  variant = 'secondary',
  size = 'sm',
  className,
  children,
  ...rest
}: CompactButtonProps) {
  const variantClasses = {
    primary: 'btn-glass-primary',
    secondary: 'btn-glass',
    ghost: 'btn-glass-ghost',
    danger: 'btn-glass-danger',
  }[variant];

  const sizeClasses = {
    xs: 'h-6 px-2 text-[11px]',
    sm: 'h-7 px-2.5 text-xs',
    md: 'h-8 px-3 text-xs',
  }[size];

  return (
    <button
      {...rest}
      className={cn(
        'outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-45 disabled:pointer-events-none',
        variantClasses,
        sizeClasses,
        className
      )}
    >
      {children}
    </button>
  );
}
