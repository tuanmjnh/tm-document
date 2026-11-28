import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center p-6 text-center bg-[#f4f6fa] dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      <div className="glass-surface rounded-lg p-6 max-w-sm w-full space-y-3">
        <p className="font-mono-tabular text-xs text-blue-600 dark:text-blue-400 font-semibold">404</p>
        <h1 className="text-base font-semibold">Không tìm thấy trang</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Đường dẫn bạn truy cập không tồn tại trong TM Document.
        </p>
        <Link
          href="/"
          className="inline-flex h-8 items-center justify-center rounded-md bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
        >
          Về Tổng quan
        </Link>
      </div>
    </div>
  );
}
