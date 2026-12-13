import type { Card } from '@skru/rules-engine';

export interface CardEffect {
  /** What fits on the card face at phone size. */
  short: string;
  /** The full sentence, used for the tooltip, the screen-reader label and the rules modal. */
  full: string;
}

const EFFECTS: Record<string, CardEffect> = {
  eye_master: {
    short: 'ورقة من كل خصم أو ورقتين منك',
    full: 'عين سيد: بص على ورقة من كل خصم أو ورقتين من عندك.',
  },
  swap: {
    short: 'بدّل ورقة مع خصم مقفولة',
    full: 'مبادلة: بدّل ورقة من عندك بورقة من خصم، الاتنين مقفولين.',
  },
  replica: {
    short: 'ارمي أي ورقة من إيدك',
    full: 'نسخة طبق الأصل: ارمي أي ورقة من إيدك على طول.',
  },
  '7': { short: 'بص على ورقة من عندك', full: '٧ و٨: بص على ورقة من عندك.' },
  '8': { short: 'بص على ورقة من عندك', full: '٧ و٨: بص على ورقة من عندك.' },
  '9': { short: 'بص على ورقة عند خصم', full: '٩ و١٠: بص على ورقة عند خصم.' },
  '10': { short: 'بص على ورقة عند خصم', full: '٩ و١٠: بص على ورقة عند خصم.' },
};

/** The action text for a card, or null for a plain number/face card. */
export function cardEffect(card: Card): CardEffect | null {
  if (card.specialType) return EFFECTS[card.specialType] ?? null;
  if (card.rank && EFFECTS[card.rank]) return EFFECTS[card.rank];
  return null;
}
