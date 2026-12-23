/**
 * Reading and locating the data: what a figure means, and where it is shown.
 *
 * Answers five kinds of question, all from corpus.json:
 *   - "What does the poverty figure mean?"      interpretKpi, computed from the registry
 *   - "Where is it in the report?"              locate, from the index of tables and figures
 *   - "What does Table 2 in Chapter 4 show?"    exhibitAnswer, dashboards, slides, this page
 *   - "How many in Basilan?"                    kpiPlaceAnswer, in kpiPlaces.ts
 *   - "What is 58.9%?"                          traceNumber, back to the sentence it is in
 *
 * Every number here is read or calculated from the Master KPI Registry data. Nothing is
 * typed in, so the answers change when the registry changes. Yearly values are planning
 * values, and an answer never says that a KPI is on track without a published reading.
 *
 * CLP: LP1–LP5 (each KPI answer names the leverage points recorded for it).
 *
 * This file is identical in bird-2035 and bird-validation-survey.
 */
import { sourceLink, tokens, type BirdData, type Corpus, type CorpusEntry, type Exhibit, type KpiRecord, type ReadingNote } from './birdCorpus';
import { kpiPlaceAnswer } from './kpiPlaces';
import { KPI_LINK, joinAnd, kpiIn, kpiValue, KPI_NAMES, list, lower, phrase, plainName, yearsIn } from './birdKpis';

interface Reply { text: string; prompts: string[]; found: boolean }
const reply = (text: string, prompts: string[]): Reply => ({ text, prompts: [...new Set(prompts)].slice(0, 3), found: true });

const inSentence = (k: KpiRecord) => (k.id === 'BIRD-001' ? 'the regional economy (GRDP)' : lower(plainName(k)));
const askMeaning = (k: KpiRecord) => `What does the ${inSentence(k).replace(/^the /, '')} figure mean?`;
const askWhere = (k: KpiRecord) => `Where is ${inSentence(k)} shown?`;
/** The row of one KPI on the KPI page. The browser scrolls to its code and marks it. */
export const kpiRowLink = (k: KpiRecord) => `[KPI registry, ${k.id}](/kpi.html#bird-kpi-registry:~:text=${k.id.replace('-', '%2D')})`;

// ─── What a KPI means ────────────────────────────────────────────────────────
const round = (x: number, dp = 1) => (Math.round(x * 10 ** dp) / 10 ** dp).toLocaleString('en-US');
const isShare = (k: KpiRecord) => /^%$|percentage points|score/.test(k.unit);
const stepText = (k: KpiRecord, by: number) =>
  k.unit === 'score /10' ? `${round(by)} points` : isShare(k) ? `${round(by)} percentage points` : kpiValue(by, k.unit);

/** How large the planned change is, in words. */
function sizeOfChange(k: KpiRecord): string | null {
  const { baseline: b, target: t } = k;
  if (b === undefined || t === undefined) return null;
  const limit = k.start === 'limit' ? (k.falls ? ' or less' : ' or more') : '';
  if (b === 0) return 'It starts from zero, so all of it has to be built new.';
  if (k.falls) {
    return `Lower is better here. It has to fall by ${stepText(k, b - t)}${limit}, which is about ${round(((b - t) / b) * 100, 0)}% below where it started.`;
  }
  if (isShare(k)) return `It has to rise by ${stepText(k, t - b)}${limit}.`;
  const times = t / b;
  return `The 2035 target is ${times >= 1.9 ? `${times < 2.2 ? 'about twice' : `about ${round(times, times < 10 ? 1 : 0)} times`} the starting figure` : `about ${round((times - 1) * 100, 0)}% above the starting figure`}${limit}.`;
}

/** Yearly pace, and whether the plan does more of the work early or late. */
function pace(k: KpiRecord): string | null {
  const { baseline: b, target: t, years } = k;
  if (b === undefined || t === undefined || !years || t === b) return null;
  const from = +(k.baselineYear ?? 2025), span = 2035 - from;
  const share = (y: string) => Math.round(((years[y] - b) / (t - b)) * 100);
  const even = Math.round(((2030 - from) / span) * 100);
  const gap = share('2030') - even;
  const shape = gap >= 8 ? 'so most of the change is planned early' : gap <= -8 ? 'so most of the change is planned for the later years' : 'which is close to an even pace';
  const yearly = !isShare(k) && b > 0 && !k.falls && !k.start
    ? `That needs about ${round(((t / b) ** (1 / span) - 1) * 100)}% growth every year from ${from}. ` : '';
  return `${yearly}The plan is to finish ${share('2028')}% of the change by 2028 and ${share('2030')}% by 2030, ${shape}.`;
}

const READING_NOTES: Record<string, string[]> = {
  'BIRD-001': ['Required path vs trend', 'Gates'],
  'BIRD-002': ['Investment approvals'],
  'BIRD-006': ['Poverty incidence'],
  'BIRD-018': ['Literacy, BARMM vs the Philippines'],
  'BIRD-049': ['How the multiple is built'],
};
const ORDER = ['Learning & Growth', 'Internal Process', 'Stakeholder', 'Financial & Economic'];

/** KPIs lower in the scorecard that share a leverage point: they usually have to move first. */
function movesFirst(d: BirdData, k: KpiRecord): KpiRecord[] {
  const level = ORDER.indexOf(k.perspective);
  return d.kpis
    .filter((x) => x.id !== k.id && x.target !== undefined && ORDER.indexOf(x.perspective) < level && x.lp[0] === k.lp[0])
    .sort((a, b) => +(b.cluster === k.cluster) - +(a.cluster === k.cluster) || ORDER.indexOf(b.perspective) - ORDER.indexOf(a.perspective))
    .slice(0, 3);
}

