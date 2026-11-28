'use client';

import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { cn } from '@/lib/utils';

export const RadixPopover = PopoverPrimitive.Root;
export const RadixPopoverTrigger = PopoverPrimitive.Trigger;
export const RadixPopoverAnchor = PopoverPrimitive.Anchor;

export const RadixPopoverContent = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = 'end', sideOffset = 6, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      collisionPadding={8}
      className={cn(
        'glass-overlay z-[120] w-72 rounded-lg p-3 text-slate-900 shadow-xl outline-none dark:text-slate-100',
        className
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
RadixPopoverContent.displayName = PopoverPrimitive.Content.displayName;
