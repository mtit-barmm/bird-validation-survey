/**
 * Any KPI asked for any place: "How many halal-certified MSMEs does Basilan need?"
 *
 * BIRD sets its targets for the whole region. A province or a town is where a KPI is
 * observed or delivered, not a share of the target. So an answer here always says that
 * first, gives the regional figure as regional, and then what the sources do hold for
 * the place: its mapped sites, its own latest figure if one is published, and where to
 * read more. It never divides a regional target between provinces.
 *
 * Sources: the Master KPI Registry (targets and mapped sites), the location file
 * (economic activity) and the province dashboards (local figures), all in corpus.json.
 *
 * CLP: LP1–LP5 (through the KPIs).
 *
 * This file is identical in bird-2035 and bird-validation-survey.
 */
import { tokens, type BirdData, type KpiRecord } from './birdCorpus';
import { joinAnd, kpiIn, kpiValue, list, lower, plainName, yearsIn } from './birdKpis';

interface Reply { text: string; prompts: string[]; found: boolean }
type Site = BirdData['sites'][number];
interface Place {
  /** Name used in a sentence. */
  name: string;
  /** Province of the registry's crosswalk. */
  province: string;
  /** Mapped sites inside the place. */
  sites: Site[];
  /** A town or site, not a whole province. */
  small: boolean;
}

const OUTLOOK: Record<string, string> = {
  'Basilan': '/basilan-outlook.html',
  'Lanao del Sur': '/lanao-delsur-outlook.html',
  'Maguindanao del Norte': '/maguindanao-delnorte-outlook.html',
  'Maguindanao del Sur': '/maguindanao-delsur-outlook.html',
  'Special Geographic Area': '/sga-outlook.html',
  'Tawi-Tawi': '/tawi-tawi-outlook.html',
};
const PROVINCE_NAMES: [RegExp, string][] = [
  [/\bbasilan\b/i, 'Basilan'],
  [/\blanao(?: del sur)?\b|\blds\b/i, 'Lanao del Sur'],
  [/\bmaguindanao del norte\b|\bmdn\b/i, 'Maguindanao del Norte'],
  [/\bmaguindanao del sur\b|\bmds\b/i, 'Maguindanao del Sur'],
  [/\bsga\b|\bspecial geographic(?: area)?\b/i, 'Special Geographic Area'],
  [/\btawi[\s-]*tawi\b/i, 'Tawi-Tawi'],
];
const SITE_NAMES: [RegExp, string][] = [
  [/\bpolloc\b/i, 'LOC-115'],
  [/\bhalal park\b|\bwow matanog\b/i, 'LOC-119'],
  [/\bport of lamitan\b|\blamitan port\b/i, 'Port of Lamitan'],
  [/\bagus\b/i, 'Agus I Hydroelectric Plant'],
  [/\blig[au]wasan marsh\b|\bliguasan\b/i, 'Liguasan Marsh'],
];

