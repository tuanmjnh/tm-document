'use client';

import { motion } from 'motion/react';

export default function Loading() {
  return (
    <div className="min-h-dvh w-full flex flex-col items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120]">
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col items-center gap-5"
      >
        <div className="relative h-12 w-12">
          <img
            src="/icon.svg"
            alt="TM Document"
            className="h-12 w-12 rounded-lg shadow-sm"
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="flex flex-col items-center gap-2">
          <span className="text-sm font-medium tracking-tight text-slate-900 dark:text-slate-100">
            TM Document
          </span>
          <div className="h-1 w-40 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <motion.div
              className="h-full w-1/2 rounded-full bg-blue-600"
              animate={{ x: ['-100%', '220%'] }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
            />
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Đang tải không gian làm việc...
          </span>
        </div>
      </motion.div>
    </div>
  );
}
