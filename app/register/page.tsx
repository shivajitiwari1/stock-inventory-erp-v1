'use client';

import { RegisterForm } from '@/components/public/PublicForms';

export default function RegisterPage() {
  return (
    <div className="relative overflow-hidden min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-900 flex items-center justify-center p-4 pb-24 sm:pb-20">
      <div className="absolute top-20 left-20 w-72 h-72 bg-blue-500 rounded-full opacity-10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-20 right-20 w-96 h-96 bg-purple-500 rounded-full opacity-10 blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-3xl py-10">
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl overflow-hidden animate-fade-up">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-600 px-8 py-7">
            <div className="flex items-center space-x-3">
              <div className="p-1.5 bg-white/20 rounded-xl">
                <img src="/brand-icon.svg" alt="" className="w-9 h-9 rounded-lg block" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white">Stock Inventory ERP</h1>
                <p className="text-blue-200 text-sm mt-0.5">Register your company</p>
              </div>
            </div>
          </div>

          <div className="px-8 py-7">
            <RegisterForm />
            <p className="mt-5 text-center text-sm text-gray-500 dark:text-slate-400">
              Already registered? <a href="/login" className="font-semibold text-blue-600 hover:underline">Company Login</a>
            </p>
          </div>
        </div>
      </div>

      {/* Bottom-left credit - company identity stays Medhavya */}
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
