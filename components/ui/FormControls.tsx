'use client';

import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

interface CharCounterProps {
  current: number;
  max?: number;
  className?: string;
}

export function CharCounter({ current, max, className }: CharCounterProps) {
  const ratio = max && max > 0 ? current / max : 0;
  const colorClass =
    max && current >= max
      ? 'text-red-600 dark:text-red-400'
      : max && ratio >= 0.85
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-slate-400 dark:text-slate-500';

  return (
    <span className={cn('font-mono-tabular text-[10px] leading-none select-none', colorClass, className)}>
      {max ? `${current.toLocaleString()}/${max.toLocaleString()}` : `${current.toLocaleString()} ký tự`}
    </span>
  );
}

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  showCount?: boolean;
  inputSize?: 'sm' | 'md';
  containerClassName?: string;
}

/**
 * Compact Linear Flat Glass TextInput with built-in character limit & live counter.
 */
export function TextInput({
  label,
  hint,
  error,
  leftIcon,
  rightSlot,
  showCount = true,
  maxLength = 200,
  value,
  defaultValue,
  inputSize = 'sm',
  containerClassName,
  className,
  ...rest
}: TextInputProps) {
  const strValue =
    typeof value === 'string'
      ? value
      : typeof value === 'number'
      ? String(value)
      : typeof defaultValue === 'string'
      ? defaultValue
      : '';
  const currentLength = strValue.length;

  return (
    <div className={cn('space-y-1', containerClassName)}>
      {(label || (showCount && maxLength > 0)) && (
        <div className="flex items-center justify-between gap-2">
          {label ? (
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
              {label}
            </label>
          ) : (
            <span />
          )}
          {showCount && <CharCounter current={currentLength} max={maxLength} />}
        </div>
      )}

      <div className="relative flex items-center">
        {leftIcon && (
          <span className="pointer-events-none absolute left-2.5 text-slate-400 flex items-center">
            {leftIcon}
          </span>
        )}
        <input
          {...rest}
          value={value}
          defaultValue={defaultValue}
          maxLength={maxLength}
          className={cn(
            'w-full rounded-md border bg-white/85 dark:bg-slate-950/75 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:outline-none focus:border-blue-500 dark:focus:border-blue-500 disabled:opacity-50',
            error
              ? 'border-red-400 dark:border-red-700'
              : 'border-slate-200/90 dark:border-white/[0.08]',
            inputSize === 'sm' ? 'h-8 text-xs' : 'h-9 text-sm',
            leftIcon ? 'pl-8' : 'px-2.5',
            rightSlot ? 'pr-8' : 'pr-2.5',
            className
          )}
        />
        {rightSlot && (
          <span className="absolute right-2 flex items-center">{rightSlot}</span>
        )}
      </div>

      {(error || hint) && (
        <p
          className={cn(
            'text-[10px]',
            error ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'
          )}
        >
          {error || hint}
        </p>
      )}
    </div>
  );
}

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  showCount?: boolean;
  containerClassName?: string;
}

/**
 * Compact Linear Flat Glass TextArea with built-in character limit & live counter.
 */
export function TextArea({
  label,
  hint,
  error,
  showCount = true,
  maxLength = 10000,
  value,
  defaultValue,
  containerClassName,
  className,
  ...rest
}: TextAreaProps) {
  const strValue =
    typeof value === 'string'
      ? value
      : typeof value === 'number'
      ? String(value)
      : typeof defaultValue === 'string'
      ? defaultValue
      : '';
  const currentLength = strValue.length;

  return (
    <div className={cn('flex flex-col space-y-1 min-h-0', containerClassName)}>
      {(label || showCount) && (
        <div className="flex items-center justify-between gap-2 shrink-0">
          {label ? (
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
              {label}
            </label>
          ) : (
            <span />
          )}
          {showCount && <CharCounter current={currentLength} max={maxLength} />}
        </div>
      )}

      <textarea
        {...rest}
        value={value}
        defaultValue={defaultValue}
        maxLength={maxLength}
        className={cn(
          'w-full rounded-md border bg-white/85 dark:bg-slate-950/75 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:outline-none focus:border-blue-500 dark:focus:border-blue-500 disabled:opacity-50',
          error
            ? 'border-red-400 dark:border-red-700'
            : 'border-slate-200/90 dark:border-white/[0.08]',
          className
        )}
      />

      {(error || hint) && (
        <p
          className={cn(
            'text-[10px] shrink-0',
            error ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'
          )}
        >
          {error || hint}
        </p>
      )}
    </div>
  );
}
