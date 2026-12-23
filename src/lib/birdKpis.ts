/**
 * Names, numbers and small text helpers for the 58 KPIs of the Master KPI Registry.
 * Shared by localKnowledgeEngine.ts and dataGuide.ts.
 *
 * This file is identical in bird-2035 and bird-validation-survey.
 */
import type { BirdData, KpiRecord } from './birdCorpus';

export const list = (items: string[]) => items.map((i) => `• ${i}`).join('\n');
export const joinAnd = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
export const PROPER = /^(?:Islamic|Shariah|Bangsamoro|Muslim|Mindanao|Negosyo|Basilan|Lanao|Maguindanao|Tawi|Cotabato|Marawi|Lamitan|Bongao|Al-|Agus|Polloc|Takaful|Waqf|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|I$)/;
export const lowerWord = (w: string) => (PROPER.test(w) || /^[^a-z]*[A-Z][^\s]*[A-Z\d]/.test(w) ? w : w.charAt(0).toLowerCase() + w.slice(1));
/** Lower-case the first word, unless it is a name or an abbreviation. */
export const lower = (s: string) => s.replace(/^\S+/, lowerWord);
/** Lower-case a whole title, for use inside a sentence. */
export const phrase = (s: string) => s.replace(/[^\s/]+/g, lowerWord);
export const YEARS = /\b20(?:2[4-9]|3[0-5])\b/g;
export const yearsIn = (s: string) => [...new Set(s.match(YEARS) ?? [])];

export const KPI_LINK = '[KPI registry](/kpi.html#bird-kpi-registry)';

/** Everyday names for each KPI, most specific first. */
export const KPI_NAMES: [RegExp, string][] = [
  [/realized (?:private )?investment|realised|actually (?:spent|invested)/i, 'BIRD-045'],
  [/realiz?s?ation rate/i, 'BIRD-046'],
  [/capital formation|gfcf/i, 'BIRD-047'],
  [/(?:scenario|planning) icor/i, 'BIRD-049'], [/\bicor\b|capital[- ]output/i, 'BIRD-048'],
  [/manufacturing (?:real )?(?:gva|growth|output)/i, 'BIRD-050'],
  [/agro-?processing/i, 'BIRD-051'],
  [/verified jobs/i, 'BIRD-052'], [/(?:cost|investment) per (?:verified )?job/i, 'BIRD-053'],
  [/diversif/i, 'BIRD-054'], [/private capital mobili/i, 'BIRD-055'], [/investor satisfaction/i, 'BIRD-056'],
  [/accreditation/i, 'BIRD-057'], [/functional readiness/i, 'BIRD-058'],
  [/halal[- ]certified (?:hospitality|hotels?|tourism)|halal hospitality/i, 'BIRD-035'],
  [/halal export/i, 'BIRD-030'],
  [/certif\w* (?:processing )?(?:time|days)|(?:time|days|long) .*halal cert/i, 'BIRD-015'],
  [/(?:halal )?certification officers|halal officers|halal auditors/i, 'BIRD-019'],
  [/halal[- ]certified|certified (?:msmes?|firms?|businesses|enterprises)|halal msmes?/i, 'BIRD-008'],
  [/islamic (?:bank(?:ing|s)?|finance) (?:branch|outlet)\w*/i, 'BIRD-036'],
  [/islamic finance professionals?/i, 'BIRD-020'],
  [/shariah[- ]compliant (?:products?|accounts?)|msme accounts/i, 'BIRD-037'],
  [/islamic bank\w*|islamic finance assets/i, 'BIRD-004'],
  [/financial inclusion|bank accounts?/i, 'BIRD-009'],
  [/carbon|green (?:economy )?revenue|\bpes\b/i, 'BIRD-005'],
  [/takaful/i, 'BIRD-039'], [/waqf/i, 'BIRD-038'],
  [/approvals?\b|approved investments?|investment (?:target|goal)s?/i, 'BIRD-002'],
  [/exports?\b/i, 'BIRD-003'],
  [/poverty|poor families/i, 'BIRD-006'],
  [/women/i, 'BIRD-043'], [/combatants?|reintegrat/i, 'BIRD-044'],
  [/\bjobs?\b|employment/i, 'BIRD-007'],
  [/dispar|growth gap between provinces/i, 'BIRD-010'],
  [/budget execution/i, 'BIRD-011'], [/coordination score/i, 'BIRD-012'], [/\bjmc\b/i, 'BIRD-013'],
  [/climate[- ]risk screen/i, 'BIRD-014'], [/digital procurement|digital licens/i, 'BIRD-016'],
  [/financial disclosure/i, 'BIRD-017'], [/functional literacy|\bliteracy/i, 'BIRD-018'],
  [/ipa staff|investment promotion staff/i, 'BIRD-021'], [/digital services/i, 'BIRD-022'],
  [/lgu staff/i, 'BIRD-023'], [/training regulations?/i, 'BIRD-024'],
  [/government offices/i, 'BIRD-027'], [/broadband|internet|connectivity rate/i, 'BIRD-025'],
  [/electrif\w*|electricity|households? with power/i, 'BIRD-026'],
  [/negosyo/i, 'BIRD-028'], [/touris(?:t|m)(?: arrivals?|s)?/i, 'BIRD-029'],
  [/digital(?:ly enabled)? msmes?/i, 'BIRD-031'], [/ecozone (?:investment )?pipeline/i, 'BIRD-032'],
  [/locators?/i, 'BIRD-033'], [/customs/i, 'BIRD-034'], [/cooperatives?/i, 'BIRD-040'],
  [/ntfp|non-timber/i, 'BIRD-041'], [/value chains?/i, 'BIRD-042'],
  [/\bgrdp\b|\bgdp\b|regional (?:economy|output)|size of (?:the )?economy|economy (?:size|target)/i, 'BIRD-001'],
];