export function interpretKpi(d: BirdData, k: KpiRecord): Reply {
  const name = plainName(k);
  const parts: string[] = [`**${name}** (${k.id})`];
  if (k.plain) parts.push(`**What it measures:** ${lower(k.plain)}`);
  const { years } = k;
  if (years && k.targetText) {
    parts.push(`**What the numbers say:** it starts at ${lower(k.baselineText!)} and the 2035 target is ${lower(k.targetText.replace(/^≤\s*/, 'no more than '))}. ${sizeOfChange(k) ?? ''}`.trim());
    const p = pace(k);
    if (p) parts.push(`**Pace:** ${p}`);
    const at = kpiValue(years['2028'], k.unit);
    parts.push(`**How to judge a result:** in 2028, a reading of ${at} or ${k.falls ? 'lower' : 'higher'} would match the plan. For 2030 the mark is ${kpiValue(years['2030'], k.unit)}.`);
  } else {
    const vals = k.reading ? Object.entries(k.reading.values).map(([y, v]) => `${y}: ${v}`).join('; ') : '';
    parts.push(k.type === 'Planning parameter'
      ? `**What the numbers say:** BIRD plans with a range of ${d.scenarioIcor.low} to ${round(d.scenarioIcor.high)} (${d.scenarioIcor.source}).`
      : `**What the numbers say:** BIRD has not set a baseline or a target for it yet.${vals ? ` ${k.reading!.proxy ? 'The closest published figures' : 'The latest readings'} are ${vals} (${k.reading!.source}).` : ''}`);
  }
  if (k.formula) parts.push(`**How it is worked out:** ${k.formula}.`);
  const first = movesFirst(d, k);
  parts.push(`**What it depends on:** ${joinAnd(k.lp.map((l) => `${l}, ${phrase(d.leveragePointNames[l])}`)).replace(/ and (LP\d)/, '; and $1')}.${first.length ? ` In the scorecard, these support it: ${joinAnd(first.map(inSentence))}.` : ''} It counts towards objective ${k.objective}, ${phrase(k.objectiveName)}.`);
  const care = [k.watch, k.start === 'limit' ? 'The starting figure is an upper limit, not an exact count.' : k.start === 'estimate' ? 'The starting figure is an estimate.' : ''].filter(Boolean).join(' ');
  if (care) parts.push(`**Read it with care:** ${care}`);
  const note = d.notes.find((n) => READING_NOTES[k.id]?.includes(n.topic));
  if (note) parts.push(`**On the chart:** ${note.text} ([Slide ${note.slide}](${note.href}))`);
  const seen = placesFor(d, k).slice(0, 2);
  parts.push(`${years ? 'Yearly figures are planning values, not results. ' : ''}See it in the ${kpiRowLink(k)}${seen.length ? ` and in ${joinAnd(seen.map(exhibitLink))}` : ''}.`);
  return reply(parts.join('\n\n'), [askWhere(k), years ? `What is the plan for ${inSentence(k)} in 2030?` : 'Which KPIs have no target yet?', `Explain ${k.lp[0]}`]);
}

// ─── Where a KPI, a table or a figure is ─────────────────────────────────────
const label = (x: Exhibit) => (x.num ? `${x.kind === 'table' ? 'Table' : 'Figure'} ${x.num}` : '');
const exhibitLink = (x: Exhibit) => (x.num ? `[${x.doc}, ${label(x)}](${x.href})` : `[${x.doc}](${x.href})`);
const exhibitLine = (x: Exhibit) => `${exhibitLink(x)}: ${x.title}`;

/** Which KPIs a table or figure holds: by registry code, or by the names of its rows. */
const held = new Map<Exhibit, Set<string>>();
function kpisHeld(x: Exhibit): Set<string> {
  let set = held.get(x);
  if (!set) {
    set = new Set(x.kpis);
    if (!set.size) {
      const lines = x.kind === 'table' ? (x.rows ?? []).filter((r) => /\d/.test(r)).map((r) => r.split(' | ')[0]) : x.title.split(/,| and |:/);
      for (const line of lines) {
        const id = KPI_NAMES.find(([re]) => re.test(line))?.[1];
        if (id) set.add(id);
      }
    }
    held.set(x, set);
  }
  return set;
}

/** Report tables and figures that show a KPI, best first: few KPIs means it is the subject. */
function placesFor(d: BirdData, k: KpiRecord): Exhibit[] {
  const rank = (x: Exhibit) => (x.kpis.includes(k.id) ? 0 : 1) + (/^Chapter [45]/.test(x.doc) ? 0 : 0.5);
  return d.exhibits.filter((x) => x.num && kpisHeld(x).has(k.id)).sort((a, b) => rank(a) - rank(b));
}

function whereIsKpi(corpus: Corpus, k: KpiRecord, q: string): Reply {
  const d = corpus.data;
  const report = placesFor(d, k);
  const pages = d.exhibits.filter((x) => !x.num && x.kind === 'table' && kpisHeld(x).has(k.id) && !/^(?:KPI page)/.test(x.doc));
  const notes = d.notes.filter((n) => READING_NOTES[k.id]?.includes(n.topic));
  const boards = (k.views ?? []).map((v) => v.replace(' diagnostic', '')).filter((v, i, a) => a.indexOf(v) === i);
  // Sections that discuss it in words, with a number in the same sentence.
  const re = KPI_NAMES.find(([, id]) => id === k.id)?.[0];
  const talk = re ? corpus.passages.filter((p) => p.kind === 'report' && !p.text.includes(' | ')
    && p.text.split(/(?<=[.;])\s/).some((s) => re.test(s) && /\d/.test(s) && KPI_NAMES.find(([r]) => r.test(s))?.[1] === k.id)) : [];
  const sections = talk.filter((p, i) => talk.findIndex((x) => x.doc === p.doc) === i).slice(0, 3);
  const rows = [
    `**Full record:** ${kpiRowLink(k)}, with the baseline, the 2028, 2030 and 2035 values and the mapped site`,
    `**Dashboards:** ${joinAnd(boards)} on the [dashboard page](/dashboard.html)`,
    `**Balanced Scorecard:** ${k.perspective.replace('&', 'and')} side, objective ${k.objective}, in [Chapter 5](/report/Chapter5.html)`,
    ...(report.length ? [`**Report tables and figures:** ${report.slice(0, 5).map((x) => `${exhibitLink(x)} (${x.title})`).join('; ')}`] : []),
    ...(sections.length ? [`**Report text:** ${sections.map(sourceLink).join('; ')}`] : []),
    ...(notes.length ? [`**Slides:** ${notes.map((n) => `[Slide ${n.slide}, ${n.topic}](${n.href})`).join('; ')}`] : []),
    ...(pages.length ? [`**Other pages:** ${pages.slice(0, 4).map((x) => `[${x.doc}](${x.href})`).filter((x, i, a) => a.indexOf(x) === i).join('; ')}`] : []),
  ];
  if (/\bdashboards?\b/i.test(q)) {
    const first = boards[0] === 'BEIE' && boards.length > 1 ? boards[1] : boards[0];
    const others = boards.filter((b) => b !== first);
    return reply(`Open the **${first} Dashboard** to see **${inSentence(k)}**.${others.length ? ` It is also on the ${joinAnd(others)} ${others.length > 1 ? 'dashboards' : 'dashboard'}.` : ''} For its place in the performance view, look at the Balanced Scorecard:\n\n${list([rows[1], rows[2], rows[0]])}`,
      [askMeaning(k), `Explain the ${first} Dashboard`, 'What does the performance dashboard show?']);
  }
  return reply(`You can find **${inSentence(k)}** here:\n\n${list(rows)}`, [askMeaning(k), `What is the target for ${inSentence(k)}?`, 'What is in the Master KPI Registry?']);
}

