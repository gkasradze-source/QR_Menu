/**
 * Size presets for the dish editor, and reading a size off the end of a POS dish name.
 * Preset labels are written in English with the units the guest page translates (see labelTexts),
 * so "glass 150 ml" shows as "ჭიქა 150 მლ" and "Бокал 150 мл".
 */
import { sizeWord, splitMeasure } from './i18n';

export interface SizePresetGroup {
  id: string;
  title: string;
  /** one tap adds every label of a set */
  sets: { title: string; labels: string[] }[];
  labels: string[];
}

export const SIZE_PRESETS: SizePresetGroup[] = [
  {
    id: 'food', title: 'Food by weight',
    sets: [{ title: '200 g + 400 g', labels: ['200 g', '400 g'] }, { title: '300 g + 500 g', labels: ['300 g', '500 g'] }],
    labels: ['100 g', '150 g', '200 g', '250 g', '300 g', '350 g', '400 g', '500 g', '1 kg'],
  },
  {
    id: 'portion', title: 'Portions',
    sets: [{ title: 'Half + full', labels: ['half portion', 'full portion'] }],
    labels: ['half portion', 'full portion', 'portion', 'kids portion'],
  },
  {
    id: 'pieces', title: 'Pieces (khinkali, dumplings, sushi)',
    sets: [{ title: '1 pc + 5 pcs', labels: ['1 pc', '5 pcs'] }, { title: '5 + 10 pcs', labels: ['5 pcs', '10 pcs'] }],
    labels: ['1 pc', '3 pcs', '4 pcs', '5 pcs', '6 pcs', '8 pcs', '10 pcs'],
  },
  {
    id: 'round', title: 'Pizza and khachapuri',
    sets: [{ title: 'Small + medium + large', labels: ['small', 'medium', 'large'] }, { title: '30 + 40 cm', labels: ['30 cm', '40 cm'] }],
    labels: ['small', 'medium', 'large', '25 cm', '30 cm', '40 cm'],
  },
  {
    id: 'wine', title: 'Wine',
    sets: [
      { title: 'Glass + bottle', labels: ['glass', 'bottle'] },
      { title: 'Glass + bottle, with volume', labels: ['glass 150 ml', 'bottle 750 ml'] },
      { title: 'Glass + jug + bottle', labels: ['glass 150 ml', 'jug 0.5 L', 'bottle 750 ml'] },
    ],
    labels: ['glass', 'bottle', 'glass 150 ml', 'glass 125 ml', 'jug 0.5 L', 'jug 1 L', 'carafe 0.5 L', 'bottle 750 ml', 'bottle 375 ml'],
  },
  {
    id: 'beer', title: 'Beer',
    sets: [{ title: '0.33 + 0.4 + 0.5 L', labels: ['0.33 L', '0.4 L', '0.5 L'] }, { title: '0.3 + 0.5 L', labels: ['0.3 L', '0.5 L'] }],
    labels: ['0.3 L', '0.33 L', '0.4 L', '0.5 L', '1 L', '3 L'],
  },
  {
    id: 'spirits', title: 'Spirits and chacha',
    sets: [{ title: '50 ml + bottle', labels: ['50 ml', 'bottle 0.5 L'] }],
    labels: ['40 ml', '50 ml', '100 ml', 'bottle 0.5 L', 'bottle 0.7 L', 'bottle 1 L'],
  },
  {
    id: 'soft', title: 'Water, juice and lemonade',
    sets: [{ title: 'Glass + jug', labels: ['glass 250 ml', 'jug 1 L'] }],
    labels: ['glass 200 ml', 'glass 250 ml', '0.25 L', '0.33 L', '0.5 L', '1 L', 'jug 1 L', 'can 0.33 L'],
  },
  {
    id: 'coffee', title: 'Coffee and tea',
    sets: [{ title: 'Single + double', labels: ['single', 'double'] }, { title: 'Small + medium + large', labels: ['small', 'medium', 'large'] }],
    labels: ['single', 'double', 'small', 'medium', 'large', 'cup', 'pot'],
  },
];

/** Every preset label once, for the editor's suggestion list. */
export const ALL_PRESET_LABELS = [...new Set(SIZE_PRESETS.flatMap((g) => g.labels))];

const NUMBER = /^\d+(?:[.,]\d+)?$/;
/** A bare 0.33 / 0,5 at the end of a drink name is litres. */
const BARE_LITRES = /^0[.,]\d{1,3}$/;

/**
 * Whether a short text is a size: only size words, units and numbers, with at least one word or unit
 * ("glass", "0.5 L", "500ml", "ბოთლი", "1 ც"), or a bare 0.5 that means litres.
 * Returns the label to store, or null.
 */
export function asSizeLabel(text: string): string | null {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t || t.length > 24) return null;
  if (BARE_LITRES.test(t)) return `${t} L`;
  const toks = t.split(' ').flatMap(splitMeasure);
  let named = 0;
  for (const tok of toks) {
    if (NUMBER.test(tok)) continue;
    if (!sizeWord(tok)) return null;
    named++;
  }
  // a number must sit next to a unit or a word; "Pizza 4" is not a size
  return named > 0 ? t : null;
}

/**
 * Reads a size off the end of a POS dish name: "Saperavi (glass)", "Erdinger 0.5 L", "ხინკალი 1 ც",
 * "Borjomi, 0.5". Returns null when the name has no size at the end or nothing would be left.
 */
export function splitSizeFromName(name: string): { base: string; label: string } | null {
  const n = name.trim().replace(/\s+/g, ' ');
  const paren = /^(.*?)[\s,\-–—/]*[([]([^()[\]]+)[)\]]$/.exec(n);
  if (paren) {
    const label = asSizeLabel(paren[2]!);
    const base = paren[1]!.trim();
    if (label && base) return { base, label };
  }
  const toks = n.split(' ');
  for (let k = Math.min(3, toks.length - 1); k >= 1; k--) {
    const label = asSizeLabel(toks.slice(-k).join(' ').replace(/^[,\-–—/]+/, ''));
    const base = toks.slice(0, -k).join(' ').replace(/[\s,\-–—/]+$/, '');
    if (label && base) return { base, label };
  }
  return null;
}
