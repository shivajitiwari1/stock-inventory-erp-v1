'use client';

import { useState } from 'react';
import Link from 'next/link';

const input = 'w-full px-3 py-2.5 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      setSent(res.ok);
      setMessage(res.ok
        ? 'If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.'
        : (data.error ?? 'Could not process the request'));
    } catch {
      setSent(false);
      setMessage('Could not process the request');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-md bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 p-8 space-y-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Forgot password</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">Enter your account email. For security we always give the same answer.</p>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className={input} />
        {message && <p className="text-sm text-gray-600 dark:text-slate-300 bg-gray-50 dark:bg-slate-700/50 rounded-lg px-3 py-2">{message}</p>}
        <button type="submit" disabled={busy} className="w-full px-4 py-2.5 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">
          {busy ? 'Sending...' : 'Send reset link'}
        </button>
        {sent && <Link href="/reset-password" className="block text-center text-sm text-blue-600 hover:underline">I have a reset token</Link>}
        <Link href="/login" className="block text-center text-sm text-gray-500 hover:underline">Back to login</Link>
      </form>
    </main>
  );
}
