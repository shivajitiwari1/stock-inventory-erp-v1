# Auth & Password Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Secure login with real password verification, add a Change Password modal in the sidebar, and remove demo credentials from the login page.

**Architecture:** New `/api/auth/login` endpoint verifies bcrypt password server-side. New `/api/auth/change-password` endpoint verifies current password then saves new hash. `AuthContext.login()` calls the login endpoint instead of fetching all users. A one-time script rehashes existing D1 user passwords to known defaults.

**Tech Stack:** bcryptjs, Next.js 15 App Router, Cloudflare D1 HTTP API, TypeScript

---

## Task 1: Install bcryptjs

**Files:**
- Modify: `package.json` (via npm)

- [ ] **Step 1: Install bcryptjs and its types**

```bash
cd "e:\Demo Website\Stock Inventory Management\stock-inventory-erp"
npm install bcryptjs
npm install --save-dev @types/bcryptjs
```

Expected: `added N packages`

- [ ] **Step 2: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add bcryptjs for password hashing"
```

---

## Task 2: Create Password Helpers

**Files:**
- Create: `lib/auth.ts`

- [ ] **Step 1: Create `lib/auth.ts`**

```typescript
import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 10;

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
```

- [ ] **Step 2: Commit**

```bash
git add lib/auth.ts
git commit -m "feat: add bcryptjs password hash/verify helpers"
```

---

## Task 3: Reset Existing User Passwords in D1

Existing users in D1 have unknown password formats. This one-time script sets them to known defaults so login works after the security fix.

**Files:**
- Create: `scripts/reset-passwords.mjs`

- [ ] **Step 1: Create `scripts/reset-passwords.mjs`**

```javascript
import https from 'https';
import bcrypt from 'bcryptjs';

const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
const DATABASE_ID = process.env.CLOUDFLARE_D1_DATABASE_ID;
const API_TOKEN = process.env.CLOUDFLARE_API_TOKEN;
if (!ACCOUNT_ID || !DATABASE_ID || !API_TOKEN) {
  console.error('Missing env vars: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, CLOUDFLARE_API_TOKEN');
  process.exit(1);
}

const agent = new https.Agent({ rejectUnauthorized: false });

async function d1Query(sql, params = []) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ sql, params });
    const req = https.request({
      hostname: 'api.cloudflare.com',
      path: `/client/v4/accounts/${ACCOUNT_ID}/d1/database/${DATABASE_ID}/query`,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_TOKEN}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
      agent,
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        const d = JSON.parse(data);
        if (!d.success) reject(new Error(d.errors?.[0]?.message || 'D1 error'));
        else resolve(d.result?.[0]?.results || []);
      });
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function main() {
  const users = await d1Query('SELECT id, email, role FROM users');
  console.log(`Found ${users.length} users`);

  for (const user of users) {
    const plain = user.role === 'ADMIN' ? 'Admin@123' : 'Pass@123';
    const hash = await bcrypt.hash(plain, 10);
    await d1Query('UPDATE users SET password = ? WHERE id = ?', [hash, user.id]);
    console.log(`✅ Reset password for ${user.email} → ${plain}`);
  }

  console.log('\n✅ All passwords reset. Log in with:');
  console.log('  Admin users  → Admin@123');
  console.log('  Other users  → Pass@123');
}

main().catch(e => { console.error('❌', e.message); process.exit(1); });
```

- [ ] **Step 2: Run the script**

```bash
cd "e:\Demo Website\Stock Inventory Management\stock-inventory-erp"
node --env-file=.env scripts/reset-passwords.mjs
```

Expected output:
```
Found 3 users
✅ Reset password for john@inventory.com → Admin@123
✅ Reset password for jane@inventory.com → Pass@123
✅ Reset password for bob@inventory.com → Pass@123

