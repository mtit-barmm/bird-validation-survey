import type { BeforeSendEvent } from '@vercel/analytics/react';

/**
 * Vercel Web Analytics must count pages, not record what an address carries. Sign-in codes, reset tokens and
 * search terms travel in the query or hash, and a shared plan's link is its key, so both are removed first.
 * public/analytics.js applies the same rule to the static pages.
 */
export function cleanAnalyticsEvent(event: BeforeSendEvent): BeforeSendEvent {
  const url = event.url.split(/[?#]/)[0].replace(/\/(shared?)\/[^/]+/, '/$1/[link]');
  return { ...event, url };
}
