'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import PasswordInput from '@/components/PasswordInput';
import { FiKey } from 'react-icons/fi';

const inputCls = 'w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-xl bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all';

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
    <div className="relative overflow-hidden min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-900 flex items-center justify-center p-4 pb-20">
      <div className="absolute top-20 left-20 w-72 h-72 bg-blue-500 rounded-full opacity-10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-20 right-20 w-96 h-96 bg-purple-500 rounded-full opacity-10 blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-md">
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-600 px-8 py-7">
            <div className="flex items-center space-x-3">
              <div className="p-1.5 bg-white/20 rounded-xl">
                <img src="/brand-icon.svg" alt="" className="w-9 h-9 rounded-lg block" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white">Stock Inventory ERP</h1>
                <p className="text-blue-200 text-sm mt-0.5">Set a new password</p>
              </div>
            </div>
          </div>

          <div className="px-8 py-7 space-y-5">
            <form onSubmit={submit} className="space-y-5">
              {done ? (
                <div className="bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-700 rounded-xl px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">
                  {message}
                </div>
              ) : (
                <>
                  <p className="text-sm text-gray-500 dark:text-slate-400">
                    Use the reset link from your email, or paste the reset token below.
                  </p>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5">
                      Reset token
                    </label>
                    <div className="relative">
                      <FiKey className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 z-10 pointer-events-none" />
                      <input
                        required
                        value={form.token}
                        onChange={(e) => setForm({ ...form, token: e.target.value })}
                        placeholder="Paste your reset token"
                        className={`${inputCls} pl-10`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5">
                      New password
                    </label>
                    <PasswordInput
                      required
                      minLength={8}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="New password (min 8 characters)"
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5">
                      Confirm new password
                    </label>
                    <PasswordInput
                      required
                      value={form.confirm}
                      onChange={(e) => setForm({ ...form, confirm: e.target.value })}
                      placeholder="Re-enter new password"
                      className={inputCls}
                    />
                  </div>

                  {message && (
                    <div className="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700 rounded-xl px-4 py-3 text-sm text-red-700 dark:text-red-400">
                      {message}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white font-semibold rounded-xl transition-all duration-200 shadow-lg hover:shadow-blue-500/25"
                  >
                    Update password
                  </button>
                </>
              )}
            </form>
          </div>

          <div className="px-6 pb-6 pt-1 text-center text-xs leading-relaxed text-gray-400 dark:text-slate-500 space-y-2">
            <p>
              <Link href={done ? '/login' : '/forgot-password'} className="text-blue-500 hover:underline">
                {done ? 'Go to sign in' : 'Request a new link'}
              </Link>
            </p>
            {!done && (
              <p>
                <Link href="/login" className="text-blue-500 hover:underline">Back to login</Link>
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom-left credit */}
      <p className="absolute bottom-4 left-6 select-none">
        <span className="credit-glow relative inline-flex items-center gap-2 overflow-hidden rounded-full border border-emerald-400/30 bg-emerald-950/50 px-4 py-2 text-sm backdrop-blur-sm">
          <span className="credit-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2" />
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          </span>
          <span className="text-slate-300">Product of</span>
          <span className="font-semibold text-emerald-300">Medhavya</span>
        </span>
      </p>
    </div>
  );
}
