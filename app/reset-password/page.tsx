'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import PasswordInput from '@/components/PasswordInput';

const input = 'w-full px-3 py-2.5 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500';

export default function ResetPasswordPage() {
  const [form, setForm] = useState({ token: '', password: '', confirm: '' });
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token');
    if (token) setForm((current) => ({ ...current, token }));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirm) { setMessage('Passwords do not match'); return; }
    if (form.password.length < 8) { setMessage('Password must be at least 8 characters'); return; }
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: form.token.trim(), password: form.password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) { setDone(true); setMessage('Password updated. You can sign in now.'); }
    else setMessage(data.error ?? 'Could not reset password');
  };

  return (
    <main className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-md bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 p-8 space-y-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Reset password</h1>
        {done ? (
          <p className="text-sm text-gray-600 dark:text-slate-300 bg-gray-50 dark:bg-slate-700/50 rounded-lg px-3 py-2">{message}</p>
        ) : (
          <>
            <p className="text-sm text-gray-500 dark:text-slate-400">Use the reset link from your email, or paste the reset token below.</p>
            <input required value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} placeholder="Reset token" className={input} />
            <PasswordInput required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="New password (min 8 characters)" className={input} />
            <PasswordInput required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} placeholder="Confirm new password" className={input} />
            {message && <p className="text-sm text-gray-600 dark:text-slate-300 bg-gray-50 dark:bg-slate-700/50 rounded-lg px-3 py-2">{message}</p>}
            <button type="submit" className="w-full px-4 py-2.5 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg">Update password</button>
          </>
        )}
        <Link href={done ? '/login' : '/forgot-password'} className="block text-center text-sm text-blue-600 hover:underline">
          {done ? 'Go to sign in' : 'Request a new link'}
        </Link>
        {!done && <Link href="/login" className="block text-center text-sm text-gray-500 hover:underline">Back to login</Link>}
      </form>
    </main>
  );
}
