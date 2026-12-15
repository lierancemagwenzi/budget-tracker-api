// URL prefix the whole app is served under, e.g. "/pill" when Apache proxies https://example.com/pill to this app.
// Set BASE_PATH in .env. Empty (the default) means the app is served from the root.
const raw = (process.env.BASE_PATH || '').trim();
export const BASE_PATH = raw && raw !== '/' ? `/${raw.replace(/^\/+|\/+$/g, '')}` : '';
