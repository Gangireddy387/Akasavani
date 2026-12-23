/**
 * Switches the #section of the page already open. The Next router changes the URL
 * without firing hashchange, which hash-driven pages (Admin) listen for.
 * Returns false when href is a different page and needs normal navigation.
 */
export function openHashOnSamePage(href: string): boolean {
  const { pathname, search, hash } = window.location;
  const url = new URL(href, window.location.origin);
  if (url.pathname !== pathname || url.search !== search || url.hash === hash) return false;
  // fromHub lets the back button return to the hub entry instead of adding a new one
  window.history.pushState({ fromHub: !hash }, "", `${url.pathname}${url.search}${url.hash}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  return true;
}

/** Leaves a #section for its page's hub. */
export function backToHub() {
  if ((window.history.state as { fromHub?: boolean } | null)?.fromHub) {
    window.history.back();
    return;
  }
  window.history.replaceState(null, "", window.location.pathname);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
