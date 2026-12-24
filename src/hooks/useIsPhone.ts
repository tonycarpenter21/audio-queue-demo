import { useSyncExternalStore } from 'react';

/**
 * The phone layout's breakpoint, for layout that changes markup: a narrow screen, or a short one
 * (a phone on its side). The stylesheets use the same pair:
 * `@media (width <= 800px), (height <= 500px)`.
 */
const PHONE_QUERY: string = '(max-width: 800px), (max-height: 500px)';

const subscribe = (onChange: () => void): (() => void) => {
  const query: MediaQueryList = window.matchMedia(PHONE_QUERY);
  query.addEventListener('change', onChange);
  return (): void => query.removeEventListener('change', onChange);
};

const isPhone = (): boolean => window.matchMedia(PHONE_QUERY).matches;

/** Whether the page is phone-sized. Follows rotation and window resizing. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, isPhone, isPhone);
}