/** Describe one table or figure: what it shows, how to read it and where it is. */
function describe(d: BirdData, x: Exhibit): Reply {
  const parts = [`**${label(x) ? `${label(x)} in ${x.doc}: ` : ''}${x.title}**${label(x) ? '' : ` (${x.doc})`}`];
  if (x.alt) parts.push(`**What it shows:** ${x.alt}`);
  if (x.kind === 'table' && x.cols?.length) {
    const n = x.rows?.length ?? 0;
    const body = (x.rows ?? []).filter((r) => r.split(' | ').length === Math.min(7, x.cols!.length)).slice(0, 4);
    parts.push(`**What it shows:** for each ${phrase(x.cols[0] || 'row')}, it gives ${joinAnd(x.cols.slice(1, 6).filter(Boolean).map((c) => phrase(c).replace(/\bchapter (?=\d)/g, 'Chapter ')))}.`);
    if (body.length && n) parts.push(`${body.length < n ? 'The first rows are' : 'The rows are'}:\n\n${list(body.map((r) => { const [a, ...rest] = r.split(' | '); return `**${a}:** ${rest.join('; ')}`; }))}`);
  }
  if (x.note) parts.push(`**How to read it:** ${x.note}`);
  const ks = [...kpisHeld(x)].map((id) => d.kpis.find((k) => k.id === id)!).filter(Boolean);
  if (ks.length > 1) parts.push(`**KPIs in it:** ${joinAnd(ks.slice(0, 6).map(inSentence))}${ks.length > 6 ? `, and ${ks.length - 6} more` : ''}.`);
  parts.push(`Open it: ${x.num ? exhibitLink(x) : `[${x.doc}, ${x.title}](${x.href})`}${x.full ? `. In the integrated report it is [${x.kind === 'table' ? 'Table' : 'Figure'} ${x.full}](${x.fullHref})` : ''}.`);
  return reply(parts.join('\n\n'), [ks[0] ? askMeaning(ks[0]) : 'What is in the Master KPI Registry?', x.num ? `Which tables are in ${/^Ch/.test(x.doc) ? x.doc : `the ${x.doc}`}?` : 'What are the main targets for 2035?', 'What are the main targets for 2035?']);
}

const chapterIn = (q: string) => {
  const n = /\bch(?:apter|\.)? ?([1-7])\b/i.exec(q)?.[1];
  return n ? `Chapter ${n}` : /\bexecutive summary\b/i.test(q) ? 'Executive Summary' : undefined;
};

const NUMBERED = /\b(table|figure|fig\.?|chart|graph)s? ?(?:no\.? ?)?(\d{1,3})(?:[-–.](\d{1,2}))?\b/i;
function exhibitAnswer(d: BirdData, q: string, page?: string): Reply | null {
  const m = NUMBERED.exec(q);
  if (!m) return null;
  const table = /^table/i.test(m[1]);
  const kind = (x: Exhibit) => !!x.num && (x.kind === 'table') === table;
  const doc = m[3] ? `Chapter ${m[2]}` : chapterIn(q) ?? docOfPage(page);
  const num = +(m[3] ?? m[2]);
  const word = table ? 'Table' : 'Figure';
  if (/\bintegrated\b/i.test(q) || doc === 'Integrated report') {
    const x = d.exhibits.find((e) => kind(e) && e.full === num);
    return x ? describe(d, x) : null;
  }
  if (doc) {
    const x = d.exhibits.find((e) => kind(e) && e.doc === doc && e.num === num);
    if (x) return describe(d, x);
    const own = d.exhibits.filter((e) => kind(e) && e.doc === doc);
    return reply(`${doc} has no ${word} ${num}. It has ${own.length} ${table ? 'tables' : 'figures'}:\n\n${list(own.map(exhibitLine))}`, ['What is in the Master KPI Registry?', 'What are the main targets for 2035?']);
  }
  const same = d.exhibits.filter((e) => kind(e) && e.num === num);
  const whole = d.exhibits.find((e) => kind(e) && e.full === num);
  if (!same.length) return whole ? describe(d, whole) : null;
  return reply(`Each chapter numbers its own ${table ? 'tables' : 'figures'}, so there is more than one ${word} ${num}:\n\n${list(same.map(exhibitLine))}${whole ? `\n\nIn the integrated report, [${word} ${num}](${whole.fullHref}) is “${whole.title}”.` : ''}\n\nTell me the chapter and I will explain it.`,
    same.slice(0, 3).map((x) => `What does ${word} ${num} in ${x.doc} show?`));
}

/** Tables and figures of one chapter. */
function chapterExhibits(d: BirdData, q: string, page?: string): Reply | null {
  const doc = chapterIn(q) ?? (/\bthis (?:chapter|page|report)\b/i.test(q) ? docOfPage(page) : undefined);
  if (!doc || !/\b(?:tables?|figures?|charts?|graphs?|data|numbers?|kpis?|indicators?)\b/i.test(q) || NUMBERED.test(q)) return null;
  const own = d.exhibits.filter((x) => x.num && x.doc === doc);
  if (!own.length) return null;
  const only = /\btables?\b/i.test(q) && !/\b(?:figures?|charts?|data)\b/i.test(q) ? 'table' : /\b(?:charts?|graphs?)\b/i.test(q) ? 'figure' : null;
  const group = (kind: string) => own.filter((x) => x.kind === kind);
  const part = (kind: string, name: string) => (only && only !== kind) || !group(kind).length ? '' : `**${name}**\n${list(group(kind).map((x) => `[${label(x)}](${x.href}): ${x.title}`))}`;
  return reply(`${doc} has ${group('table').length} tables and ${group('figure').length} figures.\n\n${[part('table', 'Tables'), part('figure', 'Figures')].filter(Boolean).join('\n\n')}`,
    own.filter((x) => !only || x.kind === only).slice(0, 2).map((x) => `What does ${label(x)} in ${doc} show?`).concat('What is in the Master KPI Registry?'));
}

/** Words that say "find it", not what to find. */
const FINDER = /\b(?:where|which|what|can|could|do|does|is|are|was|were|i|we|find|see|located?|location|shown?|shows|showing|appears?|come|from|in|on|of|the|a|an|to|me|for|about|report|page|pages|platform|website|site|chapter|table|tables|figure|figures|chart|charts|graph|section|slide|slides|data|number|numbers|kpis?|indicators?|targets?|has|have|gives?|contains?|lists?|tell|look|read|bird)\b/gi;

function findExhibits(d: BirdData, q: string, kinds?: RegExp): Exhibit[] {
  const want = [...new Set(tokens(q.replace(FINDER, ' ')))];
  if (!want.length) return [];
  return d.exhibits.map((x) => {
    const title = new Set(tokens(x.title));
    const rest = new Set(tokens(`${x.alt ?? ''} ${x.note ?? ''} ${(x.cols ?? []).join(' ')} ${(x.rows ?? []).map((r) => r.split(' | ')[0]).join(' ')}`));
    const inTitle = want.filter((t) => title.has(t)).length, inRest = want.filter((t) => rest.has(t)).length;
    const both = want.filter((t) => title.has(t) || rest.has(t)).length;
    return { x, both, score: inTitle * 3 + inRest + (x.num ? 0.5 : 0) + inTitle / Math.max(3, title.size) };
  }).filter((s) => s.both / want.length >= (want.length <= 2 ? 1 : 0.6) && (!kinds || kinds.test(s.x.kind)))
    .sort((a, b) => b.score - a.score).slice(0, 5).map((s) => s.x);
}

