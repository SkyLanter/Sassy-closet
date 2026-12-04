/**
 * A visitor can type or paste any URL, so a percent escape can be invalid:
 * a lone `%`, a truncated UTF-8 sequence, or a bad byte. Such a path cannot
 * name a page. Next still decodes dynamic segments while matching a route and
 * throws its DecodeError, which `next start` answers as a bare 500 (and Vercel
 * as 400). The shop wants an ordinary 404 for a path no mã or category can own.
 *
 * `canonicalMaPath` / `canonicalCategoryPath` already treat an undecodable
 * segment as "not a shop path"; this lets the proxy answer before the router
 * reaches it.
 */
export function undecodablePathname(pathname: string): boolean {
  if (!pathname.includes("%")) {
    return false;
  }
  for (const segment of pathname.split("/")) {
    try {
      decodeURIComponent(segment);
    } catch {
      return true;
    }
  }
  return false;
}