✅ All passwords reset.
```

- [ ] **Step 3: Commit**

```bash
git add scripts/reset-passwords.mjs
git commit -m "feat: add one-time password reset script for D1 users"
```

---

## Task 4: Create Login API Endpoint

**Files:**
- Create: `app/api/auth/login/route.ts`

- [ ] **Step 1: Create `app/api/auth/login/route.ts`**

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { verifyPassword } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json();

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    const rows = await d1Query<any>(
      'SELECT * FROM users WHERE email = ?',
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const user = rows[0];

    if (user.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Account is inactive' }, { status: 403 });
    }

    const passwordMatch = await verifyPassword(password, user.password);
    if (!passwordMatch) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    // Never return the password hash to the client
    const { password: _pw, ...safeUser } = user;
    // Parse permissions if stored as JSON string
    if (typeof safeUser.permissions === 'string') {
      try { safeUser.permissions = JSON.parse(safeUser.permissions); } catch { safeUser.permissions = null; }
    }

    return NextResponse.json(safeUser);
  } catch {
    return NextResponse.json({ error: 'Login failed' }, { status: 500 });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/auth/login/route.ts
git commit -m "feat: add secure login API endpoint with bcrypt verification"
```

---

## Task 5: Create Change Password API Endpoint

**Files:**
- Create: `app/api/auth/change-password/route.ts`

- [ ] **Step 1: Create `app/api/auth/change-password/route.ts`**

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { verifyPassword, hashPassword } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const { userId, currentPassword, newPassword } = await request.json();

    if (!userId || !currentPassword || !newPassword) {
      return NextResponse.json({ error: 'All fields are required' }, { status: 400 });
    }

    if (newPassword.length < 6) {
      return NextResponse.json({ error: 'New password must be at least 6 characters' }, { status: 400 });
    }

    const rows = await d1Query<any>('SELECT * FROM users WHERE id = ?', [userId]);
    if (rows.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const user = rows[0];
    const passwordMatch = await verifyPassword(currentPassword, user.password);
    if (!passwordMatch) {
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 400 });
    }

    const newHash = await hashPassword(newPassword);
    await d1Run(
      'UPDATE users SET password = ?, updatedAt = ? WHERE id = ?',
      [newHash, new Date().toISOString(), userId]
    );

    return NextResponse.json({ message: 'Password updated successfully' });
  } catch {
    return NextResponse.json({ error: 'Failed to update password' }, { status: 500 });
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/auth/change-password/route.ts
git commit -m "feat: add change-password API endpoint with current password verification"
```

---

## Task 6: Update AuthContext to Use Login Endpoint

**Files:**
- Modify: `components/AuthContext.tsx` (lines 66–81)

- [ ] **Step 1: Replace the `login` function in `components/AuthContext.tsx`**

Find and replace only the `login` function (lines 66–81). The rest of the file stays unchanged.

Old:
```typescript
const login = async (email: string, password: string): Promise<boolean> => {
  try {
    const response = await fetch('/api/users');
    const data = await response.json();
    const foundUser = data.users.find((u: User) => u.email === email);
    if (foundUser && foundUser.status === 'ACTIVE') {
      setUser(foundUser);
      localStorage.setItem('currentUser', JSON.stringify(foundUser));
      return true;
    }
    return false;
  } catch (error) {
    console.error('Login failed:', error);
    return false;
  }
};
```

New:
```typescript
const login = async (email: string, password: string): Promise<boolean> => {
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!response.ok) return false;
    const foundUser = await response.json();
    setUser(foundUser);
    localStorage.setItem('currentUser', JSON.stringify(foundUser));
    return true;
  } catch (error) {
    console.error('Login failed:', error);
    return false;
  }
};
```

- [ ] **Step 2: Commit**

```bash
git add components/AuthContext.tsx
git commit -m "fix: login now calls /api/auth/login with real password verification"
```

---

## Task 7: Remove Demo Section from Login Page

**Files:**
- Modify: `app/login/page.tsx`

- [ ] **Step 1: Remove `fillDemo` function and demo accounts block from `app/login/page.tsx`**

Remove the `fillDemo` function (lines 34–38):
```typescript
// DELETE THIS ENTIRE FUNCTION:
const fillDemo = (demoEmail: string) => {
  setEmail(demoEmail);
  setPassword('demo123');
  setError('');
};
```

Remove the entire demo accounts section (lines 125–151):
```tsx
// DELETE FROM HERE:
{/* Demo accounts */}
<div className="pt-2 border-t border-gray-100 dark:border-slate-700">
  <p className="text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide mb-3">
    Demo Accounts — click to fill
  </p>
  ...
