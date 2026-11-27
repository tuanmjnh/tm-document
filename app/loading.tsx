'use client';

import { motion } from 'motion/react';

export default function Loading() {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120]">
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col items-center gap-5"
      >
        <div className="relative h-16 w-16">
          <img
            src="/icon.svg"
            alt="tm-document"
            className="h-16 w-16 rounded-2xl shadow-sm"
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="flex flex-col items-center gap-2">
          <span className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            tm-document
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
