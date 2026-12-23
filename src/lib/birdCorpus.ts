/**
 * BIRD knowledge base: loading and search.
 *
 * src/data/bird/corpus.json is built by scripts/kb/build.py and holds
 *   facts     canonical figures from docs/DATA_REGISTER.md
 *   passages  the report, the provincial outlooks and the other public pages
 *   data      structured records: KPI registry, sites, provinces, actions, phases,
 *             loops, archetypes, clusters, objectives and roadmap arithmetic, where every
 *             table and figure is, and the slides' notes on how to read each chart
 *   figures   number tiles and texts of the other public pages, used to trace a figure
 *
 * Search is offline and deterministic: BM25 over passages, extractive answers, and
 * a link to the exact section so every answer can be checked against its source.
 *
 * This file is identical in bird-2035 and bird-validation-survey.
 */

export interface CorpusEntry {
  kind: 'fact' | 'report' | 'page';
  doc: string;
  title: string;
  href: string;
  text: string;
  source?: string;
  note?: string;
}

export interface KpiRecord {
  id: string;
  name: string;
  cluster: string;
  perspective: string;
  objective: string;
  objectiveName: string;
  lp: string[];
  unit: string;
  falls?: boolean;
  baselineText?: string;
  targetText?: string;
  /** Planned value per year, 2025 to 2035. Absent when no target is set. */
  years?: Record<string, number>;
  sites?: string[];
  plain?: string;
  formula?: string;
  lead?: string;
  /** Latest published reading, or a proxy, for KPIs without a target. */
  reading?: { values: Record<string, number>; proxy: boolean; source: string };
  type?: string;
  /** Dashboards that show it: Executive, BEIE, Investment Economics. */
  views?: string[];
  baseline?: number;
  baselineYear?: string;
  target?: number;
  /** The baseline is an upper limit ("Below ₱10B") or an estimate ("About 500"). */
  start?: 'limit' | 'estimate';
  /** The main mapped site, one of `sites`. */
  primary?: string;
  /** Economic activity it is linked to in the location file. */
  activity?: string;
  /** What to keep in mind when reading it (docs/data/bird-kpi-guide.json). */
  watch?: string;
}
/** A table, figure, chart or dashboard that readers can open. */
export interface Exhibit {
  kind: 'table' | 'figure' | 'chart' | 'dashboard';
  /** Number inside its chapter. Absent on the public pages. */
  num?: number;
  doc: string;
  title: string;
  href: string;
  kpis: string[];
  /** Its number in the integrated report, which counts across chapters. */
  full?: number;
  fullHref?: string;
  note?: string;
  alt?: string;
  cols?: string[];
  rows?: string[];
}
/** One "How to read this slide" note. */
export interface ReadingNote { slide: number; title: string; topic: string; text: string; href: string }
export interface ProvinceRecord {
  gdp2023?: string;
  mix?: string;
  strengths?: string;
  poverty2023?: number;
  poverty2025?: number;
  population?: string;
  /** What the province's own dashboard shows beside a regional KPI. */
  kpis?: Record<string, { value?: string; note?: string; focus?: string; source?: string; url?: string }>;
}
export interface BirdData {
  kpis: KpiRecord[];
  views: { id: string; label: string; title: string }[];
  /** The eight indicators that lead the Executive Dashboard, with their shared wording. */
  keyIndicators: { title: string; intro: string; note: string; items: { id: string; name: string; reading?: string; when?: string; proxy?: string }[] };
  scenarioIcor: { low: number; high: number; source: string };
  exhibits: Exhibit[];
  notes: ReadingNote[];
  sites: { id: string; name: string; province: string; category: string; lat: number; lon: number; town?: string }[];
  leveragePointNames: Record<string, string>;
  provinces: Record<string, ProvinceRecord>;
  towns: { name: string; province: string }[];
  masterplan: { sector: string; name: string; place: string; status: string }[];
  actions: {
    id: number; objective: string; lp: string; cluster: string; action: string; actionDesc: string;
    priority: string; due: string; status: string; budget: string; lead: string; support: string;
  }[];
  actionsTotal: string;
  glossary: { term: string; text: string }[];
  swot: Record<'strength' | 'weakness' | 'opportunity' | 'threat', { name: string; text: string }[]>;
  phases: { num: string; title: string; years: string; budget: string; focus: string; milestones: string[] }[];
  envelope: string;
  loops: { id: string; type: string; name: string; desc: string; leveragePoint: string }[];
  archetypes: { id: string; name: string; pattern: string; birdContext: string; intervention: string; leveragePoint: string }[];
  explorer: { id: string; code: string; name: string; summary: string; leverageResponse: string }[];
  clusters: { id: string; shortName: string; desc: string }[];
  leveragePoints: { id: string; name: string; desc: string }[];
  objectives: {
    bscCode: string; perspective: string; label: string; current: string; currentSub: string;
    target2030: string; target: string; leveragePoint: string;
  }[];
  math: {
    grdpBase: number; grdpTarget: number; runRate: number; requiredCAGR: number; trendLanding: number;
    shortfallAtTrend: number; deltaGRDP: number; reportICOR: string;
  };
}
export interface Corpus { version: number; facts: CorpusEntry[]; passages: CorpusEntry[]; figures: CorpusEntry[]; data: BirdData }

