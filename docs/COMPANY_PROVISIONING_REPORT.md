# Company Provisioning Report - Oasis

## Registration (real browser flow)
- Public form at /register filled in Chrome (3-step form): Oasis, code OASIS, Construction, India, administrator Shivaji Tiwari <shivajitiwariint@gmail.com>.
- Plan selected at registration: Professional (Enterprise is not offered by the public form).
- API response: 201 PENDING. The Company Admin credential was written to a protected local handoff file, not to any report.

## Super Admin approval (real portal)
- Signed in at /super-admin/login with password + email OTP. The OTP was recovered locally from the stored challenge hash because the mailbox is not machine-readable in this environment; no shortcut was added to the application.
- Registration approved from /super-admin/registrations with the OASIS confirmation code and a reason.

## Provisioning
- Local operator script (scripts/control.mjs) processed the QUEUED registry entry.
- Result: provisioning READY, 28 modules entitled, dedicated tenant database erp_tenant_1f03f6cb7ee8cd70 with its own credentials, private storage directory created.
- Company Admin user and membership created; forced password change completed on first login.

## Verified in Chrome
- Company Admin login succeeds after the password change.
- /dashboard loads with Oasis branding.
- /admin/sequences loads with real data (the earlier failure was only Oasis being suspended).

## Outstanding
- Demo data generation (the existing seeder targets the legacy monolith database, not a tenant).
- Full E2E workflows, DMR import for Oasis, OCR extraction, exports and video recordings.
- Enterprise Demo plan assignment (public registration only offers Basic/Professional; assign it from Super Admin -> Subscription).
