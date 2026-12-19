# Deployment & Cost-Protection Checklist (future, local templates only)

> **Status: NOT DEPLOYED.** Everything in this document is a template for a future
> authorized deployment. Nothing here has been applied to any cloud service.

## Target future hosting

| Item | Value |
|---|---|
| Provider | AWS Lightsail, Mumbai region (`ap-south-1`) |
| Initial size | 2 GB RAM / 2 vCPU / 60 GB SSD |
| Upgrade rule | 4 GB only after load testing or real usage requires it |
| Database | Single local MariaDB server: platform DB + per-company DBs |
| Scaling | None automatic; no infrastructure is ever purchased automatically |

## Application-level protections (implemented locally)

| Protection | Implementation |
|---|---|
| Global / per-user / per-company / per-IP API rate limits | `lib/costProtection.ts` + `proxy.ts` (fixed window, configurable) |
| Login throttling | `lib/rateLimit.ts` in the login route |
| Trusted-proxy IP handling | `TRUSTED_PROXY=true` only behind nginx/Cloudflare |
| File upload limits | Attachment routes: 15 MB, magic-byte validation |
| Excel import limits | DMR importer validates size / rows / cells |
| Connection pool bounds | `lib/d1.ts` bounded pool |
| Pagination cap | `parsePagination` max 100 rows |
| Bounded expensive work | Report / OCR / backup semaphores; backpressure returns 429/503 |
| Duplicate request prevention | Idempotency keys on stock posting |
| Private caching | All API responses `Cache-Control: private, no-store` |
| Emergency degradation | Configurable thresholds; mode switch in Cost Protection page |
| Log/disk protection | Private storage + backup dirs, size monitored on dashboard |

Emergency thresholds (configurable, default): 60% notify, 75% restrict expensive
operations, 90% pause exports / OCR / bulk imports. Committed stock transactions
are never interrupted, and no data or backup is ever deleted automatically.

## Nginx template (origin server)

```nginx
# /etc/nginx/sites-available/erp
limit_req_zone $binary_remote_addr zone=erp_api:10m rate=10r/s;
limit_conn_zone $binary_remote_addr zone=erp_conn:10m;

server {
    listen 127.0.0.1:8080 ssl;          # TLS terminated here; app stays on loopback
    server_name erp.example.internal;
    client_max_body_size 20m;

    limit_conn erp_conn 20;

    location /api/ {
        limit_req zone=erp_api burst=30 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 60s;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
    }

    # Never expose the database
    location ~ ^/(phpmyadmin|mysql) { deny all; }
}
```

Set `TRUSTED_PROXY=true` in the app environment **only** when nginx/Cloudflare is
actually in front of it; otherwise forwarded headers are ignored (anti-spoofing).

## Cloudflare (Free plan) checklist

- [ ] DNS proxied (orange cloud) for the public hostname
- [ ] SSL/TLS mode Full (strict) with a valid origin certificate
- [ ] WAF managed rules enabled (Free tier set)
- [ ] Rate-limiting rules for `/api/auth/login` and `/api/*`
- [ ] Origin protection: Cloudflare Tunnel or firewall allowlist of Cloudflare IPs only
- [ ] Bot Fight Mode enabled
- [ ] Cache rules: never cache `/api/*` (responses are `private, no-store` anyway)

## AWS / infrastructure guardrails

- [ ] Root account MFA enabled
- [ ] IAM user with least privilege (no `AdministratorAccess`)
- [ ] Deny billing/infra-creation beyond project tags where the org allows SCPs
- [ ] AWS Budgets alert (e.g. monthly budget with 60/75/90% notifications)
- [ ] Project spend limit configured where supported
- [ ] Lightsail instance firewall: 22 (SSH key only), 443 from Cloudflare only
- [ ] SSH key authentication; password login disabled
- [ ] MariaDB bound to 127.0.0.1 only
- [ ] Monitoring: CPU / RAM / disk alarms, billing anomaly detection
- [ ] Backups stored on Lightsail disk snapshot + local encrypted archive with retention

## Local verification already performed

- Excessive requests → HTTP 429 with `Retry-After` (`tests/security/cost-protection.mjs`, 10/10)
- One user's burst does not block another user (per-user buckets)
- Emergency restriction blocks reports with 503, clears immediately
- Out-of-range quotas rejected (400)
- Metrics endpoint reports local measurements only; provider billing explicitly disconnected
- API responses `private, no-store`
