type NamedLook = {
  ma: string;
  titleEn: string;
  titleVn: string;
  descriptionEn?: string;
  descriptionVn?: string;
};

export function displayName(product: NamedLook): string {
  return (product.titleEn.trim() || product.titleVn.trim() || product.ma).toUpperCase();
}

export function displayTitle(product: NamedLook): string {
  return `${product.ma}. ${displayName(product)}`;
}

/** English product copy for metadata and the primary description. */
export function displayDescription(product: NamedLook): string {
  return (product.descriptionEn ?? "").trim() || (product.descriptionVn ?? "").trim();
}

/**
 * Optional short Vietnamese flavor line under the primary description.
 * Never used for nav, CTAs, or metadata. Null when there is no Vietnamese
 * copy, or when the primary line already shows that same Vietnamese text —
 * `displayDescription` falls back to Vietnamese on a blank English row, and
 * printing it twice read as a duplicated paragraph.
 */
export function flavorVn(product: NamedLook): string | null {
  const vn = (product.descriptionVn ?? "").trim();
  const en = (product.descriptionEn ?? "").trim();
  if (!vn || vn === en || (!en && vn === displayDescription(product))) {
    return null;
  }
  return vn;
}