const named = (n: string) => (n === 'Special Geographic Area' ? `the ${n}` : n);
const shortTown = (n: string) => n.replace(/^City of /, '');
const has = (q: string, name: string) => new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[ -]/g, '[ -]')}(?![\\w-])`, 'i').test(q);

/** Provinces, towns and mapped sites named in a question, the most exact name first. */
export function placesIn(d: BirdData, q: string): Place[] {
  const sites = SITE_NAMES.flatMap(([re, key]) => (re.test(q) ? d.sites.filter((s) => s.id === key || s.name === key) : []));
  if (sites.length) return sites.map((s) => ({ name: /Marsh|Plant|Port$|SEZ/.test(s.name) || /^Port of/.test(s.name) ? `the ${s.name}` : s.name, province: s.province, sites: [s], small: true }));
  const towns = d.towns.filter((t) => has(q, shortTown(t.name)))
    .filter((t, _, all) => !all.some((o) => o !== t && shortTown(o.name).length > shortTown(t.name).length && has(shortTown(o.name), shortTown(t.name))));
  const small = towns.map((t): Place => ({
    name: /^City of /.test(t.name) ? `${shortTown(t.name)} City` : t.name, province: t.province, small: true,
    sites: d.sites.filter((s) => s.province === t.province && (s.town === t.name || has(s.name, shortTown(t.name)))),
  }));
  let names = PROVINCE_NAMES.filter(([re]) => re.test(q)).map(([, n]) => n);
  if (!names.some((n) => /^Mag/.test(n)) && /\bmaguindanao\b/i.test(q)) names = [...names, 'Maguindanao del Norte', 'Maguindanao del Sur'];
  const whole = names.filter((n) => !small.some((t) => t.province === n))
    .map((n): Place => ({ name: named(n), province: n, sites: d.sites.filter((s) => s.province === n), small: false }));
  return [...small, ...whole];
}

const inSentence = (k: KpiRecord) => (k.id === 'BIRD-001' ? 'the regional economy (GRDP)' : lower(plainName(k)));
const rowLink = (k: KpiRecord) => `[KPI registry, ${k.id}](/kpi.html#bird-kpi-registry:~:text=${k.id.replace('-', '%2D')})`;
const outlookLink = (province: string) => `[${province} outlook](${OUTLOOK[province]}#bird-kpi-sites)`;
const target = (k: KpiRecord) => lower(k.targetText!.replace(/^≤\s*/, 'no more than '));
const isTotal = (k: KpiRecord) => k.unit === 'count' || /^₱|^million/.test(k.unit);

/** A figure that is really about the place, if one is published. */
function localFigure(d: BirdData, k: KpiRecord, p: Place): string | null {
  const r = d.provinces[p.province];
  const own = p.small ? `For ${named(p.province)} as a whole, ` : '';
  if (k.id === 'BIRD-006') {
    if (r?.poverty2025 === undefined) return `The PSA has not published a separate poverty estimate for ${named(p.province)}.`;
    return `${own ? `${own}**${r.poverty2025.toFixed(1)}%**` : `**${r.poverty2025.toFixed(1)}%**`} of families were poor in 2025, and ${r.poverty2023!.toFixed(1)}% in 2023 (PSA).${p.province === 'Lanao del Sur' ? ' This estimate has a wide margin of error.' : ''}`;
  }
  if (k.id === 'BIRD-001') return r?.gdp2023 ? `${own}${own ? 'the' : 'The'} economy was **${r.gdp2023}** in 2023 ([Report, Chapter 2](/report/Chapter2.html)).` : null;
  const x = r?.kpis?.[k.id];
  if (!x?.value) return null;
  const src = x.source ? ` (${x.url ? `[${x.source}](${x.url})` : x.source})` : '';
  return `${own}**${x.value}** ${x.note}${src}. This is a local figure, not a count towards the regional target.`;
}

function sitesLine(d: BirdData, k: KpiRecord, p: Place): string {
  const all = (k.sites ?? []).map((id) => d.sites.find((s) => s.id === id)!).filter(Boolean);
  const here = all.filter((s) => p.sites.includes(s));
  const role = (s: Site) => (s.id === k.primary ? 'the main site' : 'a supporting site');
  const work = k.activity ? ` The work linked to it is ${lower(k.activity)}.` : '';
  if (here.length) {
    const rest = all.filter((s) => !here.includes(s));
    const self = p.small && here.length === 1 && p.name.includes(shortTown(here[0].name));
    return `BIRD maps this KPI to ${self ? `${p.name} as ${role(here[0])}` : joinAnd(here.map((s) => `**${s.name}** (${role(s)})`))}.${rest.length ? ` The other ${rest.length > 1 ? 'sites are' : 'site is'} ${joinAnd(rest.map((s) => `${s.name} (${s.province})`))}.` : ''}${work}`;
  }
  const near = p.small ? all.filter((s) => s.province === p.province) : [];
  return `BIRD does not map this KPI to a site in ${p.name}.${near.length ? ` The nearest link in the province is ${joinAnd(near.map((s) => s.name))}.` : all.length ? ` Its mapped sites are ${joinAnd(all.map((s) => `${s.name} (${s.province})`))}.` : ''}`;
}

function kpiInPlaces(d: BirdData, k: KpiRecord, places: Place[], q: string): Reply {
  const where = joinAnd(places.map((p) => `**${p.name}**`));
  const parts: string[] = [];
  if (k.years && k.targetText) {
    const asked = yearsIn(q).filter((y) => k.years![y] !== undefined && y !== '2035');
    parts.push(`BIRD has no separate ${AIM.test(q) ? 'target' : 'count or target'} for ${where}. The target for **${inSentence(k)}** is set for the whole region: **${target(k)}** by 2035.`);
    parts.push(`**For all of BARMM**\n${list([
      `Starting figure: ${lower(k.baselineText!)}`,
      ...(asked.length ? asked : ['2028', '2030']).map((y) => `Planned for ${y}: ${kpiValue(k.years![y], k.unit)}`),
      `Target for 2035: ${target(k)}`,
    ])}\n\n${isTotal(k)
      ? `These figures count the five provinces and the Special Geographic Area together. They are not ${places.length > 1 ? 'the number for any one place' : `the number for ${places[0].name}`}.`
      : `These figures describe the region as a whole. They are not ${places.length > 1 ? 'a target for any one place' : `a target for ${places[0].name}`}.`}`);
  } else {
    parts.push(`BIRD tracks **${inSentence(k)}** (${k.id}), but it has not set a target yet, for the region or for ${where}.`);
  }
  for (const p of places) {
    const focus = d.provinces[p.province]?.kpis?.[k.id]?.focus;
    const own = localFigure(d, k, p);
    parts.push(`**What BIRD holds for ${p.name}**\n${list([
      ...(own ? [own] : []),
      sitesLine(d, k, p),
      ...(focus ? [`Local focus${p.small ? ` in ${named(p.province)}` : ''}: ${lower(focus)}.`] : []),
    ])}`);
  }
  const provinces = [...new Set(places.map((p) => p.province))];
  parts.push(`Yearly figures are planning values, and mapped sites are planning locations, not approved projects. Source: ${rowLink(k)} and the ${joinAnd(provinces.map(outlookLink))}`);
  const meaning = `What does the ${inSentence(k).replace(/^the /, '')} figure mean?`;
  return { text: parts.join('\n\n'), prompts: [meaning, `Which KPIs are linked to ${named(provinces[0])}?`, `What are the investment opportunities in ${named(provinces[0])}?`], found: true };
}

/** "Which KPIs are linked to Basilan?", "What are the targets for Tawi-Tawi?" */
function kpisOfPlace(d: BirdData, p: Place): Reply {
  const ids = new Set(p.sites.map((s) => s.id));
  const ks = d.kpis.filter((k) => k.sites?.some((s) => ids.has(s)));
  const prompts = [ks[0] ? `What is the target for ${inSentence(ks[0])} in ${p.name}?` : 'What is in the Master KPI Registry?', `What are the investment opportunities in ${named(p.province)}?`, 'What are the main targets for 2035?'];
  if (!ks.length) return { text: `BIRD does not map any KPI to a site in ${p.name}. For the province, see the ${outlookLink(p.province)}. All BIRD targets are set for the whole region.`, prompts: [`Which KPIs are linked to ${named(p.province)}?`, ...prompts.slice(1)], found: true };
  const lead = `BIRD links **${ks.length} KPIs** to ${p.name}${p.sites.length && !(p.small && p.sites.length === 1) ? `, at ${joinAnd(p.sites.map((s) => s.name))}` : ''}. Their targets are for the whole region. They are not a quota for ${p.name}.`;
  const goal = (k: KpiRecord) => (k.targetText ? `${target(k)} by 2035` : 'no target set yet');
  const body = ks.length <= 20
    ? list(ks.map((k) => `**${plainName(k)}:** ${goal(k)}${d.provinces[p.province]?.kpis?.[k.id]?.value ? `. In ${named(p.province)}: ${d.provinces[p.province].kpis![k.id].value} ${d.provinces[p.province].kpis![k.id].note}` : ''}`))
    : [...new Set(ks.map((k) => k.cluster))].map((c) => `**${c}**\n${list(ks.filter((k) => k.cluster === c).map((k) => `${plainName(k)}: ${goal(k)}`))}`).join('\n\n');
  return { text: `${lead}\n\n${body}\n\nMapped sites are planning locations, not approved projects. Source: ${outlookLink(p.province)} and the [KPI registry](/kpi.html#bird-kpi-registry)`, prompts, found: true };
}

const AIM = /\btarget(?:s|ed)?\b|\bgoals?\b|\bquotas?\b|\bbaselines?\b|\bkpis?\b|\bindicators?\b|\bplanned (?:value|number|figure)|\bby 20\d\d\b|\bin 20(?:2[6-9]|3[0-5])\b|\bexpected\b|\baim(?:s|ing)?\b|\bneeds? to (?:reach|have)\b/i;
const COUNT = /\bhow (?:many|much)\b|\bnumber of\b|\bcount of\b|\brates?\b|\bshare of\b|\bpercent(?:age)?\b|\bfigures?\b|\bdata\b|\bstatistics?\b/i;
/** Questions about the place itself, answered elsewhere. */
const ELSE = /\bopportunit|\bchalleng|\bproblems?\b|\bwhy\b|\bhow (?:do|can|to|does|will)\b|\bwhere\b|\bwhich (?:sites?|ports?|projects?|page|table|figure|chapter)|\bprojects?\b|\bactions?\b|\brisks?\b/i;
/** KPIs whose everyday name is also a sector. On their own, those words ask about the sector. */
const SECTOR = /^BIRD-0(?:01|02|03|04|05|06|07|25|29|34|38|39|43|44)$/;

export function kpiPlaceAnswer(d: BirdData, q: string): Reply | null {
  if (/\b(?:sulu|isabela)\b/i.test(q) || (ELSE.test(q) && !AIM.test(q))) return null;
  const places = placesIn(d, q);
  const k = kpiIn(d, q);
  if (!places.length) {
    const split = /\b(?:each|per|by|every|which|across|between|all)\b[^.?]*\bprovinces?\b|\bprovincial (?:targets?|breakdown|figures?)\b/i.test(q);
    if (!k || !split || k.id === 'BIRD-010' || (/^BIRD-00[16]$/.test(k.id) && !AIM.test(q))) return null;
    const by = Object.keys(OUTLOOK).map((n) => ({ n, s: (k.sites ?? []).map((id) => d.sites.find((s) => s.id === id)!).filter((s) => s?.province === n) })).filter((x) => x.s.length);
    const now = /^BIRD-00[16]$/.test(k.id) ? Object.keys(OUTLOOK).map((n) => ({ n, v: k.id === 'BIRD-001' ? d.provinces[n]?.gdp2023 : d.provinces[n]?.poverty2025 && `${d.provinces[n].poverty2025!.toFixed(1)}%` })).filter((x) => x.v) : [];
    return {
      text: `${now.length ? `BIRD sets one target for **${inSentence(k)}**, not one for each province.` : `BIRD does not split **${inSentence(k)}** by province, so I cannot rank or compare the provinces on it.`} ${k.targetText ? `The target is for the whole region: from ${lower(k.baselineText!)} to **${target(k)}** by 2035.` : 'It has no target yet.'}${now.length ? `\n\n**Where each province stands (${k.id === 'BIRD-001' ? '2023' : '2025'}, PSA)**\n${list(now.map((x) => `**${x.n}:** ${x.v}`))}` : ''}${by.length ? `\n\n**Where BIRD maps it**\n${list(by.map((x) => `**${x.n}:** ${joinAnd(x.s.map((s) => s.name))}`))}` : ''}\n\nMapped sites are planning locations, not approved projects. Source: ${rowLink(k)}`,
      prompts: [`What does the ${inSentence(k).replace(/^the /, '')} figure mean?`, ...(by[0] ? [`Which KPIs are linked to ${named(by[0].n)}?`] : []), 'Compare the provinces of BARMM'], found: true,
    };
  }
  if (!k) return places.length === 1 && /\b(?:kpis?|indicators?|targets?|goals?)\b/i.test(q) ? kpisOfPlace(d, places[0]) : null;
  if (/^BIRD-00[16]$/.test(k.id) && !AIM.test(q)) return null; // published for each province already
  const rest = tokens(places.reduce((s, p) => s.replace(new RegExp(p.name.replace(/^the | City$/g, ''), 'ig'), ' '), q));
  const short = rest.length <= 3 && !SECTOR.test(k.id) && !/^(?:is|are|has|have|does|do|can)\b/i.test(q);
  return AIM.test(q) || COUNT.test(q) || short ? kpiInPlaces(d, k, places, q) : null;
}