// ─── Text processing ────────────────────────────────────────────────────────
const STOP = new Set((
  'a an and are as at be by can could did do does for from has have how i in into is it its me of on or our ' +
  'should so than that the their them then there these they this to was we what when where which who why will ' +
  'with would you your about tell explain show give list describe bird birds roadmap please also any much many'
).split(' '));

const SYNONYMS: Record<string, string[]> = {
  economy: ['grdp'], economic: ['grdp'], gdp: ['grdp'], output: ['grdp'],
  poor: ['poverty'], literate: ['literacy'], literacy: ['literacy'],
  electricity: ['electrification'], power: ['electrification', 'energy'],
  invest: ['investment'], investors: ['investor'], approvals: ['approval'],
  money: ['financing', 'envelope'], budget: ['envelope', 'phase'], cost: ['investment', 'envelope'],
  timeline: ['phase'], phases: ['phase'], schedule: ['phase'],
  survey: ['validation', 'respondent'], stakeholders: ['respondent', 'validation'],
  recommendation: ['recommendation'], recommendations: ['recommendation'], policy: ['recommendation'],
  islamic: ['shariah', 'islamic'], sukuk: ['islamic'], takaful: ['islamic'],
  halal: ['halal', 'certification'], seaweed: ['seaweed', 'carrageenan'],
  jobs: ['employment', 'job'], employment: ['job'],
  icor: ['icor', 'capital'], leverage: ['leverage'], trillion: ['investment'],
  options: ['option', 'ieds'], strategy: ['ieds', 'strategy'],
  target: ['target'], targets: ['target'], goal: ['target'], goals: ['target'],
  sulu: ['sulu'], sga: ['special', 'geographic'],
  why: ['recommend', 'rank'], chosen: ['recommend', 'rank'], choose: ['recommend'], chose: ['recommend'],
  select: ['recommend'], selected: ['recommend'], best: ['recommend', 'rank'],
  leads: ['owner', 'secretariat'], lead: ['owner'], responsible: ['owner'],
  next: ['day', 'first'], soon: ['day', 'first'],
  internet: ['broadband'], wifi: ['broadband'], farmers: ['agriculture'], farming: ['agriculture'],
  fishing: ['fisheries'], tourists: ['tourism'], women: ['women', 'gender'], youth: ['youth', 'skills'],
  climate: ['climate', 'green'], conflict: ['peace', 'security'], clan: ['rido'],
};

function stem(w: string): string {
  if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/₱/g, ' php ')
    .replace(/[^a-z0-9.%\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w && !STOP.has(w))
    .map(stem);
}

function queryTokens(q: string): string[] {
  const base = tokens(q);
  const out = new Set(base);
  for (const w of q.toLowerCase().split(/[^a-z]+/)) for (const s of SYNONYMS[w] ?? []) out.add(stem(s));
  return [...out];
}

// ─── BM25 index ─────────────────────────────────────────────────────────────
interface Index { docs: { tf: Map<string, number>; len: number }[]; df: Map<string, number>; avg: number }

function buildIndex(entries: CorpusEntry[]): Index {
  const docs = entries.map((e) => {
    const toks = [...tokens(e.title), ...tokens(e.title), ...tokens(e.doc), ...tokens(e.text)];
    const tf = new Map<string, number>();
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { tf, len: toks.length };
  });
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avg = docs.reduce((s, d) => s + d.len, 0) / Math.max(1, docs.length);
  return { docs, df, avg };
}

function bm25(idx: Index, q: string[], i: number): { score: number; hits: number } {
  const k1 = 1.2, b = 0.75, N = idx.docs.length;
  const d = idx.docs[i];
  let score = 0, hits = 0;
  for (const t of q) {
    const f = d.tf.get(t);
    if (!f) continue;
    hits++;
    const n = idx.df.get(t) ?? 0;
    const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
    score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / idx.avg)));
  }
  return { score, hits };
}

// ─── Loading ────────────────────────────────────────────────────────────────
let loaded: Promise<{ corpus: Corpus; passIdx: Index; factIdx: Index }> | null = null;
export function loadCorpus() {
  if (!loaded) {
    loaded = import('@/data/bird/corpus.json').then((m) => {
      const corpus = (m.default ?? m) as Corpus;
      return { corpus, passIdx: buildIndex(corpus.passages), factIdx: buildIndex(corpus.facts) };
    });
    loaded.catch(() => { loaded = null; }); // allow a retry after a failed download
  }
  return loaded;
}