</div>
// TO HERE (inclusive)
```

The final `app/login/page.tsx` should look like this (complete file):

```tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthContext';
import { FiMail, FiLock, FiLogIn, FiShield } from 'react-icons/fi';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const success = await login(email, password);
      if (success) {
        router.replace('/');
      } else {
        setError('Invalid email or password.');
      }
    } catch {
      setError('Login failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-900 flex items-center justify-center p-4">
      <div className="absolute top-20 left-20 w-72 h-72 bg-blue-500 rounded-full opacity-10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-20 right-20 w-96 h-96 bg-purple-500 rounded-full opacity-10 blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-md">
        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl overflow-hidden">

          <div className="bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-600 px-8 py-7">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 bg-white/20 rounded-xl">
                <FiShield className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white">Stock Inventory ERP</h1>
                <p className="text-blue-200 text-sm mt-0.5">Sign in to your account</p>
              </div>
            </div>
          </div>

          <div className="px-8 py-7 space-y-5">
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
                  <FiLock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                  <input
                    type="password"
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
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add app/login/page.tsx
git commit -m "feat: remove demo accounts section from login page"
```

---

## Task 8: Add Change Password Modal to Sidebar

**Files:**
- Modify: `components/Sidebar.tsx`

- [ ] **Step 1: Add `FiKey` to imports in `components/Sidebar.tsx`**

Change the react-icons import line from:
```typescript
import {
  FiMenu, FiX, FiHome, FiPackage, FiBox, FiTrendingUp,
  FiUsers, FiActivity, FiBarChart, FiAlertCircle,
  FiLogOut, FiLogIn, FiSun, FiMoon, FiRepeat,
  FiFileText, FiArrowUpRight, FiBriefcase, FiBell,
} from 'react-icons/fi';
```

To:
```typescript
import {
  FiMenu, FiX, FiHome, FiPackage, FiBox, FiTrendingUp,
  FiUsers, FiActivity, FiBarChart, FiAlertCircle,
  FiLogOut, FiLogIn, FiSun, FiMoon, FiRepeat,
  FiFileText, FiArrowUpRight, FiBriefcase, FiBell, FiKey,
} from 'react-icons/fi';
```

- [ ] **Step 2: Add `showChangePassword` state to `Sidebar` component**

After the existing state declarations (after line 18 `const [showLoginModal, setShowLoginModal] = useState(false);`), add:

```typescript
const [showChangePassword, setShowChangePassword] = useState(false);
const [cpCurrentPassword, setCpCurrentPassword] = useState('');
const [cpNewPassword, setCpNewPassword] = useState('');
const [cpConfirm, setCpConfirm] = useState('');
const [cpError, setCpError] = useState('');
const [cpSuccess, setCpSuccess] = useState('');
const [cpLoading, setCpLoading] = useState(false);
```

- [ ] **Step 3: Add `handleChangePassword` function inside the `Sidebar` component (before the return)**

```typescript
const handleChangePassword = async (e: React.FormEvent) => {
  e.preventDefault();
  setCpError('');
  setCpSuccess('');
  if (cpNewPassword.length < 6) {
    setCpError('New password must be at least 6 characters.');
    return;
  }
  if (cpNewPassword !== cpConfirm) {
    setCpError('New passwords do not match.');
    return;
  }
  setCpLoading(true);
  try {
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user!.id, currentPassword: cpCurrentPassword, newPassword: cpNewPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCpError(data.error || 'Failed to update password.');
    } else {
      setCpSuccess('Password updated successfully!');
      setCpCurrentPassword('');
      setCpNewPassword('');
      setCpConfirm('');
      setTimeout(() => { setShowChangePassword(false); setCpSuccess(''); }, 1500);
    }
  } catch {
    setCpError('Something went wrong. Please try again.');
  } finally {
    setCpLoading(false);
  }
};
```

- [ ] **Step 4: Add "Change Password" button in the user section of the sidebar**

Find the user section in the return JSX (around line 133). Replace the existing user block:

```tsx
{user ? (
  <div className="space-y-2">
    {showLabel && (
      <div className="px-4 py-2">
        <p className="font-medium text-sm text-gray-900 dark:text-slate-100 truncate">{user.name}</p>
        <p className="text-xs text-gray-500 dark:text-slate-400">{user.role.replace(/_/g, ' ')}</p>
      </div>
    )}
    <button
      onClick={logout}
      className="flex items-center gap-3 px-4 py-2.5 w-full text-left text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
    >
      <FiLogOut className="w-5 h-5 shrink-0" />
      {showLabel && <span className="text-sm">Logout</span>}
    </button>
  </div>
```

With:

```tsx
{user ? (
  <div className="space-y-2">
    {showLabel && (
      <div className="px-4 py-2">
        <p className="font-medium text-sm text-gray-900 dark:text-slate-100 truncate">{user.name}</p>
        <p className="text-xs text-gray-500 dark:text-slate-400">{user.role.replace(/_/g, ' ')}</p>
      </div>
    )}
    <button
      onClick={() => { setShowChangePassword(true); setCpError(''); setCpSuccess(''); }}
      className="flex items-center gap-3 px-4 py-2.5 w-full text-left text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
    >
      <FiKey className="w-5 h-5 shrink-0" />
      {showLabel && <span className="text-sm">Change Password</span>}
    </button>
    <button
      onClick={logout}
      className="flex items-center gap-3 px-4 py-2.5 w-full text-left text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
    >
      <FiLogOut className="w-5 h-5 shrink-0" />
      {showLabel && <span className="text-sm">Logout</span>}
    </button>
  </div>
```

- [ ] **Step 5: Add Change Password modal JSX at the bottom of the return (just before the closing `</>`)**

Add this just before `</> ` at the end of the Sidebar return:

```tsx
{showChangePassword && (
  <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-6">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">Change Password</h2>
        <button
          onClick={() => setShowChangePassword(false)}
          className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors"
        >
          <FiX className="w-5 h-5" />
        </button>
      </div>
      <form onSubmit={handleChangePassword} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Current Password</label>
          <input
            type="password"
            value={cpCurrentPassword}
            onChange={e => setCpCurrentPassword(e.target.value)}
            required
            className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Enter current password"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">New Password</label>
          <input
            type="password"
            value={cpNewPassword}
            onChange={e => setCpNewPassword(e.target.value)}
            required
            minLength={6}
            className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Min. 6 characters"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Confirm New Password</label>
          <input
            type="password"
            value={cpConfirm}
            onChange={e => setCpConfirm(e.target.value)}
            required
            className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Repeat new password"
          />
        </div>
        {cpError && (
          <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">{cpError}</p>
        )}
        {cpSuccess && (
          <p className="text-sm text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg px-3 py-2">{cpSuccess}</p>
        )}
        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            disabled={cpLoading}
            className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-2 rounded-lg transition-colors"
          >
            {cpLoading ? 'Updating...' : 'Update Password'}
          </button>
          <button
            type="button"
            onClick={() => setShowChangePassword(false)}
            className="flex-1 bg-gray-100 dark:bg-slate-700 hover:bg-gray-200 dark:hover:bg-slate-600 text-gray-700 dark:text-slate-300 font-semibold py-2 rounded-lg transition-colors"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  </div>
)}
```

- [ ] **Step 6: Commit**

```bash
git add components/Sidebar.tsx
git commit -m "feat: add Change Password modal to sidebar user section"
```

---

## Task 9: Build and Push

- [ ] **Step 1: Run build to verify no TypeScript errors**

```bash
cd "e:\Demo Website\Stock Inventory Management\stock-inventory-erp"
npm run build
```

Expected: `✓ Compiled successfully` with no TypeScript errors.

- [ ] **Step 2: Push to Vercel**

```bash
git push origin main
```

- [ ] **Step 3: Verify on live site**

1. Open `ssberp.ssgrouptech.com/login`
2. Confirm demo accounts section is gone
3. Try logging in with wrong password — should show "Invalid email or password."
4. Log in with `john@inventory.com` / `Admin@123`
5. Click "Change Password" in the sidebar
6. Enter wrong current password — should show error
7. Enter correct current password + new password — should succeed
