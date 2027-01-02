'use client';

import { useState } from 'react';
import Link from 'next/link';

import { useAuth } from '@/components/AuthContext';
import PasswordInput from '@/components/PasswordInput';
import InstallApp from '@/components/InstallApp';
import { FiMail, FiLock, FiLogIn } from 'react-icons/fi';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const { login } = useAuth();


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const result = await login(email, password, 'tenant');
      if (result.ok) {
        try { sessionStorage.clear(); } catch {}
        window.location.replace('/dashboard');
      } else {
        setError(result.error ?? 'Check your email and password.');
      }
    } catch {
      setError('Login failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative overflow-hidden min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-900 flex items-center justify-center p-4 pb-20">
      <div className="absolute top-20 left-20 w-72 h-72 bg-blue-500 rounded-full opacity-10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-20 right-20 w-96 h-96 bg-purple-500 rounded-full opacity-10 blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-md">
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl overflow-hidden">

          {/* Header */}
          <div className="bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-600 px-8 py-6">
            <div className="flex items-center space-x-3">
              <div className="p-1.5 bg-white/20 rounded-xl">
                <img src="/brand-icon.svg" alt="" className="w-9 h-9 rounded-lg block" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white">Stock Inventory ERP</h1>
                <p className="text-blue-200 text-sm mt-0.5">Sign in to your account</p>
              </div>
            </div>
          </div>

          <div className="px-8 py-6 space-y-5">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <FiMail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email"
                    required
                    className="w-full pl-10 pr-4 py-3 border border-gray-300 dark:border-slate-600 rounded-xl bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <FiLock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 z-10 pointer-events-none" />
                  <PasswordInput
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    className="w-full pl-10 pr-4 py-3 border border-gray-300 dark:border-slate-600 rounded-xl bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                </div>
              </div>

              {error && (
                <div className="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700 rounded-xl px-4 py-3 text-sm text-red-700 dark:text-red-400">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white font-semibold rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 shadow-lg hover:shadow-blue-500/25"
              >
                {isLoading ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <FiLogIn className="w-5 h-5" />
                    <span>Sign In</span>
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="px-6 pb-6 pt-1 text-center text-xs leading-relaxed text-gray-600 dark:text-slate-400 space-y-2">
            <p>
              <Link href="/forgot-password" className="text-blue-700 dark:text-blue-300 underline">Forgot password?</Link>
              {' '} Contact your administrator if you still need help.
            </p>
            <p>
              Super admin?{' '}
              <a
                href="/super-admin/login"
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                Sign in as Super Admin
              </a>
            </p>
            <InstallApp className="mx-auto flex min-h-11 items-center gap-2 rounded-lg px-4 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-700" />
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