const LOCATE = /\bwhere (?:(?:can|do|could|will) (?:i|we|you) (?:find|see|read|look|get)|(?:in|on) the (?:report|platform|website|site|dashboard|slides?|pages?))\b|\b(?:in |on )?(?:which|what) (?:page|chapter|table|figure|chart|graph|section|slide|dashboard|part of the report)s?\b|\bwhere\b.*\b(?:shown?|appears?|displayed|published|discussed|explained|reported|in the report|on the (?:page|platform|website|site|dashboard|map)|figures?|numbers?|data|targets?|kpis?|indicators?|tables?|charts?)\b|\blocate\b|\bfind (?:me )?the (?:table|figure|chart|graph|data|kpi|section|page)\b/i;
const MY_WORK = /\b(?:my|add|create|export|invite|sign|print|upload)\b/i;

function locate(corpus: Corpus, q: string): Reply | null {
  if (!LOCATE.test(q) || MY_WORK.test(q)) return null;
  const d = corpus.data;
  if (/\b(?:kpi|master) registry\b|\ball (?:the )?(?:kpis|targets|indicators)\b/i.test(q)) return registryAnswer(d);
  const k = kpiIn(d, q);
  // A place name asks for that province's own table, not for the regional KPI.
  if (k && !/\b(?:basilan|lanao|maguindanao|tawi|sga|cotabato|province|provincial)\b/i.test(q)) return whereIsKpi(corpus, k, q);
  const asks = /\b(?:which|what) (table|figure|chart|graph|slide)/i.exec(q)?.[1]?.toLowerCase();
  const hits = asks === 'slide' ? [] : findExhibits(d, q, asks === 'table' ? /table/ : asks ? /figure|chart/ : undefined);
  const want = [...new Set(tokens(q.replace(FINDER, ' ')))];
  if (!want.length) return null;
  const covers = (text: string) => { const has = new Set(tokens(text)); return want.filter((t) => has.has(t)).length / want.length; };
  const notes = d.notes.filter((n) => covers(`${n.title} ${n.topic}`) === 1).slice(0, 2);
  const sections = corpus.passages.filter((p) => covers(p.title) === 1 && !/^Slide/.test(p.doc)).filter((p, i, a) => a.findIndex((x) => x.href === p.href) === i).slice(0, 4);
  if (!hits.length && !notes.length && !sections.length) return null;
  const rows = [
    ...(hits.length ? [`**Tables and figures**\n${list(hits.map(exhibitLine))}`] : []),
    ...(sections.length ? [`**Sections**\n${list(sections.map(sourceLink))}`] : []),
    ...(notes.length ? [`**Slides**\n${list(notes.map((n) => `[Slide ${n.slide}](${n.href}): ${n.topic}`))}`] : []),
  ];
  const top = hits[0];
  return reply(`This is where BIRD shows it:\n\n${rows.join('\n\n')}`,
    [top?.num ? `What does ${label(top)} in ${top.doc} show?` : 'What is in the Master KPI Registry?', 'What are the main targets for 2035?', 'What is in the Master KPI Registry?']);
}

