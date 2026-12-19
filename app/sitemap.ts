import type { MetadataRoute } from 'next';

const BASE = process.env.APP_URL ?? 'http://localhost:3000';

/** Only public pages are listed - admin, ERP and tenant pages are never indexed. */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const routes = ['', '/features', '/industries', '/pricing', '/about', '/support', '/contact', '/register', '/demo',
    '/legal/privacy', '/legal/terms', '/legal/subscription', '/legal/refund', '/legal/retention', '/legal/cookie'];
  return routes.map((route) => ({
    url: `${BASE}${route}`,
    lastModified: now,
    changeFrequency: route === '' ? 'weekly' : 'monthly',
    priority: route === '' ? 1 : 0.6,
  }));
}
