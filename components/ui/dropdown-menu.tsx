'use client';

import * as React from 'react';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import { cn } from '@/lib/utils';

export const RadixDropdownMenu = DropdownMenuPrimitive.Root;
export const RadixDropdownMenuTrigger = DropdownMenuPrimitive.Trigger;

export const RadixDropdownMenuContent = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>
>(({ className, align = 'end', sideOffset = 6, ...props }, ref) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      collisionPadding={8}
      className={cn(
        'glass-overlay z-[120] min-w-[11rem] overflow-hidden rounded-lg p-1 shadow-xl outline-none',
        className
      )}
      {...props}
    />
  </DropdownMenuPrimitive.Portal>
));
RadixDropdownMenuContent.displayName = DropdownMenuPrimitive.Content.displayName;

export const RadixDropdownMenuItem = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & {
    danger?: boolean;
  }
>(({ className, danger, ...props }, ref) => (
  <DropdownMenuPrimitive.Item
    ref={ref}
    className={cn(
      'flex h-7 cursor-pointer items-center gap-2 rounded-md px-2.5 text-xs font-medium outline-none select-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
      danger
        ? 'text-red-600 focus:bg-red-50 dark:text-red-400 dark:focus:bg-red-950/40'
        : 'text-slate-700 focus:bg-slate-100/90 focus:text-slate-900 dark:text-slate-200 dark:focus:bg-slate-800/90 dark:focus:text-white',
      className
    )}
    {...props}
  />
));
RadixDropdownMenuItem.displayName = DropdownMenuPrimitive.Item.displayName;