// ─── The registry as a whole ─────────────────────────────────────────────────
function registryAnswer(d: BirdData): Reply {
  const set = d.kpis.filter((k) => k.targetText);
  const by = (f: (k: KpiRecord) => string) => {
    const n = new Map<string, number>();
    for (const k of d.kpis) n.set(f(k), (n.get(f(k)) ?? 0) + 1);
    return [...n].map(([a, b]) => `${a} (${b})`).join(', ');
  };
  return reply(`The **Master KPI Registry** is the official list of what BIRD measures. It holds **${d.kpis.length} KPIs**: ${set.length} have a baseline and a 2035 target, and ${d.kpis.length - set.length} are still waiting for them.\n\n${list([
    `**For each KPI:** its code, unit, baseline, planned value for every year to 2035, objective, leverage points and mapped sites`,
    `**By scorecard side:** ${by((k) => k.perspective)}`,
    `**By cluster:** ${by((k) => k.cluster)}`,
    `**Where to see it:** the [KPI page](/kpi.html#bird-kpi-registry) lists every KPI, and the [dashboards](/dashboard.html) draw them`,
  ])}\n\nThe yearly figures are planning values, not results.`,
  ['Which KPIs should go down?', 'What does the poverty incidence among families figure mean?', 'Which KPIs have no target yet?']);
}

const row = (k: KpiRecord) => `| ${plainName(k)} (${k.id}) | ${k.baselineText ?? 'Not set yet'} | ${k.years ? kpiValue(k.years['2030'], k.unit) : ''} | ${k.targetText ?? 'Not set yet'} |`;
const kpiTable = (ks: KpiRecord[]) => `| KPI | Start | 2030 | 2035 |\n|---|---|---|---|\n${ks.map(row).join('\n')}`;

/** "Which KPIs …", "list all KPIs", "how many KPIs". */
function kpiLists(d: BirdData, q: string): Reply | null {
  if (/\b(?:master|kpi) (?:kpi )?registry\b/i.test(q) && !/\bbird-0\d\d\b/i.test(q) && !kpiIn(d, q)) return registryAnswer(d);
  if (!/\b(?:kpis|indicators|measures|which kpi|which indicator|all (?:the )?targets)\b/i.test(q) || !/\b(?:which|what|list|show|how many|all|name|give)\b/i.test(q) || MY_WORK.test(q)) return null;
  const next = (k: KpiRecord) => [askMeaning(k), 'What is in the Master KPI Registry?', 'What are the main targets for 2035?'];
  const show = (lead: string, ks: KpiRecord[], source = KPI_LINK) => (ks.length
    ? reply(`${lead}\n\n${ks.some((k) => k.targetText) ? kpiTable(ks) : list(ks.map((k) => `**${plainName(k)}** (${k.id})${k.plain ? `: ${lower(k.plain)}` : ''}`))}\n\nThe yearly figures are planning values, not results. Source: ${source}`, next(ks[0])) : null);
  if (/\b(?:go(?:es)? down|fall(?:ing)?(?! (?:under|in|into|within)\b)|lower is better|decrease|reduced?|declin\w+)\b/i.test(q)) {
    return show('For these KPIs a lower number is better:', d.kpis.filter((k) => k.falls));
  }
  if (/\b(?:no|without|missing|not (?:yet )?(?:set|have)|lack|blank|empty)\b.*\b(?:targets?|baselines?|data|values?)\b|\bnot (?:yet )?(?:set|measured)\b/i.test(q)) {
    const none = d.kpis.filter((k) => !k.targetText);
    return show(`${none.length} KPIs do not have a target yet. Most of them measure real delivery, which can only be counted once projects are built:`, none);
  }
  if (/\b(?:biggest|largest|fastest|highest|most) (?:growth|increase|change|jump|rise|ambitious)|\bgrow(?:s)? (?:the )?(?:most|fastest)|\bmost ambitious\b/i.test(q)) {
    const ks = d.kpis.filter((k) => !k.falls && !isShare(k) && k.baseline && k.target).sort((a, b) => b.target! / b.baseline! - a.target! / a.baseline!).slice(0, 6);
    return reply(`These KPIs are planned to grow the most, compared with where they start:\n\n${list(ks.map((k) => `**${plainName(k)}:** ${round(k.target! / k.baseline!)} times, from ${lower(k.baselineText!)} to ${lower(k.targetText!)}`))}\n\nLarge multiples often come from a small start. KPIs that start at zero are left out, because no multiple can be worked out. Source: ${KPI_LINK}`, next(ks[0]));
  }
  const lp = /\b(?:lp|clp|leverage point) ?([1-5])\b/i.exec(q)?.[1];
  if (lp) return show(`These KPIs are linked first to LP${lp}, ${phrase(d.leveragePointNames[`LP${lp}`])}:`, d.kpis.filter((k) => k.lp[0] === `LP${lp}`));
  const side = ORDER.find((p) => new RegExp(`\\b${p.split(' ')[0]}\\b`, 'i').test(q));
  if (side) return show(`These KPIs are on the ${side.replace('&', 'and')} side of the scorecard:`, d.kpis.filter((k) => k.perspective === side));
  const board = boardIn(d, q);
  if (board) return dashboardAnswer(d, board);
  const cluster = [...new Set(d.kpis.map((k) => k.cluster))].find((c) => new RegExp(`\\b${c.replace(/s$/, '')}s?\\b`, 'i').test(q));
  if (cluster) return show(`These KPIs belong to ${cluster}:`, d.kpis.filter((k) => k.cluster === cluster));
  if (/\bhow many\b/i.test(q) && tokens(q).length <= 3) return registryAnswer(d);
  if (/\b(?:all|every|complete|full|58)\b/i.test(q) && !/\b(?:main|key|headline|eight)\b/i.test(q)) {
    return reply(`BIRD has ${d.kpis.length} KPIs. This is the full list by scorecard side:\n\n${ORDER.slice().reverse().map((p) => `**${p.replace('&', 'and')}**\n${list(d.kpis.filter((k) => k.perspective === p).map((k) => `${plainName(k)} (${k.id})`))}`).join('\n\n')}\n\nBaselines and targets are in the ${KPI_LINK}.`,
      ['What are the main targets for 2035?', 'Which KPIs should go down?', 'Which KPIs have no target yet?']);
  }
  return null;
}

function compareKpis(d: BirdData, q: string): Reply | null {
  if (!/\bcompar\w+|\bversus\b|\bvs\.?\b|\bdifference between\b/i.test(q)) return null;
  const halves = q.split(/\b(?:and|with|versus|vs\.?|to)\b/i);
  const ks = [...new Set(halves.map((h) => kpiIn(d, h)).filter((k): k is KpiRecord => !!k))];
  if (ks.length < 2) return null;
  return reply(`${kpiTable(ks)}\n\n${list(ks.map((k) => `**${plainName(k)}:** ${k.plain ? lower(k.plain) : ''} ${sizeOfChange(k) ?? ''}`.trim()))}\n\n${new Set(ks.map((k) => k.unit)).size > 1 ? 'They use different units, so compare how far each one has to go, not the raw numbers. ' : ''}The yearly figures are planning values. Source: ${KPI_LINK}`,
    ks.slice(0, 2).map(askMeaning).concat('What are the main targets for 2035?'));
}

// ─── Dashboards, slides and the page being read ──────────────────────────────
type Board = BirdData['views'][number];
const boardIn = (d: BirdData, q: string): Board | undefined => (/\bdashboards?\b/i.test(q)
  ? d.views.find((v) => new RegExp(`\\b${v.id === 'economics' ? '(?:investment )?economics?' : v.label}\\b`, 'i').test(q)) : undefined);

const BOARD_USE: Record<string, string> = {
  executive: 'It shows the eight key indicators that leaders review first.',
  beie: 'It shows every KPI, grouped by the five clusters and the operating systems, with their mapped sites.',
  economics: 'It follows investment from approval to real spending, output, trade and jobs.',
};
const BOARD_READ = 'Each card gives the starting figure and the planned values for 2028, 2030 and 2035. A planned value is a mark to reach, not a result. “Baseline to be established” means there is no figure to judge yet.';
function dashboardAnswer(d: BirdData, v: Board): Reply {
  const ks = d.kpis.filter((k) => k.views?.some((x) => x.replace(' diagnostic', '') === v.label));
  if (v.id === 'executive') {
    const { items, note } = d.keyIndicators;
    const eight = items.map((i) => {
      const k = d.kpis.find((x) => x.id === i.id)!;
      return `**${plainName(k)}:** ${k.plain} ${k.targetText ? `From ${lower(k.baselineText!)} to ${lower(k.targetText)} by 2035.` : `${i.reading ? `Latest: ${i.reading} (${[i.when, i.proxy].filter(Boolean).join('. ')}).` : 'Not yet measured.'} Target to be established.`}`;
    });
    return reply(`**${v.title}.** ${BOARD_USE.executive}\n\n${list(eight)}\n\n${note} The dashboard also has one diagnostic figure: how much investment each peso of new output has needed (ICOR).\n\n**How to read it:** ${BOARD_READ}\n\nOpen it on the [dashboard page](/dashboard.html#dashboard-executive).`,
      [askMeaning(ks[0]), 'Explain the BEIE Dashboard', 'Which KPIs have no target yet?']);
  }
  return reply(`**${v.title}.** ${BOARD_USE[v.id] ?? ''} It holds ${ks.length} KPIs${ks.length <= 20 ? `:\n\n${list(ks.map((k) => `**${plainName(k)}:** ${k.targetText ? `${lower(k.baselineText!)}, to ${lower(k.targetText.replace(/^≤\s*/, 'no more than '))} by 2035` : 'no target set yet'}`))}` : ', which is the whole registry.'}\n\n**How to read it:** ${BOARD_READ}\n\nOpen it on the [dashboard page](/dashboard.html) or in the [strategic dashboard](/report/strategic-dashboard.html).`,
    [askMeaning(ks[0]), d.views.filter((x) => x.id !== v.id).map((x) => `Explain the ${x.title}`)[0], 'Which KPIs have no target yet?']);
}
const SIDE_USE: Record<string, string> = {
  'Learning & Growth': 'the skills and systems to build first',
  'Internal Process': 'what government and partners must do well',
  'Stakeholder': 'what people, businesses and investors gain',
  'Financial & Economic': 'the economic results that follow',
};
/** The Balanced Scorecard is BIRD's performance dashboard. */
function performanceAnswer(d: BirdData): Reply {
  const sides = ORDER.map((p) => {
    const ks = d.kpis.filter((k) => k.perspective === p), set = ks.filter((k) => k.targetText);
    return `**${p.replace('&', 'and')}** (${ks.length} KPIs): ${SIDE_USE[p]}. For example, ${lower(plainName(set[0]))}, from ${lower(set[0].baselineText!)} to ${lower(set[0].targetText!.replace(/^≤\s*/, 'no more than '))} by 2035`;
  });
  return reply(`BIRD shows performance with the **Balanced Scorecard**. It sorts every KPI into four sides, and each side supports the next:\n\n${list(sides)}\n\n**How to read it:** start with Learning and Growth. If those KPIs move, the next side should follow, and the financial results come last. When a financial KPI is behind, look at the sides below it for the cause.\n\n**Where to see it:** the [scorecard panel on the dashboard page](/dashboard.html#bsc-title), and [Chapter 5](/report/Chapter5.html) for every objective. The Executive, BEIE and Investment Economics dashboards show the same KPIs in three other views.`,
    ['What are the three dashboards?', 'What are the Financial objectives?', 'Which KPIs have no target yet?']);
}
function dashboards(d: BirdData, q: string): Reply | null {
  if (/\b(?:performance|scorecard|bsc)\b/i.test(q) && /\bdashboards?\b/i.test(q) && !MY_WORK.test(q)) return performanceAnswer(d);
  if (!/\bdashboards?\b/i.test(q) || !/\b(?:explain|interpret|read|understand|mean|what|shows?|tell|data|describe)\b/i.test(q) || MY_WORK.test(q)) return null;
  const v = boardIn(d, q);
  if (v) return dashboardAnswer(d, v);
  if (!/\bmel\b|\bbird\b|\bkpis?\b|\bdata\b|\bread\b|\binterpret\b|\bexplain\b|\bthree\b|\bviews?\b/i.test(q)) return null;
  return reply(`BIRD has three dashboard views. They all read the same Master KPI Registry:\n\n${list(d.views.map((x) => `**${x.title}:** ${BOARD_USE[x.id]}`))}\n\n**How to read them:** ${BOARD_READ}\n\n**For performance:** use the Balanced Scorecard, which sorts the same KPIs into four sides. It is on the [same page](/dashboard.html#bsc-title).\n\nOpen them on the [dashboard page](/dashboard.html).`,
    d.views.map((x) => `Explain the ${x.title}`));
}

