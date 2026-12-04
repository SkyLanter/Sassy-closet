export type LookChoices<TSize extends string> = {
  ma: string;
  colorId: string | null;
  sizeLetter: TSize | null;
};

/**
 * Color and size belong to one mã.
 * Opening another look must not keep the previous chip, or the Messenger
 * ask names a size and color the customer never chose on this look.
 */
export function retainLookChoices<TSize extends string>(
  ma: string,
  previous: LookChoices<TSize>,
): LookChoices<TSize> {
  if (previous.ma === ma) {
    return previous;
  }
  return { ma, colorId: null, sizeLetter: null };
}
