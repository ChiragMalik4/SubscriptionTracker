/**
 * Route-param and navigation helpers shared by route files and screens. Pure: the router is
 * passed in, so nothing here depends on Expo Router.
 */

/**
 * A route param that must be one non-empty value (e.g. a subscription id). Malformed links can
 * leave it missing, empty or repeated (`?id=a&id=b` gives an array): those give `null`.
 */
export function singleParam(value: string | readonly string[] | undefined): string | null {
  if (typeof value !== 'string') return null;
  return value.trim() === '' ? null : value;
}

type BackRouter = {
  canGoBack: () => boolean;
  back: () => void;
  replace: (href: '/') => void;
};

/**
 * Leaves a screen safely: back when there is somewhere to go back to, otherwise (a deep link
 * opened on a cold start) to Home.
 */
export function goBackOrHome(router: BackRouter): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