export const plainName = (k: KpiRecord) => k.name
  .replace(/\s*\((?:[^)]*(?:₱|%|no\.|pp|days|\/10|M\b|5 provinces)[^)]*)\)\s*$/i, '')
  .replace(/^GRDP, five provinces$/, 'The regional economy (GRDP)')
  .trim();

export function kpiValue(v: number, unit: string): string {
  const tidy = (x: number, dp: number) => (Math.round(x * 10 ** dp) / 10 ** dp).toLocaleString('en-US');
  if (/^₱B/.test(unit)) return `₱${tidy(v, v >= 100 ? 0 : 1)}B`;
  if (/^₱M/.test(unit)) return `₱${tidy(v, 0)}M`;
  if (unit === '%') return `${tidy(v, v % 1 > 0.1 && v % 1 < 0.9 ? 1 : 0)}%`;
  if (unit === 'percentage points') return `${tidy(v, 1)} percentage points`;
  if (unit === 'score /10') return `${tidy(v, 1)} out of 10`;
  if (unit === 'days') return `${tidy(v, 0)} days`;
  if (/^million/.test(unit)) return `${tidy(v, 1)} million`;
  return v >= 1000 ? (Math.round(v / 100) * 100).toLocaleString('en-US') : tidy(v, 0);
}

/** The KPI a question is about: by registry code, by its exact name, or by an everyday name. */
export function kpiIn(d: BirdData, q: string): KpiRecord | undefined {
  const code = /\bbird[- ]?(0\d\d)\b/i.exec(q)?.[1];
  if (code) return d.kpis.find((k) => k.id === `BIRD-${code}`);
  const text = q.toLowerCase();
  const exact = d.kpis.filter((k) => text.includes(plainName(k).toLowerCase()))
    .sort((a, b) => plainName(b).length - plainName(a).length)[0];
  if (exact) return exact;
  const id = KPI_NAMES.find(([re]) => re.test(q))?.[1];
  return d.kpis.find((k) => k.id === id);
}
