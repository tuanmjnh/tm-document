'use client';

import * as React from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Select = SelectPrimitive.Root;
export const SelectGroup = SelectPrimitive.Group;
export const SelectValue = SelectPrimitive.Value;

export const SelectTrigger = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Trigger
    ref={ref}
    className={cn(
      'flex h-8 w-full items-center justify-between gap-2 rounded-md border border-slate-200/90 dark:border-white/[0.08] bg-white/85 dark:bg-slate-950/75 px-2.5 text-xs text-slate-900 dark:text-slate-100 outline-none transition-colors focus:border-blue-500 disabled:cursor-not-allowed disabled:opacity-50 [&>span]:truncate',
      className
    )}
    {...props}
  >
    {children}
    <SelectPrimitive.Icon asChild>
      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
    </SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
));
SelectTrigger.displayName = SelectPrimitive.Trigger.displayName;

export const SelectContent = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>
>(({ className, children, position = 'popper', ...props }, ref) => (
  <SelectPrimitive.Portal>
    <SelectPrimitive.Content
      ref={ref}
      position={position}
      sideOffset={4}
      collisionPadding={10}
      className={cn(
        'glass-overlay z-[120] max-h-72 min-w-[8rem] max-w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-lg shadow-xl',
        position === 'popper' && 'min-w-[var(--radix-select-trigger-width)]',
        className
      )}
      {...props}
    >
      <SelectPrimitive.Viewport className="max-h-72 overflow-y-auto p-1">
        {children}
      </SelectPrimitive.Viewport>
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
));
SelectContent.displayName = SelectPrimitive.Content.displayName;

export const SelectItem = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Item
    ref={ref}
    className={cn(
      'relative flex min-h-7 w-full cursor-pointer items-center rounded-md py-1.5 pr-7 pl-2.5 text-xs leading-snug text-slate-800 outline-none select-none transition-colors focus:bg-slate-100/90 focus:text-slate-900 data-[disabled]:pointer-events-none data-[disabled]:opacity-40 dark:text-slate-200 dark:focus:bg-slate-800/90 dark:focus:text-white',
      className
    )}
    {...props}
  >
    <SelectPrimitive.ItemText>
      <span className="block whitespace-nowrap">{children}</span>
    </SelectPrimitive.ItemText>
    <span className="absolute right-2 flex h-3.5 w-3.5 items-center justify-center">
      <SelectPrimitive.ItemIndicator>
        <Check className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
      </SelectPrimitive.ItemIndicator>
    </span>
  </SelectPrimitive.Item>
));
SelectItem.displayName = SelectPrimitive.Item.displayName;

const EMPTY_SENTINEL = '__TM_EMPTY__';

interface ExtractedOption {
  value: string;
  label: string;
  disabled?: boolean;
}

function extractOptions(children: React.ReactNode, acc: ExtractedOption[] = []): ExtractedOption[] {
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === 'option') {
      const props = child.props as {
        value?: string | number;
        disabled?: boolean;
        children?: React.ReactNode;
      };
      const rawVal = props.value !== undefined ? String(props.value) : String(props.children ?? '');
      const labelText =
        typeof props.children === 'string' || typeof props.children === 'number'
          ? String(props.children)
          : React.Children.toArray(props.children)
              .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : ''))
              .join('');
      acc.push({
        value: rawVal === '' ? EMPTY_SENTINEL : rawVal,
        label: labelText || rawVal || '—',
        disabled: props.disabled,
      });
    } else if (child.type === React.Fragment || child.type === 'optgroup') {
      const props = child.props as { children?: React.ReactNode };
      extractOptions(props.children, acc);
    }
  });
  return acc;
}

export interface AppSelectProps {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: { target: { value: string } }) => void;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
  children?: React.ReactNode;
}

/**
 * Drop-in Radix Select wrapper accepting standard <option> children (same pattern as tm-admin).
 */
export function AppSelect({
  value,
  defaultValue,
  onChange,
  onValueChange,
  disabled,
  className,
  'aria-label': ariaLabel,
  children,
}: AppSelectProps) {
  const options = React.useMemo(() => extractOptions(children), [children]);

  const toRadix = (v: string | number | undefined) => {
    if (v === undefined) return undefined;
    const s = String(v);
    return s === '' ? EMPTY_SENTINEL : s;
  };

  const handleChange = (next: string) => {
    const actual = next === EMPTY_SENTINEL ? '' : next;
    onValueChange?.(actual);
    onChange?.({ target: { value: actual } });
  };

  return (
    <Select
      value={toRadix(value)}
      defaultValue={toRadix(defaultValue)}
      onValueChange={handleChange}
      disabled={disabled}
    >
      <SelectTrigger className={cn('h-8', className)} aria-label={ariaLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((opt, idx) => (
          <SelectItem key={`${opt.value}:${idx}`} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