// ─── Answer composition ─────────────────────────────────────────────────────
const sentences = (t: string) =>
  t.split(/\n+/).flatMap((line) => (line.includes(' | ') || line.startsWith('•') ? [line] : line.split(/(?<=[.!?])\s+(?=[A-Z₱"“(])/)))
    .map((s) => s.trim()).filter((s) => s.length > 2 && !/^(?:Scroll|Click|Sources?:|Note\.|.*\bIsabela\b|Table \d|Figure \d|BIRD 2026–2035 Chapter)/.test(s));

function pickSentences(text: string, q: string[], max: number): string[] {
  const ss = sentences(text);
  const scored = ss.map((s, i) => {
    const st = new Set(tokens(s));
    const overlap = q.filter((t) => st.has(t)).length;
    return { s, i, overlap };
  });
  const best = scored.filter((x) => x.overlap > 0).sort((a, b) => b.overlap - a.overlap || a.i - b.i).slice(0, max);
  const chosen = best.length ? best : scored.slice(0, max);
  // One short sentence on its own rarely answers anything, so bring in the ones after it.
  for (let i = chosen[0].i + 1; i < scored.length && chosen.length < max && chosen.reduce((n, x) => n + x.s.length, 0) < 260; i++) {
    if (!chosen.includes(scored[i])) chosen.push(scored[i]);
  }
  chosen.sort((a, b) => a.i - b.i);
  return chosen.map((x) => x.s);
}

function formatLines(lines: string[]): string {
  return lines
    .map((l) => {
      if (l.includes(' | ')) {
        const cells = l.split(' | ');
        return `• **${cells[0]}:** ${cells.slice(1).join('; ')}`;
      }
      return l.startsWith('•') ? l : l;
    })
    .join('\n');
}

/** Leading icons and section numbers read badly in a sentence. */
const cleanTitle = (t: string) => t.replace(/^[^\p{L}\p{N}“"(]+/u, '').trim();
export const sourceLink = (e: CorpusEntry) => {
  const title = cleanTitle(e.title);
  return title && title !== e.doc ? `[${e.doc}, ${title}](${e.href})` : `[${e.doc}](${e.href})`;
};

export interface CorpusAnswer { text: string; score: number; kind: 'fact' | 'passage'; title: string }
export interface CorpusOptions {
  /** Links already shown in this conversation; used when the reader asks for more. */
  skip?: Set<string>;
  /** Skip the figure lookup and read the report instead. */
  passagesOnly?: boolean;
}

/** How much of the question's meaning a passage covers, weighted by how rare each word is. */
function coverage(idx: Index, base: string[], i: number): number {
  const N = idx.docs.length;
  let all = 0, hit = 0;
  for (const t of base) {
    const df = idx.df.get(t) ?? 0;
    // A word BIRD never uses is the strongest sign that the question is about something else.
    const w = Math.log(1 + (N + 0.5) / (df + 0.5)) * (df ? 1 : 1.6);
    all += w;
    if (idx.docs[i].tf.has(t)) hit += w;
  }
  return all ? hit / all : 0;
}
const MIN_COVERAGE = 0.45;
/** A short question has little to go on, so an answer has to contain nearly all of it. */
const enough = (idx: Index, base: string[], i: number) =>
  coverage(idx, base, i) >= (base.length <= 2 ? 0.5 : base.length <= 4 ? 0.66 : MIN_COVERAGE);

const FIGURE_Q = /\b(how much|how many|what is the|what's the|what are the|who is|target|baseline|rate|figure|number|percent|%|php|₱|level|share|milestone|incidence|value|requirement|envelope|budget|population|growth|score|weights?|phases?|how fast|when was|when did)\b/i;
const PROVINCE_Q = /\b(basilan|lanao|maguindanao|tawi|sga|special geographic|cotabato|bongao|lamitan|marawi)\b/i;
const GENERIC = new Set(['target', 'rate', 'level', 'figure', 'value', 'milestone', 'bangsamoro', 'barmm', 'region', 'regional', 'total', 'annual', 'year', 'bird', 'need', 'issue', 'say', 'report', 'budget', 'cost']);
const YEAR = /\b(20[2-4]\d)\b/g;

/** Best answer from the corpus, or null when nothing relevant was found. */
export async function answerFromCorpus(query: string, opts: CorpusOptions = {}): Promise<CorpusAnswer | null> {
  const { corpus, passIdx, factIdx } = await loadCorpus();
  const q = queryTokens(query);
  if (!q.length) return null;
  const need = q.length >= 3 ? 2 : 1;

  // 1. Canonical figures (data register), for figure-style questions.
  const years = [...query.matchAll(YEAR)].map((m) => m[1]);
  const factHits = corpus.facts
    .map((f, i) => {
      if (/supersed/i.test(f.title)) return { i, score: 0 };
      const r = bm25(factIdx, q, i);
      const inTitle = q.some((t) => !GENERIC.has(t) && tokens(f.title).includes(t));
      // Most of the specific words in the question must appear in the fact.
      const specific = [...new Set(tokens(query))].filter((t) => !GENERIC.has(t));
      const ft = new Set([...tokens(f.title), ...tokens(f.text)]);
      const covered = specific.filter((t) => ft.has(t)).length;
      if (!specific.length || covered / specific.length < 0.6) return { i, score: 0 };
      let score = r.hits >= need || (inTitle && r.hits >= 1) ? r.score : 0;
      for (const y of years) if (f.text.includes(y) || f.title.includes(y)) score += 2.5;
      // The register's headline poverty measure is families (full-year 2025).
      if (/, families$/.test(f.title)) score += 2;
      return { i, score };
    })
    .filter((x) => x.score > 3)
    .sort((x, y) => y.score - x.score);
  if (!opts.passagesOnly && factHits.length && FIGURE_Q.test(query)) {
    const top = factHits[0].score;
    const lead = corpus.facts[factHits[0].i];
    const specificInTitle = (f: CorpusEntry) => q.some((t) => !GENERIC.has(t) && tokens(f.title).includes(t));
    const chosen = [lead, ...factHits.slice(1)
      .filter((x) => x.score >= top * 0.55)
      .map((x) => corpus.facts[x.i])
      .filter(specificInTitle)
      .sort((a, b) => a.title.localeCompare(b.title))].slice(0, 4);
    // Register notes are editorial guidance; show one only when it is plain context.
    const showNote = (n?: string) => !!n && !/\b(never|must|do not|always|use the|label|supersed\w*)\b/i.test(n);
    const lines = chosen.map((f) => `**${f.title}:** ${f.text}` + (chosen.length === 1 && showNote(f.note) ? `\n\n${f.note}` : ''));
    const sources = [...new Set(chosen.map((f) => f.source).filter(Boolean))].join('; ');
    lines.push(`Source: ${sources || 'BIRD report'} · [Report, Table 7-6](/report/Chapter7.html#ch7-r)`);
    return { text: lines.join(chosen.length > 1 ? '\n' : '\n\n'), score: top, kind: 'fact', title: lead.title };
  }

  // 2. Report and outlook passages.
  const province = PROVINCE_Q.exec(query)?.[1]?.toLowerCase();
  const wantsAbbreviation = /\b(abbreviation|acronym|glossary|stand for)\b/i.test(query);
  const base = [...new Set(tokens(query))];
  const ranked = corpus.passages
    .map((p, i) => {
      if (opts.skip?.has(p.href) || (!wantsAbbreviation && /abbreviations/i.test(p.title))) return { i, hits: 0, score: 0 };
      const r = bm25(passIdx, q, i);
      let weight = 1;
      if (!province && p.kind === 'report') weight = 1.25;
      if (province && p.doc.toLowerCase().includes(province)) weight = 1.4;
      // Headings with one line of introduction under them say very little.
      if (p.text.length < 180 || /^(?:Note\.|Identifying|Scroll|Sections? [A-Z])/.test(p.text)) weight *= 0.55;
      if (/BIRD-\d{3}/.test(p.text)) weight *= 0.5; // KPI tables: the structured look-up answers these better
      return { i, hits: r.hits, score: r.score * weight };
    })
    .filter((r) => r.hits >= need)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .filter((r) => enough(passIdx, base, r.i));
  if (!ranked.length || ranked[0].score < 4) return null;

  const top = corpus.passages[ranked[0].i];
  const rows = top.text.split('\n').filter((l) => l.includes(' | '));
  const titleHit = q.some((t) => tokens(top.title).includes(t));
  const body = rows.length >= 3 && titleHit
    ? formatLines([...top.text.split('\n').filter((l) => !l.includes(' | ')).slice(0, 2), ...rows.slice(1, 9)])
    : formatLines(pickSentences(top.text, q, 4));
  const parts = [body, `Source: ${sourceLink(top)}`];
  const related = ranked.slice(1, 6).map((r) => corpus.passages[r.i])
    .find((p) => p.title !== top.title && ranked[0].score > 0);
  if (related && ranked[1] && ranked[1].score >= ranked[0].score * 0.75) parts.push(`Related: ${sourceLink(related)}`);
  return { text: parts.join('\n\n'), score: ranked[0].score, kind: 'passage', title: cleanTitle(top.title) };
}
