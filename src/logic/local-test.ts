/** Detection and constants for local test server conveniences. */
export const LOCAL_TEST_CASH = 100_000;
export const LOCAL_TEST_BONUS_KEY = 'dragon-tiger-hill-local-test-cash';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** True when running on a local test server (excluding automated `?e2e` runs). */
export function isLocalTest(
  hostname = typeof location === 'undefined' ? '' : location.hostname,
  search = typeof location === 'undefined' ? '' : location.search,
): boolean {
  const query = new URLSearchParams(search);
  if (query.has('e2e')) return false;
  return LOCAL_HOSTS.has(hostname) || query.has('local-test');
}

/** Lets the local test server re-grant the +100,000 HKD bonus after a game reset. */
export function clearLocalTestBonusFlag(): void {
  try {
    sessionStorage.removeItem(LOCAL_TEST_BONUS_KEY);
  } catch {
    // storage unavailable or blocked
  }
}
