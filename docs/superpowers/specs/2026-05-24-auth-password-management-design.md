# Auth & Password Management Design

## Goal
Secure the login system with real password verification, add a Change Password flow, and remove demo credentials from the login page.

## Architecture

### Password Hashing
Use `bcryptjs` (pure JS, no native bindings, works on Vercel serverless). All passwords stored as bcrypt hashes in the `users.password` column in D1.

### Login Flow
Replace the current insecure approach (fetching all users to the browser, ignoring password) with a server-side `/api/auth/login` endpoint that:
1. Finds user by email in D1
2. Verifies password with `bcrypt.compare`
3. Returns sanitised user object (no password field) on success

### Change Password Flow
Modal triggered from the user's name section in the Sidebar. Server-side endpoint `/api/auth/change-password` accepts `{ userId, currentPassword, newPassword }`, verifies current password, saves new bcrypt hash.

## Files

| File | Action | Purpose |
|------|--------|---------|
| `lib/auth.ts` | Create | `hashPassword(plain)` and `verifyPassword(plain, hash)` using bcryptjs |
| `app/api/auth/login/route.ts` | Create | POST — email + password → user object or 401 |
| `app/api/auth/change-password/route.ts` | Create | POST — userId + currentPassword + newPassword → 200 or error |
| `components/AuthContext.tsx` | Update | `login()` calls `/api/auth/login` instead of fetching all users |
| `app/login/page.tsx` | Update | Remove demo accounts section and fillDemo function |
| `components/Sidebar.tsx` | Update | Add "Change Password" button in user area at bottom |
| `scripts/reset-passwords.mjs` | Create | One-time script: hash all existing D1 user passwords to known defaults |

## API Contracts

### POST /api/auth/login
Request: `{ email: string, password: string }`
Response 200: `{ id, name, email, role, status, permissions }` (no password)
Response 401: `{ error: "Invalid credentials" }`
Response 403: `{ error: "Account is inactive" }`

### POST /api/auth/change-password
Request: `{ userId: string, currentPassword: string, newPassword: string }`
Response 200: `{ message: "Password updated successfully" }`
Response 400: `{ error: "Current password is incorrect" }`
Response 404: `{ error: "User not found" }`

## Password Rules
- Minimum 6 characters
- Validated client-side and server-side
- bcrypt salt rounds: 10

## Default Passwords (after reset-passwords script)
- Admin user: `Admin@123`
- All other users: `Pass@123`

## Change Password UI
- Location: bottom of Sidebar, click on user name/role area
- Modal fields: Current Password, New Password (min 6 chars), Confirm New Password
- Error shown inline if current password wrong or passwords don't match
- Success: modal closes, no redirect needed
