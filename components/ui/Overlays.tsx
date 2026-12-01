'use client';

import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  Loader2,
  MoreHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  RadixPopover,
  RadixPopoverAnchor,
  RadixPopoverContent,
  RadixPopoverTrigger,
} from '@/components/ui/popover';
import {
  RadixDropdownMenu,
  RadixDropdownMenuContent,
  RadixDropdownMenuItem,
  RadixDropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useI18n } from '@/lib/i18n/I18nProvider';

interface SlideoverProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
  widthClass?: string;
}

/**
 * Responsive Radix-Dialog Slideover:
 * - Desktop (sm+): Right-anchored Linear flat glass panel
 * - Mobile (<sm): Bottom sheet with drag handle
 */
export function Slideover({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
  widthClass = 'sm:max-w-lg',
}: SlideoverProps) {
  const { t } = useI18n();

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          aria-describedby={subtitle ? undefined : undefined}
          className={`glass-overlay fixed z-[100] inset-x-0 bottom-0 sm:inset-y-0 sm:left-auto sm:right-0 flex w-full max-h-[90dvh] sm:max-h-none sm:h-full flex-col rounded-t-lg sm:rounded-none sm:border-l shadow-2xl min-h-0 outline-none ${widthClass}`}
        >
          <div className="flex justify-center pt-2 pb-0.5 sm:hidden shrink-0">
            <div className="h-1 w-9 rounded-full bg-slate-300 dark:bg-slate-700" />
          </div>

          <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.06] px-4 py-3 shrink-0">
            <div className="min-w-0">
              <DialogTitle className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {title}
              </DialogTitle>
              {subtitle ? (
                <DialogDescription className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {subtitle}
                </DialogDescription>
              ) : (
                <DialogDescription className="sr-only">{title}</DialogDescription>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5">{children}</div>

          {footer && (
            <div className="border-t border-slate-200/80 dark:border-white/[0.06] px-4 py-2.5 pb-safe bg-white/50 dark:bg-slate-900/50 shrink-0">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClass?: string;
}

/**
 * Radix-Dialog Modal with Linear Flat Glassmorphism & nearly square corners.
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
  maxWidthClass = 'max-w-md',
}: ModalProps) {
  const { t } = useI18n();

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={`flex max-h-[88dvh] flex-col min-h-0 ${maxWidthClass}`}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.06] px-4 py-3 shrink-0">
          <div className="min-w-0">
            <DialogTitle className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {title}
            </DialogTitle>
            {subtitle ? (
              <DialogDescription className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {subtitle}
              </DialogDescription>
            ) : (
              <DialogDescription className="sr-only">{title}</DialogDescription>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-slate-200/80 dark:border-white/[0.06] px-4 py-2.5 bg-slate-50/60 dark:bg-slate-950/40 shrink-0">
            {footer}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface PopoverProps {
  trigger: React.ReactNode;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end' | 'left' | 'right';
  sideOffset?: number;
  widthClass?: string;
  className?: string;
  contentClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Radix Popover wrapper with collision-aware Portal positioning.
 */
export function Popover({
  trigger,
  children,
  side = 'bottom',
  align = 'end',
  sideOffset = 6,
  widthClass = 'w-72',
  className = '',
  contentClassName = '',
  open: controlledOpen,
  onOpenChange,
}: PopoverProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (!isControlled) setInternalOpen(next);
    onOpenChange?.(next);
  };
  const resolvedAlign = align === 'left' ? 'start' : align === 'right' ? 'end' : align;

  return (
    <RadixPopover open={open} onOpenChange={setOpen}>
      <RadixPopoverTrigger asChild>{trigger}</RadixPopoverTrigger>
      <RadixPopoverContent
        side={side}
        align={resolvedAlign}
        sideOffset={sideOffset}
        className={`${widthClass} ${className} ${contentClassName}`.trim()}
      >
        {typeof children === 'function' ? children(() => setOpen(false)) : children}
      </RadixPopoverContent>
    </RadixPopover>
  );
}

interface HoverPopoverProps {
  enabled?: boolean;
  label: string;
  description?: string;
  side?: 'right' | 'top' | 'bottom' | 'left';
  fullWidth?: boolean;
  children: React.ReactNode;
}

/**
 * Non-blocking Radix Portal hover popover for compact icon-only rails.
 */
export function HoverPopover({
  enabled = true,
  label,
  description,
  side = 'right',
  fullWidth = false,
  children,
}: HoverPopoverProps) {
  const [open, setOpen] = useState(false);

  if (!enabled) {
    return <>{children}</>;
  }

  return (
    <RadixPopover open={open} onOpenChange={setOpen} modal={false}>
      <RadixPopoverAnchor asChild>
        <div
          className={fullWidth ? 'w-full' : 'inline-flex'}
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
          onFocusCapture={() => setOpen(true)}
          onBlurCapture={() => setOpen(false)}
          onPointerDown={() => setOpen(false)}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      </RadixPopoverAnchor>
      <RadixPopoverContent
        side={side}
        align="center"
        sideOffset={10}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="pointer-events-none w-auto max-w-[220px] rounded-md px-2.5 py-1.5 shadow-lg"
      >
        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
          {label}
        </p>
        {description && (
          <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
            {description}
          </p>
        )}
      </RadixPopoverContent>
    </RadixPopover>
  );
}

export interface DropdownActionItem {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

interface DropdownActionsProps {
  items: DropdownActionItem[];
  label?: string;
  trigger?: React.ReactNode;
}

/**
 * Radix DropdownMenu action trigger so menus always render above Bento cards.
 */
export function DropdownActions({ items, label, trigger }: DropdownActionsProps) {
  const { t } = useI18n();
  const resolvedLabel = label || t.common.actions;

  return (
    <RadixDropdownMenu>
      <RadixDropdownMenuTrigger asChild>
        {trigger || (
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            aria-label={resolvedLabel}
            className="flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-slate-500 hover:border-slate-200 dark:hover:border-white/[0.08] hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        )}
      </RadixDropdownMenuTrigger>
      <RadixDropdownMenuContent align="end">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <RadixDropdownMenuItem
              key={item.id}
              danger={item.danger}
              disabled={item.disabled}
              onSelect={(e) => {
                e.stopPropagation();
                item.onClick();
              }}
            >
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{item.label}</span>
            </RadixDropdownMenuItem>
          );
        })}
      </RadixDropdownMenuContent>
    </RadixDropdownMenu>
  );
}

export type ConfirmVariant = 'danger' | 'warning' | 'info' | 'success' | 'question';

interface ConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  variant?: ConfirmVariant;
  title: string;
  subtitle?: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  icon?: React.ComponentType<{ className?: string }>;
  loading?: boolean;
}

