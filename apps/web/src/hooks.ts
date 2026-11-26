import type { VersionStatus } from '@lomi/contracts';
import { useEffect, useState } from 'react';
import { IN_PROGRESS_STATUSES, POLL_INTERVAL_MS } from './constants';

export interface Route {
  page: 'landing' | 'queue' | 'document';
  documentId: string | null;
  version: number | undefined;
}

function parseHash(hash: string): Route {
  try {
    const [path = '', query = ''] = hash.replace(/^#/, '').split('?');
    const encodedId = /^\/documents\/([^/]+)$/.exec(path)?.[1];
    const version = Number(new URLSearchParams(query).get('version'));
    if (encodedId) return { page: 'document', documentId: decodeURIComponent(encodedId), version: version > 0 ? version : undefined };
    return { page: path === '/queue' ? 'queue' : 'landing', documentId: null, version: undefined };
  } catch (err: any) {
    console.error('route parse failed', err?.message);
    return { page: 'landing', documentId: null, version: undefined };
  }
}

export function documentHref(documentId: string, version?: number): string {
  try {
    return `#/documents/${encodeURIComponent(documentId)}${version ? `?version=${version}` : ''}`;
  } catch (err: any) {
    console.error('link build failed', err?.message);
    return '#/';
  }
}

export function navigateTo(href: string): void {
  try {
    window.location.hash = href;
  } catch (err: any) {
    console.error('navigation failed', err?.message);
  }
}

/** Polls only while something is still being extracted; otherwise the data is static until the user acts. */
export function pollWhileBusy(statuses: VersionStatus[]): number | false {
  try {
    return statuses.some((status) => IN_PROGRESS_STATUSES.includes(status)) ? POLL_INTERVAL_MS : false;
  } catch (err: any) {
    console.error('poll interval check failed', err?.message);
    return false;
  }
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      try {
        setRoute(parseHash(window.location.hash));
      } catch (err: any) {
        console.error('route update failed', err?.message);
      }
    };
    try {
      window.addEventListener('hashchange', onChange);
    } catch (err: any) {
      console.error('route listener failed', err?.message);
    }
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
