import { messengerHref } from "@/lib/messenger";

/**
 * Product Message only. Header and footer stay a plain m.me chat.
 * Missing size or color is left out. Nothing is invented.
 */
export function messengerAskSentence(
  ma: string,
  size: string | null,
  color: string | null,
): string {
  const code = ma.trim();
  let sentence = `Chị ơi, còn ${code}`;
  const sizeLabel = size?.trim();
  const colorLabel = color?.trim();
  if (sizeLabel) {
    sentence += ` size ${sizeLabel}`;
  }
  if (colorLabel) {
    sentence += ` màu ${colorLabel}`;
  }
  return `${sentence} không ạ?`;
}

/** Same m.me thread as today, opened directly, with the ask in the text field. */
export function messengerAskHref(
  pageUrl: string,
  ma: string,
  size: string | null,
  color: string | null,
): string {
  return messengerTextHref(pageUrl, messengerAskSentence(ma, size, color));
}

/**
 * Size help only. Blanks stay blanks — nothing is invented.
 * A selected size or color is appended, the same way the buy ask names them.
 */
export function messengerSizeAskSentence(
  ma: string,
  size: string | null,
  color: string | null,
): string {
  const code = ma.trim();
  let sentence = `Chị ơi, em cao ___ cm, nặng ___ kg. ${code} em nên lấy size nào ạ?`;
  const sizeLabel = size?.trim();
  const colorLabel = color?.trim();
  if (sizeLabel) {
    sentence += ` Size ${sizeLabel}.`;
  }
  if (colorLabel) {
    sentence += ` Màu ${colorLabel}.`;
  }
  return sentence;
}

export function messengerSizeAskHref(
  pageUrl: string,
  ma: string,
  size: string | null,
  color: string | null,
): string {
  return messengerTextHref(pageUrl, messengerSizeAskSentence(ma, size, color));
}

/** Drop a half of a pair so encodeURIComponent cannot throw URIError. */
function textForAskUrl(text: string): string {
  let out = "";
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += text[index] + text[index + 1];
        index += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      continue;
    }
    out += text[index];
  }
  return out;
}

function messengerTextHref(pageUrl: string, text: string): string {
  const base = messengerHref(pageUrl);
  if (!base) {
    return "";
  }
  // searchParams.set writes spaces as "+". decodeURIComponent leaves those
  // pluses in the Vietnamese ask, so the prefilled order is "Chị+ơi".
  return `${base}?text=${encodeURIComponent(textForAskUrl(text))}`;
}