const CONFIRM_VARIANT_META: Record<
  ConfirmVariant,
  {
    icon: React.ComponentType<{ className?: string }>;
    badgeClass: string;
    btnClass: string;
  }
> = {
  danger: {
    icon: Trash2,
    badgeClass: 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20',
    btnClass: 'btn-glass-danger',
  },
  warning: {
    icon: AlertTriangle,
    badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    btnClass: 'bg-amber-600/90 hover:bg-amber-700 text-white border border-amber-500/50',
  },
  info: {
    icon: Info,
    badgeClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
    btnClass: 'btn-glass-primary',
  },
  success: {
    icon: CheckCircle2,
    badgeClass:
      'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    btnClass: 'bg-emerald-600/90 hover:bg-emerald-700 text-white border border-emerald-500/50',
  },
  question: {
    icon: HelpCircle,
    badgeClass: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border border-slate-500/20',
    btnClass: 'btn-glass-primary',
  },
};

/**
 * Reusable Confirmation Modal (Radix Dialog) with built-in variant icons and async loading support.
 */
export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  variant = 'danger',
  title,
  subtitle,
  description,
  confirmLabel,
  cancelLabel,
  icon,
  loading = false,
}: ConfirmModalProps) {
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const meta = CONFIRM_VARIANT_META[variant];
  const Icon = icon || meta.icon;
  const busy = loading || submitting;

  const handleConfirm = async () => {
    if (busy) return;
    setSubmitting(true);
    try {
      await onConfirm();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-sm"
      footer={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="btn-glass h-7 px-2.5 disabled:opacity-45"
          >
            {cancelLabel || t.common.cancel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-normal disabled:opacity-50 transition-colors ${meta.btnClass}`}
          >
            {busy && <Loader2 className="h-3 w-3 animate-spin" />}
            <span>{confirmLabel || t.common.confirm}</span>
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${meta.badgeClass}`}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {description}
        </div>
      </div>
    </Modal>
  );
}
