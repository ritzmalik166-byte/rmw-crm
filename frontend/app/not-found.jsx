import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="auth-v3 relative flex min-h-screen flex-col items-center justify-center p-6 text-center">
      <div className="relative">
        <p className="font-mono text-[13px] font-medium text-zinc-400">Error 404</p>
        <h1 className="mt-2 text-[22px] font-semibold tracking-[-0.02em] text-zinc-900">Page not found</h1>
        <p className="mt-1.5 text-[14px] text-zinc-500">The link may be old, or you may not have access to it.</p>
        <Link href="/crm/dashboard" className="mt-6 inline-flex h-9 items-center rounded-lg bg-[#2464d4] px-4 text-[13.5px] font-medium text-white shadow-sm hover:bg-[#1c54b8]">Back to the CRM</Link>
      </div>
    </div>
  );
}