function slideAnswer(d: BirdData, q: string, page?: string): Reply | null {
  const n = /\bslide ?(?:no\.? ?|number )?(\d{1,2})\b/i.exec(q)?.[1];
  if (!n || (page && !/slide/i.test(q))) return null;
  const notes = d.notes.filter((x) => x.slide === +n);
  if (!notes.length) return reply(`The deck has ${Math.max(...d.notes.map((x) => x.slide))} slides, so there is no slide ${n}. You can open the [slides](/slides.html) to see them all.`, ['What are the main targets for 2035?']);
  return reply(`**Slide ${n}: ${notes[0].title}**\n\n${notes.map((x) => `**${x.topic}:** ${x.text}`).join('\n\n')}\n\nOpen it: [Slide ${n}](${notes[0].href})`,
    [`Explain slide ${+n < 41 ? +n + 1 : +n - 1}`, 'What are the main targets for 2035?', 'What is in the Master KPI Registry?']);
}

const pageName = (page?: string) => (page ?? '').replace(/^\//, '').replace(/\.html$/, '').replace(/^report\//, '');
function docOfPage(page?: string): string | undefined {
  const p = pageName(page);
  const ch = /^Chapter(\d)$/i.exec(p)?.[1];
  return ch ? `Chapter ${ch}` : p === 'executive-summary' ? 'Executive Summary' : p === 'integrated-report' ? 'Integrated report' : undefined;
}
const PAGE_ABOUT: Record<string, string> = {
  'integrated-report': 'This is the **integrated report**: the Executive Summary, all seven chapters, the glossary and the references in one document. Its tables and figures are numbered from start to end, so a table can have a different number here than in its own chapter.',
  'integrated': 'This page holds the **opening pages of the report**: the messages, the acknowledgements, the contents and the Executive Summary. The whole report is in the [integrated report](/report/integrated-report.html).',
  'Indexes': 'This is the **subject index** of the report. It lists the topics and shows where each one is discussed.',
  'resources': 'This is the **resources page**. It links to the BIRD report, the provincial outlooks, the slides, the dashboards and the guides.',
  'lidepo-consultation': 'This page is for the **LEDIPO consultation**. It presents the session and collects the views of participants.',
  'privacy-policy': 'This page explains what personal information the site collects, why, and what rights you have under the Data Privacy Act of 2012.',
  'cookie-policy': 'This page explains which cookies the site uses and how you can refuse them.',
  'terms-of-service': 'This page sets the rules for using the site and its content.',
  'user-manual': 'This is the **user manual**. It shows how to use each part of the platform, step by step.',
};
function thisPage(corpus: Corpus, q: string, page?: string): Reply | null {
  if (!page || !/\b(?:this|the) (?:page|chapter|site|screen|dashboard|outlook)\b|\bam i (?:looking at|reading)\b|\b(?:here|on screen)\b/i.test(q)) return null;
  if (!/\b(?:explain|what|summar\w*|figures?|data|numbers?|tables?|charts?|kpis?|about|read|interpret|looking)\b/i.test(q) || kpiIn(corpus.data, q) || NUMBERED.test(q)) return null;
  const d = corpus.data;
  const doc = docOfPage(page);
  const p = pageName(page);
  if (/^(?:kpi)$/.test(p)) return registryAnswer(d);
  if (/^(?:dashboard|strategic-dashboard)$/.test(p)) return dashboards(d, 'explain the BIRD dashboards');
  const own = d.exhibits.filter((x) => (doc ? x.doc === doc : x.href.split('#')[0] === `/${p}.html` && !/^(?:Eight key indicators|BIRD KPI registry)/.test(x.title)));
  const parts = corpus.passages.filter((x) => (doc ? x.doc === doc : x.href.split('#')[0] === `/${p}.html`));
  const heads = parts.filter((x, i) => parts.findIndex((y) => y.title === x.title) === i && x.title !== x.doc && !/continued/.test(x.title)).slice(0, 8);
  const about = PAGE_ABOUT[p];
  if (about) return reply(`${about}\n\nAsk me about any BIRD figure, place or table, and I will show you where it is.`, ['What are the main targets for 2035?', 'What is in the Master KPI Registry?', 'What are the three dashboards?']);
  if (!own.length && !heads.length) return null;
  const name = doc ?? own[0]?.doc ?? heads[0].doc;
  return reply([`You are reading **${name}**.`,
    heads.length ? `**It covers**\n${list(heads.map((x) => `[${x.title.replace(/^[^\p{L}\p{N}“"(]+/u, '')}](${x.href})`))}` : '',
    own.length ? `**Tables and figures on it**\n${list(own.slice(0, 10).map((x) => `[${label(x) ? `${label(x)}: ` : ''}${x.title}](${x.href})`))}` : '',
    'Ask me about any number you see here, and I will tell you what it means.'].filter(Boolean).join('\n\n'),
  [...own.filter((x) => x.num).slice(0, 2).map((x) => `What does ${label(x)} in ${x.doc} show?`), 'What are the main targets for 2035?']);
}

// ─── What one number is ──────────────────────────────────────────────────────
interface Num { value: string; re: RegExp; n: number; unit: string }
function numberIn(q: string): Num | null {
  const m = /(₱|\bphp ?|\bp(?=\d))?\s*(\d[\d,]*(?:\.\d+)?)\s*(%|percent\b|trillion\b|billion\b|million\b|[tbm]\b|pp\b)?/i.exec(
    q.replace(NUMBERED, ' ').replace(/\b(?:slide|chapter|phase|lp|action|bird-)\s?\d+\b/gi, ' ').replace(/\b(?:in|by|for|of) 20\d\d\b/gi, ' '));
  if (!m || (!m[1] && !m[3] && !/[.,]/.test(m[2]))) return null;
  const digits = m[2].replace(/,/g, '');
  const u = (m[3] ?? '').toLowerCase();
  const unit = /^(?:%|percent)$/.test(u) ? '%' : u ? u[0] : '';
  const body = m[2].includes(',') ? m[2].replace(/,/g, ',?') : digits.replace('.', '\\.').replace(/^(\d{1,3})(\d{3})$/, '$1,?$2');
  const zero = /\./.test(digits) ? '0?' : '(?:\\.0)?';
  const tail = { '%': '\\s?(?:%|percent)', t: '\\s?(?:T\\b|trillion)', b: '\\s?(?:B\\b|billion)', m: '\\s?(?:M\\b|million)', p: '\\s?(?:pp|percentage)' }[unit] ?? '(?![\\d%])';
  // "₱120–160 billion" holds both numbers, so a range counts too.
  const range = '(?:[–-][\\d.,]+)?';
  return { value: `${m[1] ? '₱' : ''}${m[2]}${unit === '%' ? '%' : unit ? { t: ' trillion', b: 'B', m: 'M', p: ' pp' }[unit] : ''}`, re: new RegExp(`(?<![\\d.,])${body}${zero}${range}${tail}`, 'i'), n: +digits, unit };
}

const ASK_NUMBER = /\b(?:mean|means|meaning|come from|came from|source|what(?:'s| is| are| does| was)|explain|interpret|why|refers?|where|stand for|represent\w*|about|behind)\b/i;
const linesOf = (e: CorpusEntry) => e.text.split(/\n+/).flatMap((l) => (l.includes(' | ') ? [l] : l.split(/(?<=[.!?])\s+(?=[A-Z₱“(])/)));

function traceNumber(corpus: Corpus, q: string): Reply | null {
  const num = numberIn(q);
  if (!num || !ASK_NUMBER.test(q) || /\bhow (?:fast|long|do|can|to|many|much)\b|\bimpact\b|\blikelihood\b|\bscore\b/i.test(q)) return null;
  const d = corpus.data;
  const scale = num.unit === 't' ? 1000 : 1;
  const unitFits = (k: KpiRecord) => (num.unit === '%' ? k.unit === '%' : num.unit === 'b' || num.unit === 't' ? /^₱B/.test(k.unit) : num.unit === 'm' ? /^₱M|million/.test(k.unit) : num.unit === 'p' ? k.unit === 'percentage points' : k.unit === 'count');
  const named = kpiIn(d, q);
  const roles = d.kpis.flatMap((k) => {
    if (!unitFits(k) || (named && named.id !== k.id)) return [];
    const v = num.n * scale;
    const same = (x?: number) => x !== undefined && Math.abs(x - v) < 1e-6;
    if (same(k.baseline)) return [{ k, role: `the starting figure${k.baselineYear ? `, for ${k.baselineYear},` : ''} of`, w: 0 }];
    if (same(k.target)) return [{ k, role: 'the 2035 target for', w: 1 }];
    const y = Object.keys(k.years ?? {}).find((yr) => ['2028', '2030'].includes(yr) && kpiValue(k.years![yr], k.unit).replace(/[^\d.]/g, '') === String(num.n));
    return y ? [{ k, role: `the planned value for ${y} of`, w: 2 }] : [];
  }).sort((a, b) => a.w - b.w);

  const about = tokens(q.replace(num.re, ' ').replace(FINDER, ' ').replace(/\bmean(?:s|ing)?\b|\bsource\b|\binterpret\b|₱/gi, ' '));
  const pool: [CorpusEntry, number][] = [
    ...corpus.passages.filter((p) => /^Slide/.test(p.doc)).map((p): [CorpusEntry, number] => [p, 3]),
    ...corpus.passages.filter((p) => !/^Slide/.test(p.doc)).map((p): [CorpusEntry, number] => [p, p.kind === 'report' ? 2 : 1]),
    ...corpus.figures.map((p): [CorpusEntry, number] => [p, 0.5]),
  ];
  const hits = pool.flatMap(([e, w]) => {
    if (!num.re.test(e.text)) return [];
    const ls = linesOf(e);
    const i = ls.findIndex((l) => num.re.test(l));
    if (i < 0) return [];
    const line = ls[i];
    const has = new Set(tokens(`${line} ${e.title}`));
    const match = about.filter((t) => has.has(t)).length;
    const prose = line.includes(' | ') ? 0 : line.length > 50 ? 1.5 : -1;
    return [{ e, line, score: w + match * 4 + prose - (line.length > 420 ? 1.5 : 0) - (/^(?:Note|Source)|\bdoi\b|https?:|\(\d{4}\)\.|earlier (?:draft|figure|release)|supersed/i.test(line) ? 2.5 : 0), match }];
  }).filter((h) => !about.length || h.match || roles.length).sort((a, b) => b.score - a.score);
  const seen = new Set<string>(), docs = new Map<string, number>();
  const best = hits.filter((h) => {
    const key = h.line.slice(0, 60);
    if (seen.has(key) || (docs.get(h.e.doc) ?? 0) >= 1) return false;
    seen.add(key); docs.set(h.e.doc, (docs.get(h.e.doc) ?? 0) + 1);
    return true;
  }).slice(0, roles.length ? 2 : 3);
  if (!roles.length && !best.length) return null;

  const tidy = (l: string) => {
    if (l.includes(' | ')) { const [a, ...r] = l.replace(/^•\s*/, '').split(' | '); return `**${a}:** ${r.join('; ')}`; }
    return l.replace(/^•\s*/, '');
  };
  const clip = (l: string) => (l.length > 420 ? `${l.slice(0, 400).replace(/\s\S*$/, '')} …` : l);
  const parts: string[] = [];
  if (roles.length) {
    const top = roles.filter((r) => r.w === roles[0].w).slice(0, 4);
    if (top.length === 1) {
      const { k, role } = top[0];
      parts.push(`**${num.value}** is ${role} **${inSentence(k)}** in the ${kpiRowLink(k)}.${k.plain ? ` It measures ${lower(k.plain)}` : ''} ${sizeOfChange(k) ?? ''}`.trim());
    } else {
      parts.push(`In the Master KPI Registry, **${num.value}** is used for more than one KPI:\n\n${list(top.map(({ k, role }) => `${role} **${inSentence(k)}** (${kpiRowLink(k)})`))}`);
    }
  }
  if (best.length) parts.push(`${roles.length ? 'It also appears here:' : `This is where **${num.value}** appears:`}\n\n${list(best.map((h) => `${clip(tidy(h.line))} (${sourceLink(h.e)})`))}`);
  const k = roles[0]?.k ?? named;
  return reply(parts.join('\n\n'), [...(k ? [askMeaning(k), askWhere(k)] : []), 'What are the main targets for 2035?', 'What is in the Master KPI Registry?']);
}

// ─── Entry point ─────────────────────────────────────────────────────────────
const READ = /\binterpret\w*|\banaly[sz]\w*|\bmake sense of\b|\bhow (?:do|should|can|to) (?:i|we|you)?\s*(?:read|understand|judge)|\b(?:is|are) .*\b(?:good|bad|high|low|ambitious|realistic|achievable|possible|enough|on track|big|too)\b|\bon track\b|\bwhat (?:drives|affects|influences|moves)\b|\bdepends? on\b|\bhow (?:big|large|fast|much) .*\b(?:increase|decrease|change|growth|jump|gap|fall|rise)\b|\bimplications?\b|\bsignifican\w+/i;
const TELL = /\bexplain\b|\bmeans?\b|\bmeaning\b|\bunderstand\b|\btell me about\b|\bdescribe\b|\bwhat (?:is|does|are)\b|\bwhy (?:is|does|are)\b.*\b(?:matter|important|low|high)\b/i;
const DATA_WORD = /\b(?:figures?|numbers?|data|kpi|indicator|baseline|statistics?|percent(?:age)?|values?|bird-0\d\d)\b/i;
/** Questions with a more exact answer elsewhere in the engine. */
const OTHER = /\bbasilan\b|\blanao\b|\bmaguindanao\b|\btawi\b|\bsga\b|\bprovinces?\b|\bclusters?\b|\barchetypes?\b|\bloops?\b|\bobjectives?\b|\bwho\b|\bformula\b|\bwhy\b.*\b(?:poor|poverty)\b|\bsurvey\b|\brespondents?\b|\bcauses?\b/i;

export function dataGuide(corpus: Corpus, q: string, page?: string): Reply | null {
  const d = corpus.data;
  const first = slideAnswer(d, q, page) ?? thisPage(corpus, q, page) ?? exhibitAnswer(d, q, page) ?? chapterExhibits(d, q, page)
    ?? (LOCATE.test(q) ? null : kpiPlaceAnswer(d, q)) ?? (/\b(?:performance|scorecard) dashboard|\bdashboard\b.*\bperformance\b/i.test(q) ? dashboards(d, q) : null) ?? compareKpis(d, q) ?? locate(corpus, q) ?? kpiLists(d, q) ?? dashboards(d, q) ?? traceNumber(corpus, q);
  if (first) return first;
  if (OTHER.test(q) || MY_WORK.test(q)) return null;
  const k = kpiIn(d, q);
  if (!k) return null;
  const reading = READ.test(q) || (TELL.test(q) && DATA_WORD.test(q) && !yearsIn(q).length && !/\btargets?\b.*\bfor\b/i.test(q));
  return reading ? interpretKpi(d, k) : null;
}

/** First questions on a public page, about what is on that page. */
export function pageStarters(page?: string): string[] | null {
  const p = pageName(page);
  if (!p) return null;
  const doc = docOfPage(page);
  if (doc && doc !== 'Integrated report') return ['Explain this chapter', `Which tables and figures are in ${doc === 'Executive Summary' ? 'the Executive Summary' : doc}?`, 'What are the main targets for 2035?', 'What does the poverty incidence among families figure mean?'];
  const place = { 'basilan-outlook': 'Basilan', 'lanao-delsur-outlook': 'Lanao del Sur', 'lds-poa': 'Lanao del Sur', 'maguindanao-delnorte-outlook': 'Maguindanao del Norte', 'maguindanao-delsur-outlook': 'Maguindanao del Sur', 'sga-outlook': 'the Special Geographic Area', 'tawi-tawi-outlook': 'Tawi-Tawi', 'tawi-tawi-validation-workshop': 'Tawi-Tawi' }[p];
  if (place) return [`What are the investment opportunities in ${place}?`, `Which KPIs are linked to ${place}?`, `What is the target for halal-certified MSMEs in ${place}?`, `What are the main challenges in ${place}?`];
  if (/^(?:kpi|dashboard|strategic-dashboard)$/.test(p)) return ['What is in the Master KPI Registry?', 'What does the poverty incidence among families figure mean?', 'Explain the Executive Dashboard', 'Which KPIs should go down?'];
  if (p === 'management-flight-simulator') return ['How do I use the flight simulator?', 'What are the feedback loops in BIRD?', 'How fast must the economy grow to reach ₱550B?'];
  if (p === 'action-plan') return ['Which 2026 actions are critical?', 'What happens in Phase 1?', 'Which 2026 actions support the green economy?'];
  if (p === 'options') return ['Which strategy does BIRD recommend, and why?', 'How do the four strategy options compare?', 'How are SWOT scores calculated?', 'What do SO, WO, ST and WT mean?'];
  if (p === 'survey-dashboard' || p === 'lidepo-consultation') return ['What did survey respondents say?', 'What is BIRD 2026–2035 in simple words?', 'What are the five investment clusters?'];
  if (p === 'bird-territorial-orchestration') return ['Compare the provinces of BARMM', 'Which economic zones are planned?', 'Which tourism sites are planned?', 'Where is the Halal Park?'];
  if (p === 'contact') return ['How do I invest in BARMM?', 'What are the main risks?', 'What are the investment opportunities in Tawi-Tawi?'];
  return null;
}
