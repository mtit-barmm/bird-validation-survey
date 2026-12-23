/**
 * BIRD Assistant — the local engine behind every chat window.
 *
 * How a question is answered, in order:
 *   1. Greetings, thanks and "what can you do".
 *   2. Follow-ups ("what about 2030?", "why?", "tell me more") are joined to the
 *      question before them.
 *   3. SWOT score calculations, with the exact formulas in formulas.ts.
 *   4. The reader's own plan (platform) or the survey itself (validation survey).
 *   5. Exact look-ups in the structured data: KPIs, objectives, provinces, sites,
 *      actions, phases, loops, archetypes, clusters, leverage points, roadmap maths.
 *   6. Search of the BIRD report, data register, outlooks and public pages.
 *   7. An honest "I could not find that", with questions that do have answers.
 *
 * Nothing here calls an outside service and nothing is invented: every figure comes
 * from src/data/bird/corpus.json (built by scripts/kb/build.py), and every answer
 * links its source. Each reply also carries short follow-up prompts.
 *
 * CLP: LP1–LP5 (answers carry the leverage points recorded for each KPI and action).
 *
 * This file is identical in bird-2035 and bird-validation-survey.
 */
import {
  calculateStrengthRI, calculateOpportunityRI, calculateWeaknessRisk, calculateThreatVI,
} from './formulas';
import {
  answerFromCorpus, loadCorpus, tokens,
  type BirdData, type Corpus, type KpiRecord,
} from './birdCorpus';

// ─── Public contract ─────────────────────────────────────────────────────────
export type AssistantApp = 'platform' | 'survey';
export interface ChatTurn { role: string; content: string }
export interface AssistantContext {
  query: string;
  activeView?: string;
  /** The open strategic plan, if any. Read only; never leaves the browser. */
  plan?: unknown;
  /** Earlier turns, oldest first, without the current question. */
  history?: ChatTurn[];
  app?: AssistantApp;
}
export interface AssistantReply {
  text: string;
  /** Short follow-up questions the assistant can answer. */
  prompts: string[];
  /** False when nothing in the BIRD sources answers the question. */
  found: boolean;
}

export const ASSISTANT_NAME = 'BIRD Assistant';
const PLATFORM_URL = 'https://bird2026-2035.mtit-barmm.com';

// ─── Greeting and starter prompts ────────────────────────────────────────────
export function greetingMessage(app: AssistantApp = 'platform'): string {
  return app === 'survey'
    ? 'As-salamu alaykum! I am the BIRD Assistant. I can explain any part of this survey and the ideas behind it, in plain words.\n\nPick a question below, or type your own.'
    : 'As-salamu alaykum! I am the BIRD Assistant. I know the BIRD 2026–2035 report, its targets, the provinces and how this platform works.\n\nPick a question below, or type your own.';
}

const STARTERS: Record<string, string[]> = {
  default: [
    'What is BIRD 2026–2035 in simple words?',
    'What are the main targets for 2035?',
    'What are the five investment clusters?',
    'What are the investment opportunities in Tawi-Tawi?',
  ],
  dashboard: [
    'What are the main targets for 2035?',
    'How fast must the economy grow to reach ₱550B?',
    'Which 2026 actions are critical?',
    'What happens in Phase 1?',
  ],
  swot: [
    'How are SWOT scores calculated?',
    'Score a threat with impact 4 and likelihood 5',
    'How do I add SWOT factors?',
    'What are the biggest threats to investment in BARMM?',
  ],
  systems: [
    'Explain Fixes that Fail in simple words',
    'What are the feedback loops in BIRD?',
    'What are the five leverage points?',
    'How do I build a causal loop diagram?',
  ],
  strategy: [
    'Which strategy does BIRD recommend, and why?',
    'How do the four strategy options compare?',
    'What do SO, WO, ST and WT mean?',
    'How do I add a strategic option?',
  ],
  scorecard: [
    'What are the four scorecard perspectives?',
    'What is the target for halal-certified MSMEs?',
    'Explain objective F4',
    'How do I add an objective and its KPIs?',
  ],
  paps: [
    'What is ZBIP and why does it matter?',
    'Which 2026 actions support the green economy?',
    'Which of my projects are delayed?',
    'How do I create a PAP?',
  ],
  simulator: ['How do I use the flight simulator?', 'How fast must the economy grow to reach ₱550B?', 'What are the feedback loops in BIRD?', 'What are the five leverage points?'],
  templates: ['How do I use a plan template?', 'What should I do first in a new plan?', 'What are the four scorecard perspectives?'],
  team: ['How do I invite a team member?', 'How do I share my plan?', 'Who are the main actors in the BIRD ecosystem?'],
  export: ['How do I export my plan?', 'What is still missing from my plan?', 'Give me a summary of my plan'],
  survey: [
    'What is this survey for?',
    'How long does the survey take?',
    'Is my information private?',
    'What is the BEIE framework?',
  ],
};

/** Questions to show before the reader has asked anything. */
export function starterPrompts(activeView = 'default', app: AssistantApp = 'platform'): string[] {
  if (app === 'survey') return STARTERS.survey;
  return STARTERS[activeView] ?? STARTERS.default;
}

// ─── Small helpers ───────────────────────────────────────────────────────────
const REPLY = (text: string, prompts: string[] = []): AssistantReply => ({ text, prompts, found: true });
const list = (items: string[]) => items.map((i) => `• ${i}`).join('\n');
const joinAnd = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const PROPER = /^(?:Islamic|Shariah|Bangsamoro|Muslim|Mindanao|Negosyo|Basilan|Lanao|Maguindanao|Tawi|Cotabato|Marawi|Lamitan|Bongao|Al-|Agus|Polloc|Takaful|Waqf|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|I$)/;
const lowerWord = (w: string) => (PROPER.test(w) || /^[^a-z]*[A-Z][^\s]*[A-Z\d]/.test(w) ? w : w.charAt(0).toLowerCase() + w.slice(1));
/** Lower-case the first word, unless it is a name or an abbreviation. */
const lower = (s: string) => s.replace(/^\S+/, lowerWord);
/** Lower-case a whole title, for use inside a sentence. */
const phrase = (s: string) => s.replace(/[^\s/]+/g, lowerWord);
const YEARS = /\b20(?:2[4-9]|3[0-5])\b/g;
const yearsIn = (s: string) => [...new Set(s.match(YEARS) ?? [])];

const PROVINCES: [RegExp, string, string][] = [
  [/\bbasilan\b|\blamitan\b/i, 'Basilan', '/basilan-outlook.html'],
  [/\blanao(?: del sur)?\b|\bmarawi\b/i, 'Lanao del Sur', '/lanao-delsur-outlook.html'],
  [/\bmaguindanao del norte\b|\bmdn\b/i, 'Maguindanao del Norte', '/maguindanao-delnorte-outlook.html'],
  [/\bmaguindanao del sur\b|\bmds\b/i, 'Maguindanao del Sur', '/maguindanao-delsur-outlook.html'],
  [/\btawi[\s-]*tawi\b|\bbongao\b/i, 'Tawi-Tawi', '/tawi-tawi-outlook.html'],
  [/\bsga\b|\bspecial geographic\b/i, 'Special Geographic Area', '/sga-outlook.html'],
  [/\bcotabato city\b|\bcity of cotabato\b/i, 'Cotabato City', '/maguindanao-delnorte-outlook.html'],
];
const provincesIn = (q: string) => {
  const hit = PROVINCES.filter(([re]) => re.test(q));
  // "Maguindanao" alone means both provinces.
  return hit.length || !/\bmaguindanao\b/i.test(q) ? hit : PROVINCES.filter(([, n]) => n.startsWith('Maguindanao'));
};

/** Common Filipino question words and terms, so simple mixed-language questions work. */
const FILIPINO: [RegExp, string][] = [
  [/\banu-?ano (?:po )?(?:ang|ba ang)\b/gi, 'what are the'], [/\bano(?:ng)? (?:po )?(?:ba )?(?:ang|yung)\b|\bano ba\b/gi, 'what is'],
  [/\bbakit\b/gi, 'why'], [/\bpaano (?:po )?(?:ako )?(?:mag-?invest|mamuhunan)\b/gi, 'how do I invest'], [/\bpaano\b/gi, 'how do I'],
  [/\bsino(?:-sino)?\b/gi, 'who is'], [/\bmagkano\b/gi, 'how much is'], [/\bilan\b/gi, 'how many'], [/\bsaan\b|\bnasaan\b/gi, 'where'], [/\bkailan\b/gi, 'when'],
  [/\bkahirapan\b/gi, 'poverty'], [/\b(?:trabaho|hanapbuhay)\b/gi, 'jobs'], [/\bkuryente\b/gi, 'electricity'],
  [/\blalawigan\b/gi, 'province'], [/\bmamumuhunan\b/gi, 'investors'], [/\b(?:pamumuhunan|puhunan)\b/gi, 'investment'],
  [/\bkailangan(?: na)?\b/gi, 'needed'], [/\bmahalaga\b/gi, 'important'], [/\bmagsasaka\b/gi, 'farmers'], [/\bmangingisda\b/gi, 'fishers'], [/\b(?:ka)?babae(?:han)?\b|\bkababaihan\b/gi, 'women'],
  [/\bng\b|\bsa\b/gi, 'of'], [/\bang\b|\bmga\b/gi, ''],
];

/** Domain words that people often misspell. A word is corrected only when BIRD never uses it as typed. */
const KNOWN = ('basilan lanao maguindanao cotabato lamitan marawi bongao poverty investment investor halal islamic finance ' +
  'literacy electrification electricity broadband archetype leverage scorecard perspective objective cluster governance ' +
  'strategy strategic seaweed fisheries tourism certification foundations transformers enablers connectors financiers ' +
  'employment infrastructure weakness strength opportunity threat likelihood calculate province population budget phase ' +
  'framework survey template commons reinforcing balancing').split(' ');

function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

function tidyQuestion(q: string, isKnown: (w: string) => boolean): string {
  let out = q.normalize('NFKC').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
  for (const [re, en] of FILIPINO) out = out.replace(re, en);
  return out.replace(/[A-Za-z]{5,}/g, (w) => {
    const lw = w.toLowerCase();
    if (KNOWN.includes(lw) || isKnown(lw)) return w;
    const max = lw.length >= 8 ? 2 : 1;
    let best = '', score = max + 1;
    for (const k of KNOWN) {
      const d = distance(lw, k, max);
      if (d < score) { best = k; score = d; }
    }
    return best || w;
  }).replace(/\s+/g, ' ').trim();
}

// ─── 1. Greetings and small talk ─────────────────────────────────────────────
const SALAM = /\b(?:as+[\s-]*)?s[ae]la+m+u?\b|\bsalaam\b|\bassalam\w*/i;
const HELLO = /^(?:hi+|hello+|hey+|good (?:morning|afternoon|evening|day)|kumusta(?: ka)?|magandang \w+|greetings)\b/i;
const THANKS = /\b(?:thanks?|thank you|thank u|salamat|shukran|jazak\w*|magsukol)\b/i;
const BYE = /^(?:bye|goodbye|see you|paalam|ma'?a? ?salama)\b/i;
const POLITE = /\b(?:wa ?alaykum|alaykum|alaikum|wr|wb|wa|rahmatullahi?|barakatuh?|warahmatullahi?|wabarakatuh?|everyone|there|bird|assistant|po|very much|so much|a lot|again|for (?:the|your) \w+|how are you(?: today)?|and|you|khayran|khairan|allahu?|allah)\b/gi;

function smallTalk(q: string, ctx: AssistantContext): AssistantReply | null {
  const app = ctx.app ?? 'platform';
  const starters = starterPrompts(ctx.activeView, app).slice(0, 3);
  const rest = (re: RegExp) => q.replace(re, ' ').replace(POLITE, ' ').replace(/[^a-z0-9]+/gi, ' ').trim();
  if (SALAM.test(q) && rest(SALAM).length < 3) {
    return REPLY('Wa alaykumus salam wa rahmatullahi wa barakatuh! How can I help you today?', starters);
  }
  if (HELLO.test(q) && rest(HELLO).length < 3) {
    return REPLY('As-salamu alaykum, and welcome! What would you like to know?', starters);
  }
  if (THANKS.test(q) && rest(THANKS).length < 3) return REPLY('You are most welcome. Is there anything else you would like to know?', starters);
  if (BYE.test(q)) return REPLY('Ma’a salama! Come back any time.', []);
  if (/^(?:ok(?:ay)?|yes|sure|great|nice|good|no|nothing|alright)[.! ]*$/i.test(q)) {
    return REPLY('Good. What would you like to look at next?', starters);
  }
  if (/\b(?:who|what) are you\b|\bwhat can you (?:do|help|answer)|\bhow can you help\b|^help\W*$|\bare you (?:an? )?(?:ai|human|robot|bot|chatgpt|person)\b|\byour name\b/i.test(q)) {
    return REPLY(
      app === 'survey'
        ? 'I am the BIRD Assistant. I am a computer helper, not a person. I can:\n\n' + list([
          'explain any survey section or term in plain words',
          'tell you how your answers are saved and used',
          'give figures and targets from the BIRD 2026–2035 report, with a link to the source',
        ]) + '\n\nI cannot see or change your survey answers.'
        : 'I am the BIRD Assistant. I am a computer helper, not a person. I can:\n\n' + list([
          'give figures and targets from the BIRD 2026–2035 report, with a link to the source',
          'compare provinces, KPIs, phases and strategy options',
          'explain systems thinking and calculate SWOT scores',
          'summarise your open plan and suggest the next step',
          'show you how to use each part of this platform',
        ]) + '\n\nI answer inside your browser, from BIRD’s own data. If I do not know something, I will say so.',
      starters,
    );
  }
  return null;
}

// ─── 2. Follow-up questions ──────────────────────────────────────────────────
const MORE = /^(?:(?:please )?(?:tell me |show me |give me )?(?:some )?more(?: (?:details?|information|info|about (?:it|this|that)))?|explain (?:more|further)|go on|continue|elaborate|details?)(?: please)?$/i;
const FOLLOW = /^(?:and |so |ok(?:ay)? |then )*(?:what about|how about|what of|and for|and in|and|for|in)\s+(?:the |in |for |by )*(.+)$/i;
const PRONOUN = /\b(?:it|its|that|this|they|them|their|those|these)\b/i;

/** Words (stemmed) that ask about something without naming it. */
const NO_SUBJECT = /^(?:matter|measur|lead|led|start|begin|end|finish|cost|fund|pay|paid|work|help|mean|important|risk|benefit|target|baseline|track|happen|support|need|calculat|comput|chang|change|reduc|reduce|increas|increase|improv|improve|achiev|achieve|reach|own|owner|responsible|budget|sourc|source|good|bad|affect|big|long|much|real|true|possible|realistic|enough|better|word|simple|plain|example|again|short|summary|detail|\d+)$/;

interface Resolved { query: string; more: boolean }

function subjectOf(q: string): string {
  return q
    .replace(/^(?:please )?(?:can you |could you )?(?:tell me about|explain|describe|show me|give me|what (?:is|are|was|were)|which|who (?:is|are)|how (?:is|are|much|many|do|does)|why (?:is|are|does|do)|where (?:is|are)|compare|the)\b\s*/i, '')
    .replace(/[?!.]+$/, '').trim();
}

function resolveFollowUp(q: string, prev: string | null): Resolved {
  const t = q.replace(/[?!.]+$/, '').trim();
  if (!prev) return { query: q, more: false };
  if (MORE.test(t)) return { query: prev, more: true };
  if (/^(?:but )?(?:why|how come|why (?:is that|so|not))$/i.test(t)) return { query: `why ${subjectOf(prev)}`, more: false };

  const lead = FOLLOW.exec(t);
  const words = t.split(' ').length;
  const bare = lead ? lead[1] : words <= 3 ? t : null;
  if (bare) {
    const years = yearsIn(bare);
    if (years.length && bare.replace(YEARS, '').replace(/\b(?:and|by|in|to)\b/gi, '').trim() === '') {
      return { query: `${prev.replace(/[?!.]+$/, '').replace(/\s*\b(?:in|by|for)\s+(?=20\d\d)/gi, ' ').replace(YEARS, '').trim()} in ${years.join(' and ')}`, more: false };
    }
    const here = provincesIn(bare);
    const before = provincesIn(prev);
    const onlyPlace = here.length > 0 && here.reduce((s, [re]) => s.replace(re, ''), bare).replace(/\b(?:and|del sur|province|the)\b|[^a-z]/gi, '').length < 3;
    if (onlyPlace && (lead || before.length)) {
      let base = prev.replace(/[?!.]+$/, '');
      for (const [re] of before) base = base.replace(re, '');
      base = base.replace(/\b(?:in|of|for|about|and)\s*$/i, '').replace(/\s+/g, ' ').trim();
      return { query: `${base} in ${here.map(([, n]) => n).join(' and ')}`, more: false };
    }
    if (lead && before.length && !here.length) return { query: `${bare} in ${before.map(([, n]) => n).join(' and ')}`, more: false };
    if (lead) return { query: bare, more: false };
  }
  // "How is it measured?" needs the earlier subject; "Explain Fixes that Fail" has its own.
  const ownSubject = tokens(t).filter((w) => !NO_SUBJECT.test(w));
  if (PRONOUN.test(t) && words <= 9 && !ownSubject.length && !/\bthis (?:survey|platform|app|page|tool|section)\b/i.test(t)) {
    return { query: `${t} ${subjectOf(prev)}`, more: false };
  }
  return { query: q, more: false };
}

/** Walk the conversation so that chains such as "poverty?", "2030?", "Basilan?" keep their subject. */
function resolveConversation(ctx: AssistantContext, fix: (s: string) => string): Resolved {
  let prev: string | null = null;
  for (const turn of (ctx.history ?? []).filter((h) => h.role === 'user').slice(-6)) {
    const q = fix(turn.content);
    if (!q || smallTalk(q, ctx)) continue;
    prev = resolveFollowUp(q, prev).query;
  }
  return resolveFollowUp(fix(ctx.query), prev);
}

// ─── 3. SWOT scores ──────────────────────────────────────────────────────────
const CALC = /\b(?:calculat|comput|scor|rate|what(?:'s| is) the (?:ri|vi|risk))\w*/i;
const QUADRANTS = [
  { re: /\bstrengths?\b/i, name: 'strength', index: 'Relevance Index', formula: '(impact × likelihood) ÷ 5', max: 5, fn: calculateStrengthRI },
  { re: /\bopportunit\w*/i, name: 'opportunity', index: 'Relevance Index', formula: '√(impact × likelihood)', max: 5, fn: calculateOpportunityRI },
  { re: /\bweakness\w*/i, name: 'weakness', index: 'Risk Index', formula: 'impact × likelihood', max: 25, fn: calculateWeaknessRisk },
  { re: /\bthreats?\b/i, name: 'threat', index: 'Vulnerability Index', formula: '(impact² × likelihood) ÷ 25', max: 5, fn: calculateThreatVI },
] as const;

function readScores(q: string): { impact: number; likelihood: number } | null {
  const n = '(\\d+(?:\\.\\d+)?)';
  const after = (w: string) => new RegExp(`\\b${w}\\b(?: score| rating)?(?: is| of| at|:|=)?\\s*${n}`, 'i').exec(q);
  const before = (w: string) => new RegExp(`${n}\\s*(?:/ ?5 )?(?:for |on )?${w}\\b`, 'i').exec(q);
  const i = after('impact') ?? before('impact');
  const l = after('likelihood') ?? after('probability') ?? before('likelihood');
  if (i && l) return { impact: +i[1], likelihood: +l[1] };
  const pair = new RegExp(`${n}\\s*(?:x|×|\\*|and|,)\\s*${n}`, 'i').exec(q);
  return pair ? { impact: +pair[1], likelihood: +pair[2] } : null;
}

function calculation(q: string): AssistantReply | null {
  const quads = QUADRANTS.filter((x) => x.re.test(q));
  const s = readScores(q);
  if (!s || (!CALC.test(q) && !(quads.length && /impact|likelihood/i.test(q)))) return null;
  if (!quads.length && !/swot|impact|likelihood|\bri\b|\bvi\b|risk index/i.test(q)) return null;
  if (![s.impact, s.likelihood].every((x) => x >= 1 && x <= 5)) {
    return REPLY('Impact and likelihood each go from 1 (very low) to 5 (very high). Please give me two numbers in that range.', ['Score a threat with impact 4 and likelihood 5']);
  }
  const lines = (quads.length ? quads : QUADRANTS).map((x) =>
    `• **${x.name[0].toUpperCase()}${x.name.slice(1)}:** ${x.index} = ${x.formula} = **${x.fn(s.impact, s.likelihood)}** (highest possible: ${x.max})`);
  const tip = quads.length === 1
    ? `\n\n${/strength|opportunity/.test(quads[0].name) ? 'A higher score means it is a better one to build on.' : 'A higher score means it needs attention sooner.'}`
    : '\n\nEach type of factor has its own formula, so compare scores only within the same type.';
  return REPLY(`With impact ${s.impact} and likelihood ${s.likelihood}:\n\n${lines.join('\n')}${tip}`,
    ['How are SWOT scores calculated?', 'What are the biggest threats to investment in BARMM?', 'What do SO, WO, ST and WT mean?']);
}

const formulas = () => REPLY(
  'You give each factor two scores from 1 to 5: **impact** (how much it matters) and **likelihood** (how likely it is). BIRD then uses one formula for each type:\n\n' +
  '| Type | Index | Formula | Highest |\n|---|---|---|---|\n' +
  '| Strength | Relevance Index (RI) | (impact × likelihood) ÷ 5 | 5 |\n' +
  '| Opportunity | Relevance Index (RI) | √(impact × likelihood) | 5 |\n' +
  '| Weakness | Risk Index | impact × likelihood | 25 |\n' +
  '| Threat | Vulnerability Index (VI) | (impact² × likelihood) ÷ 25 | 5 |\n\n' +
  'In some places the platform calls the RI the Resilience Index. It is the same score.',
  ['Score a threat with impact 4 and likelihood 5', 'Score a strength with impact 5 and likelihood 4', 'What do SO, WO, ST and WT mean?'],
);

// ─── 4a. The reader's plan ───────────────────────────────────────────────────
interface PlanLike {
  name?: string;
  swotItems?: { category: string; description: string; impactScore: number; likelihoodScore: number }[];
  strategicOptions?: { title: string; optionType: string; selected?: boolean; priorityScore?: number; feasibilityScore?: number }[];
  objectives?: { objective: string; perspective: string; kpis?: { name?: string; status?: string }[] }[];
  paps?: { name: string; budget?: number; spent?: number; status?: string; progress?: number; endDate?: string }[];
  cldNodes?: unknown[];
}
const MY_PLAN = /\b(?:my|our)\b.*\b(?:plan|swot|factors?|strengths?|weakness(?:es)?|opportunit(?:y|ies)|threats?|options?|strateg(?:y|ies)|objectives?|kpis?|paps?|projects?|programmes?|programs?|activities|budget|spending|progress|dashboard)\b|\b(?:this|the open|the current|current) plan\b/i;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const peso = (n: number) => {
  const a = Math.abs(n);
  const t = (x: number) => String(Math.round(x * 100) / 100);
  return a >= 1e9 ? `₱${t(n / 1e9)}B` : a >= 1e6 ? `₱${t(n / 1e6)}M` : `₱${Math.round(n).toLocaleString('en-US')}`;
};

function planAnswer(q: string, raw: unknown): AssistantReply | null {
  const next = /\bwhat (?:should|do|can) (?:i|we) do (?:next|first|now)\b|\bnext step\b|\bwhere (?:do|should) (?:i|we) start\b|\bmissing from\b|\bfirst in a new plan\b/i.test(q);
  if (!MY_PLAN.test(q) && !next) return null;
  if (/^(?:how (?:do|can|to)|where (?:do|can))\b/i.test(q) && !next) return null; // a how-to question
  const p = raw as PlanLike | null | undefined;
  const flow = 'Work in this order: **SWOT Analysis**, **Systems Thinking**, **Strategic Options**, **Balanced Scorecard**, **PAPs Management**, then follow progress on the **MEL Dashboard**.';
  if (!p) {
    return REPLY(`I cannot see an open plan. Choose one with **Select Plan** at the top of the page, or press **New Plan**.\n\n${flow}`,
      ['How do I use a plan template?', 'How do I add SWOT factors?']);
  }
  const swot = p.swotItems ?? [], opts = p.strategicOptions ?? [], objs = p.objectives ?? [], paps = p.paps ?? [];
  const kpis = objs.reduce((n, o) => n + (o.kpis?.length ?? 0), 0);
  const of = (c: string) => swot.filter((s) => s.category === c);

  const nextStep = (): string => {
    if (!swot.length) return 'Start with **SWOT Analysis**. Press **Add SWOT factors**, or **Add from BIRD evidence** to begin with the report’s own list.';
    const empty = ['strength', 'weakness', 'opportunity', 'threat'].filter((c) => !of(c).length);
    if (empty.length) return `Your SWOT has no ${joinAnd(empty).replace(' and ', ' or ')} yet. Add at least one of each, so your strategies rest on the full picture.`;
    if (!p.cldNodes?.length) return 'Open **Systems Thinking** and press **Build from SWOT** to see how your factors affect one another.';
    if (!opts.length) return 'Open **Strategic Options** and turn your SWOT into SO, WO, ST and WT strategies.';
    if (!opts.some((o) => o.selected)) return 'You have strategic options, but none is selected. Choose the ones you will carry forward.';
    if (!objs.length) return 'Open the **Balanced Scorecard** and add objectives for your selected strategies.';
    if (!kpis) return 'Your objectives have no KPIs yet. Add at least one measure to each.';
    if (!paps.length) return 'Open **PAPs Management** and add the projects that will deliver your objectives.';
    return 'All the parts are in place. Keep PAP progress and spending up to date, and review the **MEL Dashboard** regularly.';
  };
  if (next) return REPLY(nextStep(), ['Give me a summary of my plan', 'Which of my projects are delayed?']);

  const quad = QUADRANTS.find((x) => x.re.test(q));
  if (quad) {
    const ranked = of(quad.name).map((s) => ({ s, v: quad.fn(s.impactScore, s.likelihoodScore) })).sort((a, b) => b.v - a.v);
    if (!ranked.length) return REPLY(`Your plan has no ${quad.name} recorded yet. You can add one in **SWOT Analysis**.`, ['How do I add SWOT factors?']);
    return REPLY(`Your plan has ${ranked.length} under “${quad.name}”. The highest by ${quad.index}:\n\n${list(ranked.slice(0, 5).map(({ s, v }) => `${s.description} (**${v}**)`))}`,
      ['What should I do next?', 'Give me a summary of my plan']);
  }
  if (/\b(?:delay|late|behind|overdue|at risk|over ?spent|over budget)/i.test(q)) {
    const today = new Date().toISOString().slice(0, 10);
    const late = paps.filter((x) => x.status === 'delayed' || (x.endDate && x.endDate.slice(0, 10) < today && !['completed', 'cancelled'].includes(x.status ?? '')));
    const over = paps.filter((x) => (x.budget ?? 0) > 0 && (x.spent ?? 0) > (x.budget ?? 0));
    if (!paps.length) return REPLY('Your plan has no projects yet. You can add them in **PAPs Management**.', ['How do I create a PAP?']);
    const parts = [late.length ? `**Late (${late.length})**\n${list(late.slice(0, 6).map((x) => `${x.name}, ${x.progress ?? 0}% done`))}` : 'No project in your plan is marked late or past its end date.'];
    if (over.length) parts.push(`**Over budget (${over.length})**\n${list(over.slice(0, 6).map((x) => `${x.name}: ${peso(x.spent!)} spent of ${peso(x.budget!)}`))}`);
    return REPLY(parts.join('\n\n'), ['How much of my budget is spent?', 'What should I do next?']);
  }
  const budget = paps.reduce((n, x) => n + (x.budget ?? 0), 0), spent = paps.reduce((n, x) => n + (x.spent ?? 0), 0);
  if (/\b(?:budget|spen[dt]|spending|cost)\b/i.test(q)) {
    return REPLY(budget
      ? `Your plan has ${count(paps.length, 'project')} with a total budget of **${peso(budget)}**. So far **${peso(spent)}** is spent, or ${Math.round((spent / budget) * 100)}%.`
      : 'No project budget is recorded in your plan yet.', ['Which of my projects are delayed?', 'What should I do next?']);
  }
  return REPLY(`**${p.name || 'Your plan'}** has:\n\n${list([
    `${count(swot.length, 'SWOT factor')} (${count(of('strength').length, 'strength')}, ${count(of('weakness').length, 'weakness', 'weaknesses')}, ${count(of('opportunity').length, 'opportunity', 'opportunities')}, ${count(of('threat').length, 'threat')})`,
    `${count(opts.length, 'strategic option')}, ${opts.filter((o) => o.selected).length} selected`,
    `${count(objs.length, 'objective')} with ${count(kpis, 'KPI')}`,
    `${count(paps.length, 'project')}${budget ? `, with ${peso(spent)} spent of ${peso(budget)}` : ''}`,
  ])}\n\n**Next step:** ${nextStep()}`, ['What is my biggest threat?', 'Which of my projects are delayed?', 'How do I export my plan?']);
}

// ─── 4b. How to use the platform and the survey ──────────────────────────────
type Guide = [RegExp, string, string[]];
const PLATFORM_GUIDES: Guide[] = [
  [/\b(?:add|enter|create|import|record|fill|do|start|make)\b.*\b(?:swot|strengths?|weakness\w*|threats?|factors?)\b/i,
    '**To add SWOT factors**\n\n1. Open **SWOT Analysis** from the sidebar.\n2. Press **Add SWOT factors** to type your own, or **Add from BIRD evidence** to bring in the report’s list.\n3. Score each factor from 1 to 5 for impact and for likelihood. The platform works out the index for you.\n4. Press **Save Changes** when you edit a factor.',
    ['How are SWOT scores calculated?', 'How do I build a causal loop diagram?']],
  [/\b(?:causal loop|cld|loop diagram|systems? (?:map|diagram)|draw|nodes?|arrows?)\b/i,
    '**To build a causal loop diagram**\n\n1. Open **Systems Thinking**.\n2. Press **Build from SWOT** to start with your own factors, or **Add Node** to start empty.\n3. Press **Add Arrow** to show what affects what.\n4. Press **Analyze Loops**. The platform finds the reinforcing and balancing loops.\n5. Press **Save Snapshot** to keep a version you can return to.',
    ['What are the feedback loops in BIRD?', 'Explain Fixes that Fail in simple words']],
  [/\b(?:mel|monitoring) dashboard\b|\bdashboard\b/i,
    'Open **MEL Dashboard** from the sidebar. MEL means monitoring, evaluation and learning. It shows the main KPIs, the five leverage points and the progress of the three phases.',
    ['What are the main targets for 2035?', 'What happens in Phase 1?']],
  [/\b(?:strateg(?:y|ies|ic)|tows|options?)\b/i,
    '**To add a strategic option**\n\n1. Open **Strategic Options**.\n2. Press **Add Strategy**.\n3. Choose the type: SO, WO, ST or WT.\n4. Give it a priority and a feasibility score, then press **Save**.\n5. Select the options you want to carry into the Balanced Scorecard.',
    ['What do SO, WO, ST and WT mean?', 'Which strategy does BIRD recommend, and why?']],
  [/\b(?:objectives?|kpis?|scorecard|bsc)\b/i,
    '**To add an objective and its KPIs**\n\n1. Open **Balanced Scorecard**.\n2. Press **Add Objective** under the right perspective, or **Add BIRD Objectives** to use the report’s set.\n3. On an objective, press **Add KPI**, or **Suggest BIRD KPIs** for measures from the report.',
    ['What are the four scorecard perspectives?', 'What are the main targets for 2035?']],
  [/\b(?:paps?|projects?|programmes?|programs?|activit(?:y|ies))\b/i,
    '**To create a PAP** (a programme, activity or project)\n\n1. Open **PAPs Management**.\n2. Press **Create New PAP**.\n3. Fill in the name, type, owner, dates and budget, then press **Confirm Creation**.\n4. Edit the PAP to link it to an objective, and to update its progress and spending as work goes on.',
    ['Which of my projects are delayed?', 'Which 2026 actions are critical?']],
  [/\b(?:export|download|print|pdf|word|excel|report from my plan)\b/i,
    '**To export your plan**\n\n1. Open **Plan Generator** from the sidebar.\n2. Press **Preview** to check it.\n3. Choose **PDF**, **Word** or **Excel**, or press **Print**.',
    ['What is still missing from my plan?', 'How do I share my plan?']],
  [/\b(?:invite|team|member|organi[sz]ation|collaborat\w*)\b/i,
    '**To invite a team member**\n\n1. Open **Team Collaboration**.\n2. Create your organisation first if you have not done so.\n3. Press **Invite**, then enter the person’s email and role.',
    ['How do I share my plan?']],
  [/\b(?:share|link|whatsapp)\b/i,
    '**To share your plan**\n\n1. Open **Team Collaboration** and press **Share Plan**.\n2. Copy the link, or send it by email or WhatsApp.\n3. You can remove someone’s access later with **Revoke access**.\n\nAnyone with a public link can open the plan, so share it with care.',
    ['How do I invite a team member?', 'How do I export my plan?']],
  [/\btemplates?\b/i,
    '**To use a template**\n\n1. Open **Templates Library**.\n2. Open a template to see what it holds, or compare a few.\n3. Press **Use Template**. It becomes a new plan that you can edit.\n\nYou can also save your own plan there with **Save Current Plan as Template**.',
    ['What should I do first in a new plan?', 'How do I add SWOT factors?']],
  [/\b(?:new plan|create a plan|start a plan|switch plan|select plan|make a plan)\b/i,
    'Press **New Plan** at the top of the page to start one, or **Select Plan** to open another. The **Templates Library** is the quickest way to begin with content already in place.',
    ['How do I use a plan template?', 'What should I do first in a new plan?']],
  [/\b(?:sign ?(?:in|up)|log ?in|account|register an account|google)\b/i,
    'Press **Sign In** at the top of the page. You can use an email and password, or **Continue with Google**. If you are new, choose **Sign Up**.\n\nIf you forgot your password, press **Forgot password?** in the same window.',
    ['How do I create a new plan?', 'How do I share my plan?']],
  [/\bpassword\b/i,
    'Press **Sign In**, then **Forgot password?**. You will get an email with a link to set a new one. Please never type a password in this chat.', ['How do I sign in?']],
  [/\b(?:simulat\w*|what[- ]if|flight)\b/i,
    'Open **Management Flight Simulator** from the sidebar. Move the policy levers and watch how the results change up to 2035. There is also a [public version](/management-flight-simulator.html). The results are planning scenarios, not forecasts.',
    ['How fast must the economy grow to reach ₱550B?', 'What are the feedback loops in BIRD?']],
  [/\b(?:dark mode|light mode|theme|settings|language)\b/i,
    'Open **Settings** from the sidebar. You will find tabs for your profile, notifications, theme, language, security and this assistant.', ['How do I sign in?']],
  [/\b(?:tour|tutorial|user manual|guide|learn (?:to use )?(?:this|the) platform|use (?:this|the) platform)\b/i,
    'The [user manual](/user-manual.html) explains every module step by step. You can also start the **Navigation Tutorial** from the sidebar for a guided tour.\n\nWork in this order: SWOT Analysis, Systems Thinking, Strategic Options, Balanced Scorecard, PAPs Management, MEL Dashboard.',
    ['What should I do first in a new plan?', 'How do I use a plan template?']],
];

const SURVEY_SECTIONS = [
  'Welcome and orientation', 'Privacy and consent', 'About you', 'BEIE framework and systems thinking',
  'Cluster 1: Foundations', 'Cluster 2: Transformers', 'Cluster 3: Enablers', 'Cluster 4: Connectors', 'Cluster 5: Financiers',
  'Operating systems', 'Recommended strategy (IEDS) and the three phases', 'Metrics and KPIs', 'Balanced Scorecard',
  'Priority actions and budget', 'Resources and engagement', 'Review and submit',
];
const SURVEY_GUIDES: Guide[] = [
  [/\bhow long\b|\bhow many minutes\b|\btime (?:does|will|to)\b/i,
    'It takes about 20 to 30 minutes. You do not need to finish in one sitting: your answers are kept on this device, so you can close the page and continue later in the same browser.',
    ['Do I need to answer every question?', 'What are the survey sections?']],
  [/\b(?:privacy|private|confidential|anonym\w*|personal (?:data|information)|my (?:data|information|name|answers|email)|data privacy|safe)\b/i,
    'Your answers are combined with everyone else’s before they are reported, and public reports do not name you. Giving your name or contact details is your choice. The survey follows the Data Privacy Act of 2012.\n\nRead the [privacy policy](https://bird-validation-survey.mtit-barmm.com/privacy-policy) for the details.',
    ['Why does the survey ask for my consent?', 'Do I need to answer every question?']],
  [/\bconsent\b/i,
    'By law we need your clear permission before we use your answers. That is why the final consent in the last section is required. Without it the survey cannot be submitted.',
    ['Is my information private?', 'How do I submit the survey?']],
  [/\b(?:every|all|skip|required|optional|mandatory|must i)\b.*\b(?:questions?|answer|fields?|sections?|required|optional)\b|\bskip\b/i,
    'No. Almost every question is optional, so you can skip what does not fit you. Only the final consent is required to submit.',
    ['How long does the survey take?', 'How do I submit the survey?']],
  [/\b(?:save|saved|continue later|come back|resume|draft|lost|offline|no internet|connection)\b/i,
    'Your answers are saved on this device as you go. When you return in the same browser, the survey opens where you stopped. If the connection drops when you submit, the survey keeps your response and sends it when you are back online.',
    ['How long does the survey take?', 'How do I submit the survey?']],
  [/\bsubmit\w*|\bfinish\b|\bcomplete the survey\b/i,
    'Go to the last section, **Review & Submit**. Check your answers, tick the final consent, then press **Submit Survey**. If something is missing, the page shows you where.',
    ['Is my information private?', 'What happens to my answers?']],
  [/\b(?:what happens|how will|used for|use my answers|results?)\b/i,
    'Your answers help test and improve the BIRD roadmap: its framework, targets, priorities and budget. You can see combined results on the [validation results page](/survey-dashboard.html).',
    ['What did earlier respondents say?', 'What is BIRD 2026–2035 in simple words?']],
  [/\bsections?\b|\bparts of the survey\b/i,
    `The survey has 16 short sections:\n\n${SURVEY_SECTIONS.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
    ['How long does the survey take?', 'What is the BEIE framework?']],
  [/\bswot\b|\bimpact\b|\blikelihood\b|\bscale\b|\bscor(?:e|ing)\b/i,
    'You score each factor from 1 (very low) to 5 (very high), once for **impact** and once for **likelihood**. There is no wrong answer: use your own experience. BIRD then combines the two into one score for each type of factor.',
    ['How are SWOT scores calculated?', 'What is the BEIE framework?']],
  [/\bwho (?:can|should|may)\b.*\b(?:answer|join|take)\b|\bam i allowed\b/i,
    'Anyone with a stake in BARMM’s economy is welcome: government staff, business owners, investors, farmers and fishers, civil society, teachers, students and community members.',
    ['How long does the survey take?', 'Is my information private?']],
  [/\b(?:what|why)\b.*\b(?:this survey|the survey|survey (?:for|about)|validation survey)\b/i,
    'This survey asks people who know the Bangsamoro to check the BIRD 2026–2035 investment roadmap. You tell us whether its framework, targets and priorities make sense where you live and work. Your answers help improve the plan.',
    ['How long does the survey take?', 'What is BIRD 2026–2035 in simple words?', 'Is my information private?']],
];

const HOW_TO = /\bhow (?:do|can|could|should|to|would)\b|\bwhere (?:do|can|is the)\b|\bshow me how\b|\bsteps to\b|\bhelp me (?:add|create|export|share|build|use|invite|sign|make)\b|\bi (?:want|need) to (?:add|create|export|share|build|invite|sign|make|print|download)\b/i;
function guide(q: string, app: AssistantApp): AssistantReply | null {
  if (app === 'survey') {
    const about = /\bsurvey\b|\bmy (?:answers?|information|data|responses?|name|email)\b|\bquestions?\b|\bconsent\b|\bsubmit|\bprivate\b|\bprivacy\b|\bsave|\bsections?\b|\bscor(?:e|ing)\b|\bdraft\b|\bskip\b|\boffline\b/i;
    if (/\brespondents?\b|\bsurvey (?:say|show|found|finding)|\bcalculated\b|\bformula/i.test(q) || !about.test(q)) return null;
    const hit = SURVEY_GUIDES.find(([re]) => re.test(q));
    return hit ? REPLY(hit[1], hit[2]) : null;
  }
  if (!HOW_TO.test(q) && !/\b(?:forgot|reset) (?:my |the )?password\b|\bsign ?in\b|\bnavigation tutorial\b/i.test(q)) return null;
  if (!/\b(?:i|we|to|me)\b|\bwhere\b/i.test(q) || /\binvest\b|\bbarmm\b|\bbangsamoro\b/i.test(q)) return null;
  const hit = PLATFORM_GUIDES.find(([re]) => re.test(q));
  return hit ? REPLY(hit[1], hit[2]) : null;
}

// ─── 5. Exact look-ups ───────────────────────────────────────────────────────
const KPI_LINK = '[KPI registry](/kpi.html#bird-kpi-registry)';
const MEASURE = /\b(?:targets?|baselines?|goals?|how (?:much|many|high|low|far|big|fast)|rates?|figures?|numbers?|percent(?:age)?|levels?|values?|kpis?|indicators?|current(?:ly)?|now|today|latest|status|incidence|by 20\d\d|in 20\d\d|20\d\d|measured?|formula|what does .* mean)\b|%/i;

/** Everyday names for each KPI, most specific first. */
const KPI_NAMES: [RegExp, string][] = [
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

const plainName = (k: KpiRecord) => k.name
  .replace(/\s*\((?:[^)]*(?:₱|%|no\.|pp|days|\/10|M\b|5 provinces)[^)]*)\)\s*$/i, '')
  .replace(/^GRDP, five provinces$/, 'The regional economy (GRDP)')
  .trim();

function kpiValue(v: number, unit: string): string {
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

const LP_TEXT = (d: BirdData, ids: string[]) => ids.map((l) => `${l} (${phrase(d.leveragePointNames[l] ?? '')})`).join(' and ');

function kpiAnswer(k: KpiRecord, d: BirdData, q: string): AssistantReply {
  const name = plainName(k);
  const parts: string[] = [];
  const asked = yearsIn(q).filter((y) => k.years?.[y] !== undefined);
  if (k.years && k.targetText) {
    const target = k.targetText.replace(/^≤\s*/, 'no more than ');
    if (asked.length) {
      parts.push(`**${name}**: ${joinAnd(asked.map((y) => (y === '2035' ? `the 2035 target is **${lower(target)}**` : `the plan for ${y} is **${kpiValue(k.years![y], k.unit)}**`)))}.`);
      parts.push(`It started at ${lower(k.baselineText ?? 'a level still to be set')}${asked.includes('2035') ? '' : `, and the 2035 target is ${lower(target)}`}.`);
    } else {
      parts.push(`**${name}** starts at **${lower(k.baselineText ?? 'a level still to be set')}**. The target for 2035 is **${lower(target)}**.`);
      parts.push(`On the way there, the plan is ${kpiValue(k.years['2028'], k.unit)} by 2028 and ${kpiValue(k.years['2030'], k.unit)} by 2030.`);
    }
  } else {
    parts.push(`**${name}** is tracked (${k.id}), but BIRD has not set a target for it yet.`);
    if (k.reading) {
      const vals = Object.entries(k.reading.values).map(([y, v]) => `${y}: ${v}`).join('; ');
      parts.push(`${k.reading.proxy ? 'The closest published figures' : 'The latest readings'} are ${vals} (${k.reading.source}).`);
    }
  }
  if (k.plain) parts.push(`In plain words: ${lower(k.plain)}`);
  if (k.formula && /\b(?:measured?|formula|calculated|computed)\b/i.test(q)) parts.push(`It is worked out as: ${k.formula}.`);
  else if (/\bmeasured?\b/i.test(q)) parts.push('The registry gives the unit and the yearly plan for it, but no separate formula.');
  if (/\bwho\b|\bleads?\b|\bresponsible\b/i.test(q)) parts.push(k.lead ? `Lead: ${k.lead}.` : 'The registry does not name one lead office for this KPI.');
  const siteNames = (k.sites ?? []).map((id) => d.sites.find((s) => s.id === id)?.name).filter(Boolean) as string[];
  const facts = [`Supports objective ${k.objective}, ${phrase(k.objectiveName)}`, `Leverage points: ${LP_TEXT(d, k.lp)}`];
  if (siteNames.length) facts.push(`Tracked mainly in ${joinAnd(siteNames.slice(0, 4))}`);
  const note = k.years ? 'These yearly figures are planning values, not results. ' : '';
  const sibling = d.kpis.find((x) => x.objective === k.objective && x.id !== k.id && x.years) ?? d.kpis.find((x) => x.lp[0] === k.lp[0] && x.id !== k.id && x.years);
  return REPLY(`${parts.join(' ')}\n\n${list(facts)}\n\n${note}Source: ${KPI_LINK}, ${k.id}`, [
    k.years ? (asked.includes('2030') ? 'What about 2035?' : 'What about 2030?') : 'What are the main targets for 2035?',
    `Explain ${k.lp[0]}`,
    sibling ? `What is the target for ${lower(plainName(sibling)).replace(/^the regional economy \(gRDP\)/i, 'the regional economy')}?` : 'What are the main targets for 2035?',
  ]);
}

const HEADLINE = ['BIRD-001', 'BIRD-002', 'BIRD-006', 'BIRD-007', 'BIRD-008', 'BIRD-003', 'BIRD-026', 'BIRD-018'];
function headlineTargets(d: BirdData, years: string[]): AssistantReply {
  const y = years.find((x) => x !== '2035');
  const rows = HEADLINE.map((id) => d.kpis.find((k) => k.id === id)!).map((k) =>
    `| ${plainName(k)} | ${k.baselineText} | ${kpiValue(k.years![y ?? '2030'], k.unit)} | ${k.targetText} |`);
  return REPLY(`These are the main BIRD targets:\n\n| Measure | Start | ${y ?? '2030'} | 2035 |\n|---|---|---|---|\n${rows.join('\n')}\n\nThe yearly figures are planning values, not results. Source: ${KPI_LINK} (58 KPIs)`,
    ['How fast must the economy grow to reach ₱550B?', 'What is the target for Islamic banking?', 'What happens in Phase 1?']);
}

const PERSPECTIVES: [RegExp, string, string][] = [
  [/\bfinancial\b(?! inclusion)/i, 'Financial', 'F'],
  [/\bstakeholders?\b/i, 'Stakeholder', 'S'],
  [/\binternal process\b/i, 'Internal Process', 'P'],
  [/\blearning (?:and|&) growth\b|\blearning\b/i, 'Learning & Growth', 'L'],
];
const objectiveName = (d: BirdData, code: string) =>
  d.kpis.find((k) => k.objective === code)?.objectiveName ?? d.objectives.find((o) => o.bscCode === code)?.label ?? code;

function objectiveAnswer(d: BirdData, code: string): AssistantReply | null {
  const o = d.objectives.find((x) => x.bscCode === code);
  if (!o) return null;
  const linked = d.kpis.filter((k) => k.objective === code);
  const start = /^not measured/i.test(o.current) ? 'not measured yet' : `${lower(o.current)} ${o.currentSub}`.trim();
  const also = linked.length ? `\n\nKPIs under this objective: ${joinAnd(linked.map((k) => `${plainName(k)} (${k.id})`))}.` : '';
  const next = `${code[0]}${+code.slice(1) + 1}`;
  return REPLY(`**${code}: ${objectiveName(d, code)}** sits in the ${o.perspective} perspective of the Balanced Scorecard.\n\n${list([
    `Main measure: ${o.label}`, `Starting point: ${start}`, `2030 checkpoint: ${o.target2030}`, `2035 target: ${o.target.replace(/ by 2035$/, '')}`, `Leverage points: ${o.leveragePoint.replace('+', ' and ')}`,
  ])}${also}\n\nSource: [Report, Chapter 5](/report/Chapter5.html)`,
  [d.objectives.some((x) => x.bscCode === next) ? `Explain objective ${next}` : 'What are the four scorecard perspectives?', `Explain ${o.leveragePoint.slice(0, 3)}`, 'What are the main targets for 2035?']);
}

function scorecard(d: BirdData, q: string, factText: (t: string) => string): AssistantReply {
  const one = PERSPECTIVES.find(([re]) => re.test(q));
  if (one) {
    const rows = d.objectives.filter((o) => o.bscCode[0] === one[2]);
    return REPLY(`The **${one[1]}** perspective has ${rows.length} objectives:\n\n${list(rows.map((o) => `**${o.bscCode}** ${objectiveName(d, o.bscCode)}: ${phrase(o.label)}, ${o.target}`))}\n\nSource: [Report, Chapter 5](/report/Chapter5.html)`,
      [`Explain objective ${one[2]}1`, 'What are the four scorecard perspectives?', 'What are the main targets for 2035?']);
  }
  return REPLY(`The Balanced Scorecard looks at the plan from four sides. Each one supports the next:\n\n${list([
    '**Learning and Growth:** the skills and systems we must build first',
    '**Internal Process:** what government and partners must do well',
    '**Stakeholder:** what people, businesses and investors gain',
    '**Financial:** the economic results that follow',
  ])}\n\nTheir weights: ${factText('BSC causal weights')}. Together they hold ${d.objectives.length} objectives.\n\nSource: [Report, Chapter 5](/report/Chapter5.html)`,
  ['What are the Financial objectives?', 'What are the Learning and Growth objectives?', 'Explain objective F1']);
}

function clusterAnswer(d: BirdData, q: string): AssistantReply | null {
  const one = d.clusters.find((c) => new RegExp(`\\b${c.shortName.replace(/s$/, '')}s?\\b`, 'i').test(q) || new RegExp(`\\b(?:cluster ?${c.id[1]}|${c.id})\\b`, 'i').test(q));
  if (one && one.id !== 'C0') {
    const kpis = d.kpis.filter((k) => k.cluster === one.shortName && k.years);
    const arch = d.explorer.find((e) => e.code.startsWith(one.id));
    const next = d.clusters.find((c) => c.id === `C${(+one.id[1] % 5) + 1}`)!;
    return REPLY(`**${one.shortName}** is cluster ${one.id[1]} of the BEIE framework. It covers ${phrase(one.desc)}.\n\n` +
      (arch ? `**The trap to watch is “${arch.name}”.** ${PLAIN_PATTERN[squash(arch.name)] ?? ''}\n\n**In BARMM:** ${arch.summary.replace(/ \([BR]\d?\)/g, '')}\n\n**What BIRD proposes:** ${arch.leverageResponse.replace(/\s*\(Chapter 2[^)]*\)/g, '')}\n\n` : '') +
      `**KPIs in this cluster:** ${joinAnd(kpis.slice(0, 5).map((k) => lower(plainName(k))))}.\n\nSource: [Report, Chapter 2](/report/Chapter2.html) and ${KPI_LINK}`,
    [`What is the ${next.shortName} cluster?`, 'What are the five investment clusters?', arch ? `Explain ${arch.name} in simple words` : 'What are the five leverage points?']);
  }
  if (/\b(?:beie|clusters?|operating systems?)\b/i.test(q)) {
    const five = d.clusters.filter((c) => c.id !== 'C0');
    return REPLY(`**BEIE** stands for Bangsamoro Economic and Investment Ecosystem. It sees the economy as one living system, not as separate sectors. It has five clusters:\n\n${
      five.map((c) => `${c.id[1]}. **${c.shortName}:** ${phrase(c.desc)}`).join('\n')}\n\nAll five rest on shared operating systems: ${phrase(d.clusters.find((c) => c.id === 'C0')!.desc)}. When one cluster is weak, it holds the others back.\n\nSource: [BEIE framework page](/ieb.html)`,
    ['What is the Foundations cluster?', 'What is the Financiers cluster?', 'What is moral governance?']);
  }
  return null;
}

/** Why each point matters, and what BIRD does about it (report, Chapter 2; clds.ts LEVERAGE_POINTS). */
const LP_PLAIN: Record<string, [string, string]> = {
  LP1: ['If buyers abroad trust the Bangsamoro halal mark, local firms can sell to a far larger market. If they do not, the rest of the halal plan stalls.', 'get the Bangsamoro Halal Board (BHB) recognised under the international OIC/SMIIC halal standards'],
  LP2: ['Power, roads, ports, internet and skills set a ceiling on growth. New investors cannot work without them, so raising this ceiling helps every sector at once.', 'build the ZBIP power link and solar mini-grids, expand digital services, and match training to the jobs that industry needs'],
  LP3: ['Investors come when rules are clear and kept. Their taxes then help pay for better government, which brings more investors.', 'set up one place to help investors (BIF-Net), support them after approval, and make moral governance part of daily work'],
  LP4: ['Many families and small firms avoid loans with interest. Without Shariah-compliant finance they cannot save, borrow or grow through banks.', 'expand Al-Amanah Islamic Bank, takaful, waqf and Islamic fintech for small firms'],
  LP5: ['Forests and coasts can earn money while they are protected, for example through carbon credits. That gives communities a reason to keep them.', 'pass the Forestry Code, sign JMC 2026-01, and set up carbon and ecosystem-service payments for local governments'],
};
const LP_NAMES: [RegExp, string][] = [
  [/halal/i, 'LP1'], [/infrastructure|energy|connectivity/i, 'LP2'], [/governance|investor confidence/i, 'LP3'],
  [/islamic finance/i, 'LP4'], [/green/i, 'LP5'],
];
function leveragePoint(d: BirdData, q: string): AssistantReply | null {
  let id = /\b(?:clp|lp) ?-?([1-5])\b/i.exec(q)?.[1];
  const topic = /\bleverage points?\b|\bclps?\b|\blps?\b/i.test(q);
  if (!id && topic) id = LP_NAMES.find(([re]) => re.test(q))?.[1][2];
  if (id) {
    const lp = `LP${id}`;
    const kpis = d.kpis.filter((k) => k.lp[0] === lp && k.years).slice(0, 4);
    const acts = d.actions.filter((a) => a.lp.includes(lp)).slice(0, 3);
    const arch = d.archetypes.filter((a) => a.leveragePoint.includes(lp)).map((a) => `“${a.name.replace(/["“”]/g, '')}”`);
    return REPLY(`**${lp}: ${d.leveragePointNames[lp]}**\n\n**Why it matters:** ${LP_PLAIN[lp][0]}\n\n**What BIRD does:** ${LP_PLAIN[lp][1]}.\n\n${list([
      ...(arch.length ? [`Pattern it helps to break: ${joinAnd(arch.slice(0, 3))}`] : []),
      `KPIs that show progress: ${joinAnd(kpis.map((k) => lower(plainName(k))))}`,
      ...(acts.length ? [`2026 actions: ${joinAnd(acts.map((a) => a.action))}`] : []),
    ])}\n\nSource: [Report, Chapter 2](/report/Chapter2.html) and ${KPI_LINK}`,
    [`Explain LP${(+id % 5) + 1}`, 'What are the five leverage points?', 'Which 2026 actions are critical?']);
  }
  if (!topic) return null;
  return REPLY(`BIRD has five critical leverage points. These are places where a small, well-chosen change moves the whole system:\n\n${
    list(d.leveragePoints.map((l) => `**${l.id}:** ${d.leveragePointNames[l.id]}`))}\n\nSource: [Report, Chapter 2](/report/Chapter2.html)`,
  ['Why is halal certification a leverage point?', 'Explain LP2', 'Explain LP4']);
}

const mil = (s: string) => s.replace(/ \(100% by 2040\)/, ' (100% by 2040)');
function phaseAnswer(d: BirdData, q: string): AssistantReply | null {
  const m = /\bphases? ?(?:0?([1-3])|(one|two|three)|(i{1,3})\b)/i.exec(q);
  const word = m && (m[1] ?? { one: '1', two: '2', three: '3' }[(m[2] ?? '').toLowerCase()] ?? (m[3] ? String(m[3].length) : null));
  const n = word ?? (/\bfoundation building\b/i.test(q) ? '1' : /\bacceleration\b/i.test(q) ? '2' : /\bconsolidation\b/i.test(q) ? '3' : null);
  if (n) {
    const p = d.phases[+n - 1];
    return REPLY(`**Phase ${n}: ${p.title}** runs from ${p.years.replace(' – ', ' to ')}. The planned public budget is **${p.budget}**, and the focus is to ${lower(p.focus)}.\n\nMain milestones:\n\n${list(p.milestones.map(mil))}\n\nThe budget is a planning range, not an approved appropriation. Source: [Report, Chapter 6](/report/Chapter6.html)`,
      [n === '3' ? 'What happens in Phase 1?' : `What happens in Phase ${+n + 1}?`, 'Which 2026 actions are critical?', 'How much investment does BIRD need?']);
  }
  if (!/\bphases?\b|\btimeline\b|\bimplementation (?:plan|schedule)\b/i.test(q)) return null;
  return REPLY(`BIRD runs in three phases, with a planned public budget of **${d.envelope}** in total:\n\n${
    d.phases.map((p, i) => `${i + 1}. **${p.title}** (${p.years.replace(' – ', ' to ')}), ${p.budget}: ${lower(p.focus)}`).join('\n')}\n\nThese are planning ranges, not approved appropriations. Source: [Report, Chapter 6](/report/Chapter6.html)`,
  ['What happens in Phase 1?', 'What happens in Phase 2?', 'How much investment does BIRD need?']);
}

function actionAnswer(d: BirdData, q: string): AssistantReply | null {
  const asks = /\b(?:actions?|priorit(?:y|ies)|milestones?|initiatives?)\b/i.test(q);
  if (!asks || !/\b(?:2026|actions?|q[1-4]|critical|urgent|this year)\b/i.test(q) || /\bphase\b/i.test(q)) return null;
  const num = /\baction (?:no\.? |number |#)?(\d{1,2})\b/i.exec(q)?.[1];
  const a1 = num ? d.actions.find((a) => a.id === +num) : undefined;
  if (a1) {
    return REPLY(`**Action ${a1.id}: ${a1.action}**\n\n${a1.actionDesc}\n\n${list([`Due: ${a1.due}`, `Budget: ${a1.budget}`, `Lead: ${a1.lead}`, `Support: ${a1.support}`, `Leverage point: ${a1.lp}`])}\n\nSource: [Report, Chapter 7](/report/Chapter7.html)`,
      ['Which 2026 actions are critical?', `Explain ${a1.lp.slice(0, 3)}`, 'What are all the 2026 actions?']);
  }
  let rows = d.actions;
  let label = 'The 2026 plan has';
  let critical = false;
  const lp = /\blp ?([1-5])\b/i.exec(q)?.[1] ?? (/\bgreen\b|\bcarbon\b/i.test(q) ? '5' : /\bislamic (?:finance|bank)/i.test(q) ? '4' : /\bhalal\b/i.test(q) ? '1' : undefined);
  const quarter = /\bq([1-4])\b/i.exec(q)?.[1];
  const lead = /\b(mtit|mafar|menre|tesda|bpda|bhb|mfbm|doe|spda|mole)\b/i.exec(q)?.[1];
  if (lp) { rows = rows.filter((a) => a.lp.includes(`LP${lp}`)); label = `For LP${lp} (${phrase(d.leveragePointNames[`LP${lp}`])}), the 2026 plan has`; }
  if (/\b(?:critical|urgent|most important|time-critical)\b/i.test(q)) { rows = rows.filter((a) => a.priority === 'critical'); critical = true; }
  if (quarter) { rows = rows.filter((a) => a.due.includes(`Q${quarter}`)); label += ` for Q${quarter}`; }
  if (lead) { rows = rows.filter((a) => a.lead.toUpperCase().includes(lead.toUpperCase())); label += `, led by ${lead.toUpperCase()},`; }
  if (!rows.length) return REPLY('I found no 2026 action that matches all of that. Try asking for the critical actions, or for one leverage point.', ['Which 2026 actions are critical?', 'Which 2026 actions support the green economy?']);
  const all = rows.length === d.actions.length;
  return REPLY(`${label} ${count(rows.length, critical ? 'critical action' : 'action')}${all ? ` with a combined cost of ${d.actionsTotal}, most of it for the ₱6.67B ZBIP power link` : ''}:\n\n${
    list(rows.map((a) => `**${a.action}** (action ${a.id}), due ${a.due}, ${a.budget}, led by ${a.lead}`))}\n\nSource: [Report, Chapter 7](/report/Chapter7.html)`,
  [`Tell me about action ${rows[0].id}`, all ? 'Which 2026 actions are critical?' : 'What are all the 2026 actions?', 'What happens in Phase 1?']);
}

/** Each pattern in everyday words, keyed by its squashed name. */
const PLAIN_PATTERN: Record<string, string> = {
  'fixes fail': 'A quick fix makes a problem look better for a while, but its side effects bring the problem back, often worse. It is like taking a painkiller and never treating the illness.',
  'shifting burden': 'People lean on an easy, temporary answer, so the real solution is never built. The longer this goes on, the harder it is to stop leaning.',
  'success to successful': 'Whoever gets ahead first receives more support, so they pull further ahead. Those who start behind get less and fall further back, even when they have good potential.',
  'growth and underinvestment': 'Growth is strong at first, but nobody builds enough capacity in time. Service slows, customers or investors leave, and growth stops.',
  escalation: 'Two sides each act to protect themselves. Each sees the other’s move as a threat and answers with a bigger one, until both spend their energy on the contest and not on progress.',
  'big man': 'Too much power sits with one person or family. Favours replace fair rules, those left out grow resentful, and public money is wasted.',
  'tragedy of commons': 'Many people use the same shared resource, such as a fishing ground or a forest. Each takes a little more for good reasons, until there is nothing left for anyone.',
  'limits to growth': 'Growth goes well until it meets a ceiling, such as weak power supply or too few skilled workers. Pushing harder does not help. The ceiling has to be raised.',
  'drifting goals': 'When a target is hard to reach, people quietly lower the target instead of fixing the cause. Little by little, poor results start to look normal.',
};

const squash = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z]+/g, ' ').replace(/\b(?:the|that|archetype)\b/g, '').replace(/\s+/g, ' ').trim();
function systemsAnswer(d: BirdData, q: string): AssistantReply | null {
  const code = /\b([RB][1-4])\b/i.exec(q)?.[1]?.toUpperCase();
  const loop = code && /\bloop|cycle|explain|what|describe|analy|how|^[rb][1-4]$/i.test(q) ? d.loops.find((l) => l.id === code) : undefined;
  if (loop) {
    const other = d.loops.find((l) => l.id !== loop.id && l.type === loop.type)!;
    return REPLY(`**${loop.id}: ${loop.name}** is a ${loop.type} loop. ${loop.type === 'reinforcing' ? 'That means it feeds itself: once it moves, it keeps going in the same direction, good or bad.' : 'That means it holds change back until its cause is fixed.'}\n\n**How it runs:** ${loop.desc}\n\nMain leverage point: ${LP_TEXT(d, [loop.leveragePoint])}.\n\nSource: [Report, Chapter 2](/report/Chapter2.html)`,
      [`Explain loop ${other.id}`, 'What are the feedback loops in BIRD?', `Explain ${loop.leveragePoint}`]);
  }
  const sq = ` ${squash(q)} `;
  const names = [...d.archetypes.map((a) => a.name), ...d.explorer.map((e) => e.name)]
    .map((n) => ({ n, key: squash(n.replace(/\(.*\)/, '').replace(/["“”]/g, '')) }))
    .filter((x) => x.key.length > 5 && sq.includes(` ${x.key} `))
    .sort((a, b) => b.key.length - a.key.length);
  const acode = /\barchetype ?a?([1-7])\b|\bA([1-7])\b/.exec(q);
  const key = names[0]?.key ?? (acode ? squash(d.archetypes[+(acode[1] ?? acode[2]) - 1].name.replace(/\(.*\)/, '')) : null);
  if (key) {
    const a = d.archetypes.find((x) => squash(x.name.replace(/\(.*\)/, '')) === key);
    const e = d.explorer.find((x) => squash(x.name) === key);
    const title = (e?.name ?? a!.name).replace(/["“”]/g, '');
    const plain = PLAIN_PATTERN[key];
    const parts = [`**${title}** is a pattern that shows up in many places. ${plain ?? a?.pattern ?? e!.summary}`];
    if (a) parts.push(`**In BARMM:** ${a.birdContext}`);
    else if (e) {
      if (plain) parts.push(`**In BARMM:** ${e.summary}`);
      parts.push(`**What helps:** ${e.leverageResponse.replace(/\s*\(Chapter 2[^)]*\)/g, '')}`);
    }
    if (a) parts.push(`**What helps:** ${a.intervention}`);
    const others = d.archetypes.filter((x) => x !== a).map((x) => x.name.replace(/["“”]| Archetype|\s*\(.*\)/g, ''));
    return REPLY(`${parts.join('\n\n')}\n\nSource: [Report, Chapter 2](/report/Chapter2.html)`,
      [`Explain ${others[title.length % others.length]} in simple words`, 'What are the systems archetypes?', 'What are the five leverage points?']);
  }
  if (/\barchetypes?\b/i.test(q)) {
    return REPLY(`An archetype is a pattern that systems fall into again and again. BIRD works with these seven:\n\n${
      list(d.archetypes.map((a) => `**${a.name.replace(/["“”]/g, '')}:** ${PLAIN_PATTERN[squash(a.name.replace(/\(.*\)/, '').replace(/["“”]/g, ''))]?.split('. ')[0].replace(/\.$/, '') ?? a.pattern}.`))}\n\nSource: [Report, Chapter 2](/report/Chapter2.html)`,
    ['Explain Fixes that Fail in simple words', 'Explain Shifting the Burden in simple words', 'What are the feedback loops in BIRD?']);
  }
  if (/\b(?:feedback|causal|reinforcing|balancing)\b.*\bloops?\b|\bloops?\b|\bcausal loop diagram\b|\bcld\b/i.test(q)) {
    const row = (t: string) => list(d.loops.filter((l) => l.type === t).map((l) => `**${l.id}** ${l.name}`));
    return REPLY(`A feedback loop is a chain of causes that comes back to where it started. BIRD tracks eight.\n\n**Reinforcing loops** feed themselves and speed change up:\n${row('reinforcing')}\n\n**Balancing loops** hold change back until their cause is fixed:\n${row('balancing')}\n\nSource: [Report, Chapter 2](/report/Chapter2.html)`,
      ['Explain loop R1', 'Explain loop B1', 'What are the systems archetypes?']);
  }
  return null;
}

function roadmapMaths(d: BirdData, q: string, factText: (t: string) => string): AssistantReply | null {
  const m = d.math;
  if (/\b(?:economy|economic|grdp|gdp)\b/i.test(q) && /\bgrow(?:ing|th|n)?\b|\bgrew\b/i.test(q) && !/\b(?:must|need(?:ed|s)?|require[ds]?|should|target|reach|20[3]\d|550|why|driv\w*)\b/i.test(q) && !provincesIn(q).length) {
    return REPLY(`The regional economy grew by **${m.runRate.toFixed(1)}% in 2025**, to ₱${m.grdpBase}B.\n\nEarlier years: 6.6% in 2022, 4.3% in 2023 and 2.7% in 2024 as first published (about 3.4% when restated for the five provinces).\n\nTo reach ₱${m.grdpTarget}B by 2035 it needs about ${m.requiredCAGR.toFixed(1)}% a year. Source: PSA, in the [Report, Table 7-6](/report/Chapter7.html#ch7-r)`,
      ['How fast must the economy grow to reach ₱550B?', 'How much investment does BIRD need?', 'What are the five leverage points?']);
  }
  if (/\bhow fast\b.*\b(?:grow|economy)|\bgrowth (?:rate )?(?:is )?(?:needed|required|need)|\b(?:need|required?|must)\b.*\bgrow|\b550\b.*\b(?:reach|need|rate|possible|realistic)|\b(?:reach|hit|achieve)\b.*(?:550|grdp|target)|\bon track\b.*\b(?:grdp|economy|2035)/i.test(q)) {
    return REPLY(`The regional economy must grow by about **${m.requiredCAGR.toFixed(1)}% a year** to go from ₱${m.grdpBase}B in 2025 to ₱${m.grdpTarget}B in 2035.\n\nIt grew by ${m.runRate.toFixed(1)}% in 2025. If it stayed at that pace, it would reach about ₱${Math.round(m.trendLanding)}B by 2035, or ₱${Math.round(m.shortfallAtTrend)}B short. So growth has to speed up, and that is not guaranteed.\n\nThe figures use constant 2018 prices and cover the five provinces. Source: [Report, Table 7-6](/report/Chapter7.html#ch7-r)`,
      ['How much investment does BIRD need?', 'What are the five leverage points?', 'What happens in Phase 1?']);
  }
  if (/\bhow much (?:investment|capital|money|funding)\b|\btotal investment\b|\bneeded investment\b|\binvestment requirement\b|\bcost of (?:the )?(?:bird|roadmap|plan)\b|\bhow (?:will|is) (?:bird|the roadmap|it) (?:be )?(?:funded|financed)\b|\bwho (?:will )?(?:pay|fund)|\bfinancing mix\b|\btotal budget\b/i.test(q)) {
    return REPLY(`Reaching the 2035 goal needs about **₱0.99 to 1.13 trillion** of investment in total, over ten years. Most of it must come from private investors.\n\n${list([
      `Public money to start it off: **${d.envelope}**, a planning range and not an approved budget`,
      `How the total is worked out: ${m.reportICOR} pesos of investment for each extra peso of yearly output, times the ₱${m.deltaGRDP}B the economy must add`,
      `Suggested sources for the public part: ${factText('Illustrative financing mix')}`,
    ])}\n\nThese are planning estimates. Real needs depend on project quality, prices and delivery. Source: [Report, Table 7-6](/report/Chapter7.html#ch7-r)`,
    ['What happens in Phase 1?', 'How fast must the economy grow to reach ₱550B?', 'What are the main risks?']);
  }
  return null;
}

function provinceAnswer(corpus: Corpus, q: string): AssistantReply | null {
  const d = corpus.data;
  const hits = provincesIn(q);
  const all = /\b(?:all|each|every|by|across|which|what|between|compare|the)\b.*\bprovinces?\b|\bpoorest\b|\bprovincial\b/i.test(q);
  const pct = (n?: number) => (n === undefined ? 'no estimate' : `${n.toFixed(1)}%`);
  const table = (names: string[]) => `| Place | Economy (2023) | Families in poverty, 2023 | 2025 | Known for |\n|---|---|---|---|---|\n${
    names.map((n) => { const p = d.provinces[n]; return `| ${n} | ${p.gdp2023 ?? 'not reported'} | ${pct(p.poverty2023)} | ${pct(p.poverty2025)} | ${p.strengths ?? (n === 'Cotabato City' ? 'Seat of the regional government' : 'Farm land on the Mindanao trade route')} |`; }).join('\n')}`;
  const src = 'Source: [Report, Chapter 2](/report/Chapter2.html) and PSA poverty statistics';
  if (hits.length >= 2 || (!hits.length && all)) {
    if (hits.length >= 2 && !/\bcompar|\bvs\b|versus|difference|between|\band\b|better|poorer|richer|bigger|larger/i.test(q)) return null;
    if (!hits.length && !/\bpover|\bpoor|\brich|\bgdp\b|\beconom|\bcompar|\blarg|\bbig|\bsmall|\bhow many\b|\bwhat are the\b|\blist\b|\bwhich provinces\b/i.test(q)) return null;
    const names = hits.length ? hits.map(([, n]) => n) : Object.keys(d.provinces);
    const ranked = names.filter((n) => d.provinces[n].poverty2025 !== undefined).sort((a, b) => d.provinces[b].poverty2025! - d.provinces[a].poverty2025!);
    const say = /\bpover|\bpoor/i.test(q) && ranked.length > 1
      ? `${ranked[0]} had the highest share of families in poverty in 2025 (${pct(d.provinces[ranked[0]].poverty2025)}), and ${ranked[ranked.length - 1]} the lowest (${pct(d.provinces[ranked[ranked.length - 1]].poverty2025)}).`
      : hits.length ? 'Here they are side by side:' : 'BARMM has five provinces, plus the Special Geographic Area and Cotabato City:';
    return REPLY(`${say}\n\n${table(names)}\n\nThe Lanao del Sur estimate has a wide margin of error, so read it with care. ${src}`.replace(names.includes('Lanao del Sur') ? /$^/ : /The Lanao del Sur estimate[^.]*\. /, ''),
      [`What are the investment opportunities in ${names[0]}?`, `What are the investment opportunities in ${names[1]}?`, 'What are the main targets for 2035?']);
  }
  if (hits.length !== 1) return null;
  const [, name, href] = hits[0];
  const p = d.provinces[name];
  const rest = PROVINCES.reduce((s, [re]) => s.replace(re, ' '), q);
  if (/\bpover|\bpoor/i.test(rest) && !/\bwhy\b|\breduce|\bcause/i.test(rest)) {
    if (p.poverty2025 === undefined) return REPLY(`The PSA has not published a separate poverty estimate for the ${name}. For the whole region, 12.8% of families were poor in 2025.`, ['Which province has the highest poverty?', `What are the investment opportunities in the ${name}?`]);
    return REPLY(`In ${name}, **${pct(p.poverty2025)}** of families were poor in 2025, down from ${pct(p.poverty2023)} in 2023. For the whole region it was 12.8% in 2025.${name === 'Lanao del Sur' ? ' The Lanao del Sur estimate has a wide margin of error, so read it with care.' : ''}\n\nSource: PSA, 2025 full-year poverty statistics`,
      ['Which province has the highest poverty?', 'What is the poverty target for 2030?', `What are the investment opportunities in ${name}?`]);
  }
  if (/\bchalleng|\brisks?\b|\bproblems?\b|\bconstraint|\bbarrier|\bobstacle|\bthreats?\b|\bissues?\b/i.test(rest)) {
    const pages = corpus.passages.filter((x) => x.kind === 'page' && x.href.startsWith(href));
    const from = pages.findIndex((x) => /^priority investment corridors/i.test(x.title));
    const to = pages.findIndex((x, i) => i > from && /^strategic outlook/i.test(x.title));
    const items = new Map<string, string>();
    for (const x of from < 0 || to < 0 ? [] : pages.slice(from + 1, to)) {
      if (/^(?:priority investment|challenges, risks|how bird|what |reading)/i.test(x.title) || items.has(x.title)) continue;
      const line = x.text.split('\n').find((l) => l.length > 40 && !l.includes(' | '))?.replace(/^•\s*/, '');
      if (line) items.set(x.title, /^.*?[.!?](?=\s+[A-Z])/.exec(line)?.[0] ?? line);
    }
    if (items.size && name !== 'Cotabato City') {
      return REPLY(`The ${name} outlook points to these main challenges:\n\n${list([...items].slice(0, 7).map(([t, x]) => `**${t}:** ${x}`))}\n\nSource: [${name} outlook](${href})`,
        [`What are the investment opportunities in ${name}?`, 'What are the main risks?', 'Which province has the highest poverty?']);
    }
  }
  const extra = tokens(rest).filter((t) => !/^(?:invest\w*|opportunit\w*|project|site|location|place|outlook|profile|province|provincial|economy|economic|overview|summary|sector|key|main|priority|top|best|gdp|grdp|size|big|large|know|good|there|available|city|area|happen|plan|located|map|kpis?|develop\w*)$/.test(t));
  if (extra.length) return null;
  const corridors = corpus.passages.find((x) => x.href.startsWith(href) && /priority investment corridors/i.test(x.title));
  const chances = name === 'Cotabato City' ? [] : (corridors?.text.split('\n').filter((l) => l.startsWith('•')).map((l) => l.slice(1).split(':')[0].trim()) ?? []);
  const near = d.masterplan.filter((s) => s.place.includes(name));
  const working = near.filter((s) => /^(?:operating|completed|existing|launched|protected)/i.test(s.status));
  const planned = near.filter((s) => !working.includes(s));
  const intro = [p.gdp2023 && `an economy of ${p.gdp2023} in 2023 (${lower(p.mix ?? '').replace(/\baff\b/gi, 'farming, fishing and forestry')})`, p.population && `${p.population.replace(' (', ' people (')}`].filter(Boolean);
  const text = [
    `**${name}**${intro.length ? ` has ${joinAnd(intro as string[])}.` : name === 'Cotabato City' ? ' is the seat of the Bangsamoro Government.' : ' covers 63 barangays, now organised into eight municipalities.'}${p.strengths ? ` It is known for: ${lower(p.strengths)}.` : ''}`,
    chances.length ? `**Where the opportunities are**\n${list(chances)}` : '',
    working.length ? `**Already there**\n${list(working.slice(0, 5).map((s) => `${s.name} (${s.place.split(',')[0]})`))}` : '',
    planned.length ? `**Planned or proposed**\n${list(planned.slice(0, 5).map((s) => `${s.name}: ${lower(s.status)}`))}` : '',
    p.poverty2025 !== undefined ? `In 2025, ${pct(p.poverty2025)} of families were poor.` : '',
    `Planned sites still need feasibility studies and approvals. Source: [${name === 'Cotabato City' ? 'Maguindanao del Norte' : name} outlook](${href}) and the [territorial map](/bird-territorial-orchestration.html)`,
  ].filter(Boolean).join('\n\n');
  const other = PROVINCES[(PROVINCES.findIndex(([, n]) => n === name) + 1) % 5][1];
  return REPLY(text, [`What are the main challenges in ${name}?`, `Compare ${name} and ${other}`, 'Which province has the highest poverty?']);
}

function siteAnswer(d: BirdData, q: string): AssistantReply | null {
  const kinds: [RegExp, RegExp, string][] = [
    [/\becozones?\b|\beconomic zones?\b|\bfreeports?\b/i, /ecozone/i, 'economic zones'],
    [/\btouris[mt]\w*/i, /tourism/i, 'tourism sites'],
    [/\bports?\b|\bairports?\b|\bbridges?\b/i, /infrastructure/i, 'transport sites'],
    [/\b(?:solar|hydro\w*|power plants?|energy)\b/i, /energy/i, 'energy sites'],
    [/\bhalal\b/i, /halal/i, 'halal sites'],
    [/\bdigital\b/i, /digital/i, 'digital sites'],
  ];
  if (!/\b(?:sites?|locations?|where (?:is|are|will)|ecozones?|economic zones?|freeports?|mapped|which ports?|power plants?)\b/i.test(q)) return null;
  const named = d.masterplan.filter((s) => {
    const words = tokens(s.name).filter((w) => w.length > 3 && !/^(?:park|site|port|zone|economic|center|centre|halal|hub|area|plant|facility|tourism|bangsamoro)$/.test(w));
    const qt = new Set(tokens(q));
    return words.length > 0 && words.filter((w) => qt.has(w)).length >= Math.min(2, words.length);
  });
  if (/\bhalal park\b/i.test(q)) named.unshift(...d.masterplan.filter((s) => /halal park/i.test(s.name)));
  if (named.length && named.length <= 4) {
    return REPLY(list([...new Set(named)].map((s) => `**${s.name}:** ${s.place}. Status: ${lower(s.status)}`)) + '\n\nSource: [Territorial map](/bird-territorial-orchestration.html)',
      ['Which economic zones are planned?', 'What are the investment opportunities in Maguindanao del Norte?']);
  }
  const kind = kinds.find(([re]) => re.test(q));
  const place = provincesIn(q);
  const rows = d.masterplan.filter((s) => (!kind || kind[1].test(s.sector)) && (!place.length || place.some(([, n]) => s.place.includes(n))));
  if (kind && rows.length) {
    return REPLY(`BIRD maps these ${kind[2]}${place.length ? ` in ${place[0][1]}` : ''}:\n\n${list(rows.map((s) => `**${s.name}** (${s.place}): ${lower(s.status)}`))}\n\nPlanned sites still need feasibility studies and approvals. Source: [Territorial map](/bird-territorial-orchestration.html)`,
      ['What are the investment opportunities in Basilan?', 'Which tourism sites are planned?', 'Which economic zones are planned?'].filter((x) => !kind[0].test(x)));
  }
  if (!place.length && /\b(?:sites?|locations?|mapped)\b/i.test(q) && !kind) {
    return REPLY(`BIRD tracks its KPIs at ${d.sites.length} mapped sites:\n\n${list(Object.entries(d.sites.reduce<Record<string, string[]>>((m, s) => ({ ...m, [s.province]: [...(m[s.province] ?? []), s.name] }), {})).map(([p, s]) => `**${p}:** ${joinAnd(s)}`))}\n\nThese are planning locations, not approved projects. Source: [Territorial map](/bird-territorial-orchestration.html)`,
      ['Which economic zones are planned?', 'Which tourism sites are planned?', 'What are the investment opportunities in Tawi-Tawi?']);
  }
  return null;
}

/** "What does ZBIP mean?" from the report's own list of abbreviations. */
let abbreviations: Map<string, string> | null = null;
function abbreviation(corpus: Corpus, q: string): [string, string] | null {
  if (!abbreviations) {
    abbreviations = new Map();
    for (const p of corpus.passages) {
      if (!/abbreviations/i.test(p.title)) continue;
      for (const line of p.text.split('\n')) {
        const [short, full, ...more] = line.split(' | ');
        if (full && !more.length && short !== 'Abbreviation') for (const s of short.split(' / ')) abbreviations.set(s.toUpperCase(), full);
      }
    }
  }
  const m = /^(?:what (?:is|are|does|do)|define|meaning of|what's|explain)?\s*(?:the )?([A-Za-z][A-Za-z+-]{1,9})(?:\s+(?:mean|means|stand for|stands for|and why.*))?[?.! ]*$/i.exec(q);
  const full = m && abbreviations.get(m[1].toUpperCase());
  return full ? [m![1].toUpperCase(), full] : null;
}

/** Everyday meanings of terms the report uses but does not define. */
const CONCEPTS: [RegExp, string, string, string][] = [
  [/takaful/i, 'Takaful', 'Islamic insurance. Members pay into a shared fund and the fund helps whoever suffers a loss. It avoids interest and gambling, which Shariah does not allow.', 'What is the target for takaful products?'],
  [/waqf/i, 'Waqf', 'an Islamic endowment. Someone sets aside land, money or a building for good, and what it earns pays for a public benefit such as a school or clinic.', 'What is the target for waqf?'],
  [/sukuk/i, 'Sukuk', 'Islamic investment certificates. Holders own a share of a real asset or project and receive part of what it earns, instead of interest.', 'What is the target for Islamic banking?'],
  [/halal/i, 'Halal', 'an Arabic word for what is permitted in Islam. For food and other goods, a halal certificate shows that the ingredients, the process and the handling meet the rules.', 'What is the target for halal-certified MSMEs?'],
  [/islamic (?:finance|banking)/i, 'Islamic finance', 'banking, insurance and investment that follow Shariah. It does not charge interest. The bank and the customer trade, lease or share profit and risk instead.', 'What is the target for Islamic banking?'],
  [/shariah/i, 'Shariah', 'the moral and legal guidance of Islam. In finance, a Shariah-compliant product avoids interest, gambling and prohibited goods.', 'What is the target for Islamic banking?'],
  [/carbon credits?/i, 'A carbon credit', 'a certificate for one tonne of greenhouse gas kept out of, or removed from, the air. A community that protects its forest may sell verified credits.', 'What is the target for green revenue?'],
  [/(?:the )?zbip|zamboanga[- ]basilan interconnection(?: project)?/i, 'ZBIP', 'the Zamboanga–Basilan Interconnection Project, a ₱6.67B power link that will join Basilan to the Mindanao grid. It matters because steady, affordable power is what factories, cold storage and new businesses need first. It is part of leverage point LP2.', 'Tell me about action 5'],
];
/** Terms with a fuller answer of their own further down. */
const RICHER = /^(?:balanced scorecard|bangsamoro economic|causal loop|critical leverage|implementation phases|integrated ecosystem|systems archetype|tows|special geographic|investment roadmap)/i;

function definition(d: BirdData, q: string): AssistantReply | null {
  const m = /^(?:what(?:'s| is| are| does| do)|define|explain|meaning of)\s+(?:an? |the |by )?(.+?)(?:\s+(?:mean|means|in simple words|in plain words|and why .*|exactly))*[?.! ]*$/i.exec(q);
  if (!m) return null;
  const term = m[1].trim();
  const c = CONCEPTS.find(([re]) => new RegExp(`^(?:${re.source})$`, 'i').test(term));
  const link = c && d.kpis.find((k) => k.id === KPI_NAMES.find(([re]) => re.test(c[3]))?.[1] && k.targetText);
  if (c) return REPLY(`**${c[1]}** is ${c[2]}${link ? `\n\nBIRD follows this with the KPI “${lower(plainName(link))}”. The 2035 target is **${lower(link.targetText!)}**. Source: ${KPI_LINK}, ${link.id}` : c[1] === 'ZBIP' ? '\n\nSource: [Report, Chapter 7](/report/Chapter7.html)' : ''}`, [c[3], 'What are the five leverage points?', 'What is the Financiers cluster?']);
  const key = (x: string) => squash(x).replace(/s$/, '');
  const g = d.glossary.find((x) => {
    const [, name, short] = /^(.*?)(?:\s*\(([^)]+)\))?$/.exec(x.term)!;
    return !RICHER.test(x.term) && (key(name) === key(term) || short?.toLowerCase() === term.toLowerCase());
  });
  if (!g) return null;
  const extra = /ICOR/.test(g.term) ? d.kpis.find((k) => k.id === 'BIRD-048')?.plain : undefined;
  return REPLY(`**${g.term}:** ${g.text}${extra ? `\n\nIn plain words: ${lower(extra)}` : ''}\n\nSource: [Report, Glossary](/report/integrated-report.html#p0-glossary)`,
    /ICOR/.test(g.term) ? ['How much investment does BIRD need?', 'What is the latest ICOR figure?'] : relatedPrompts(g.term).filter((x) => x !== 'Tell me more'));
}

/** The report's own strengths, weaknesses, opportunities and threats. */
const SWOT_KINDS: [RegExp, keyof BirdData['swot'], string][] = [
  [/\bstrengths?\b/i, 'strength', 'strengths'], [/\bweakness(?:es)?\b/i, 'weakness', 'weaknesses'],
  [/\bthreats?\b/i, 'threat', 'threats'], [/\bopportunit(?:y|ies)\b/i, 'opportunity', 'opportunities'],
];
function regionSwot(d: BirdData, q: string): AssistantReply | null {
  if (provincesIn(q).length || /\bhow\b|\bcluster|\bscor/i.test(q)) return null;
  const kinds = SWOT_KINDS.filter(([re]) => re.test(q));
  const source = 'Source: [Strategy options, SWOT analysis](/options.html#swot-hdr)';
  if (kinds.length === 1 && /\b(?:what|which|list|main|biggest|top|key|show|tell|barmm|bangsamoro)\b/i.test(q)) {
    const [, key, name] = kinds[0];
    const others = SWOT_KINDS.filter((k) => k[1] !== key);
    return REPLY(`These are the main ${name} BIRD sees for BARMM:\n\n${list(d.swot[key].map((x) => `**${x.name}:** ${x.text}`))}\n\n${source}`,
      [`What are the main ${others[others.length - 1][2]} for BARMM?`, `What are the main ${others[0][2]} of BARMM?`, key === 'threat' ? 'What are the main risks?' : 'What do SO, WO, ST and WT mean?']);
  }
  if (/\bswot\b/i.test(q) && /\b(?:barmm|bangsamoro|bird|region|report|analysis|summary|main)\b/i.test(q)) {
    return REPLY(`Here is BIRD’s SWOT for BARMM in short:\n\n${SWOT_KINDS.map(([, k, n]) => `**${n[0].toUpperCase()}${n.slice(1)}:** ${joinAnd(d.swot[k].map((x) => phrase(x.name)))}`).join('\n\n')}\n\n${source}`,
      ['What are the biggest threats to investment in BARMM?', 'What are the main strengths of BARMM?', 'How are SWOT scores calculated?']);
  }
  return null;
}

/**
 * Everyday subjects. The lead sentence is plain language; the measures below it are
 * read from the KPI registry, so they change when the registry changes.
 */
interface Topic { re: RegExp; lead: string; kpis: string[]; source: string; prompts: string[] }
const TOPICS: Topic[] = [
  { re: /\bseaweed\b|\bfish(?:er|ing|eries|erfolk)?\w*\b|\baquaculture\b|\bcarrageenan\b/i, lead: 'Tawi-Tawi grows about 40% of the country’s seaweed, but most of it leaves as raw dried seaweed at prices set by traders. BIRD plans local processing (carrageenan), better farms, cold storage and stronger cooperatives, so more of the value stays with fishing and seaweed families. Earnings are not guaranteed: disease, weather and price swings are real risks.', kpis: ['BIRD-040', 'BIRD-003', 'BIRD-030'], source: '[Tawi-Tawi outlook](/tawi-tawi-outlook.html#foundations-title)', prompts: ['What are the investment opportunities in Tawi-Tawi?', 'What are the main challenges in Tawi-Tawi?', 'What is the Foundations cluster?'] },
  { re: /\bfarm(?:er|ing|s)?\w*\b|\bagricultur\w*|\bcrops?\b|\brubber\b|\bcoconut\b/i, lead: 'BIRD wants farmers to earn more by selling processed goods, not only raw crops. It plans cold storage and processing near the farms, stronger cooperatives, better farm-to-market roads and finance that follows Shariah.', kpis: ['BIRD-040', 'BIRD-042', 'BIRD-037'], source: '[Report, Chapter 2](/report/Chapter2.html) and [BEIE framework page](/ieb.html)', prompts: ['What is the Foundations cluster?', 'Tell me about action 8', 'What are the investment opportunities in Maguindanao del Sur?'] },
  { re: /\bwomen\b|\bgirls\b|\bgender\b/i, lead: 'BIRD aims for fair access for women to jobs, skills, finance and enterprise. It counts women’s share of jobs in registered firms, and widens small-business finance that many women entrepreneurs depend on.', kpis: ['BIRD-043', 'BIRD-009', 'BIRD-037'], source: '[Report, Chapter 4](/report/Chapter4.html#ch4-c-3)', prompts: ['What is the target for women in registered-firm employment?', 'Explain objective S6', 'Explain LP4'] },
  { re: /\byouth\b|\byoung people\b|\bstudents?\b|\bskills?\b|\btraining\b|\beducation\b|\bschools?\b/i, lead: 'BIRD links training to real jobs. Young people should gain stronger reading and number skills, and technical courses that match what halal, energy, digital and tourism firms need.', kpis: ['BIRD-018', 'BIRD-024', 'BIRD-007'], source: '[Report, Chapter 5](/report/Chapter5.html)', prompts: ['What is the target for functional literacy?', 'Explain objective L7', 'What is the Enablers cluster?'] },
  { re: /\bmsmes?\b|\bsmall (?:business(?:es)?|firms?|enterprises?)\b|\bentrepreneurs?\b|\bsari-?sari\b/i, lead: 'Small firms are at the centre of BIRD. The plan helps them get halal certification, Shariah-compliant finance, digital tools, advice from Negosyo Centers and a place in larger value chains.', kpis: ['BIRD-008', 'BIRD-037', 'BIRD-031', 'BIRD-028', 'BIRD-042'], source: '[Report, Chapter 5](/report/Chapter5.html)', prompts: ['What is the target for halal-certified MSMEs?', 'Explain LP4', 'How do I invest in BARMM?'] },
  { re: /\bsafe\b|\bsafety\b|\bpeace\b|\bsecurity\b|\bconflict\b|\brido\b|\bviolence\b/i, lead: 'Peace has improved. For example, Basilan was declared free of the Abu Sayyaf Group on 9 June 2025. Risks remain: localised armed incidents and clan disputes (rido) still happen in some towns, and conditions differ from place to place. Check the exact site with the local government and the investment team before you decide anything.', kpis: ['BIRD-044'], source: '[Report, Chapter 2](/report/Chapter2.html#ch2-2-3) and the province outlooks', prompts: ['What are the main risks?', 'Explain loop B2', 'What are the main challenges in Basilan?'] },
  { re: /\bclimate\b|\bflood\w*|\bdrought\b|\bel ni[ñn]o\b|\benvironment\w*|\bforests?\b/i, lead: 'BARMM faces drought, floods and rising seas. BIRD plans to check major projects for climate risk, protect forests and watersheds, and earn income from carbon credits and payments for ecosystem services.', kpis: ['BIRD-014', 'BIRD-005', 'BIRD-023', 'BIRD-041'], source: '[Report, Chapter 2](/report/Chapter2.html#ch2-os-4)', prompts: ['Explain LP5', 'Which 2026 actions support the green economy?', 'Explain Tragedy of the Commons in simple words'] },
  { re: /\broads?\b|\bports?\b|\bairports?\b|\bbridges?\b|\binfrastructure\b|\btransport\w*/i, lead: 'Good roads, ports and power decide where business can grow, so BIRD puts them early.', kpis: ['BIRD-026', 'BIRD-025', 'BIRD-033'], source: '[Territorial map](/bird-territorial-orchestration.html)', prompts: ['Explain LP2', 'Which economic zones are planned?', 'What is ZBIP and why does it matter?'] },
  { re: /\bdigital\b|\binternet\b|\btechnology\b|\bonline services\b/i, lead: 'BIRD wants faster internet and government services that people can use online, so that opening and running a business takes less time.', kpis: ['BIRD-025', 'BIRD-022', 'BIRD-016', 'BIRD-031'], source: '[Report, Chapter 5](/report/Chapter5.html)', prompts: ['What is the broadband target?', 'Explain objective L4', 'Explain LP2'] },
  { re: /\btouris\w*|\bvisitors?\b|\bhotels?\b/i, lead: 'BIRD sees halal and nature tourism as a way to bring visitors and jobs, led by places such as Lake Lanao, Bongao and the Ligawasan Marsh.', kpis: ['BIRD-029', 'BIRD-035'], source: '[Territorial map](/bird-territorial-orchestration.html)', prompts: ['Which tourism sites are planned?', 'What is the Connectors cluster?', 'What are the investment opportunities in Lanao del Sur?'] },
  { re: /\bhalal\b/i, lead: 'Halal is BIRD’s main strength. The plan is to get Bangsamoro halal certification trusted abroad, certify more local firms faster, and grow halal exports, food, goods and hospitality.', kpis: ['BIRD-008', 'BIRD-030', 'BIRD-015', 'BIRD-019'], source: '[Report, Chapter 2](/report/Chapter2.html)', prompts: ['Explain LP1', 'What is the target for halal-certified MSMEs?', 'Where is the Halal Park?'] },
  { re: /\b(?:renewable |solar )?energy\b|\bsolar\b|\bpower\b|\belectricity\b/i, lead: 'Power is one of BARMM’s tightest limits. BIRD plans to link Basilan to the Mindanao grid (ZBIP) and to build solar mini-grids for remote islands.', kpis: ['BIRD-026'], source: '[Report, Chapter 7](/report/Chapter7.html)', prompts: ['What is ZBIP and why does it matter?', 'Tell me about action 5', 'Explain LP2'] },
];
function topicAnswer(d: BirdData, q: string): AssistantReply | null {
  if (/\bpovert|\bpoor\b/i.test(q) && /\bwhy\b|\bcauses?\b|\breduc\w*|\bhow (?:will|does|can|do)\b|\bfight|\bend\b/i.test(q)) {
    const k = d.kpis.find((x) => x.id === 'BIRD-006')!;
    return REPLY(`The report links poverty in BARMM to a few things that feed each other: farm and fish products sold raw at low prices, weak power and roads, low literacy, few formal jobs, little access to Shariah-compliant finance, and the effects of past conflict.\n\nBIRD works on them together: local processing, power and roads, skills training, finance for small firms, and good governance. The target is to bring family poverty from ${k.baselineText} to ${lower(k.targetText!)} by 2035.\n\nThe official figures show how much poverty changed, but they do not prove which programme caused it. Source: [Report, Chapter 2](/report/Chapter2.html) and ${KPI_LINK}, ${k.id}`,
      ['Which province has the highest poverty?', 'What is the poverty target for 2030?', 'Explain LP4']);
  }
  if (provincesIn(q).length && !/\bseaweed\b/i.test(q)) return null;
  // Broad questions only. Anything with its own specific subject goes to search.
  const t = TOPICS.find((x) => x.re.test(q));
  if (!t) return null;
  const extra = tokens(TOPICS.reduce((x, y) => x.replace(new RegExp(y.re.source, 'gi'), ' '), q)).filter((w) => !NO_SUBJECT.test(w) && !/^(?:barmm|bangsamoro|region|bird|sector|industry|role|plan|project|built|build|being|have|do|become|get|invest|investment|investor|business|people|issue|situation|status|economy|compliant|profitable|important|tawi|there|new|local|opportunity|programme|program|policy|say|think|address|deal|handle|promote|grow|develop|development|change)$/.test(w));
  if (extra.length) return null;
  const rows = t.kpis.map((id) => d.kpis.find((k) => k.id === id)!).filter((k) => k?.targetText)
    .map((k) => `**${plainName(k)}:** ${lower(k.baselineText ?? 'not measured yet')}, to ${lower(k.targetText!.replace(/^≤\s*/, 'no more than '))} by 2035`);
  const sites = /road/.test(t.re.source)
    ? `\n\n**On the map:** ${joinAnd(d.masterplan.filter((x) => x.sector === 'Infrastructure').map((x) => `${x.name} (${lower(x.status)})`))}.` : '';
  return REPLY(`${t.lead}${sites}${rows.length ? `\n\n**What BIRD measures**\n${list(rows)}` : ''}\n\nTargets are planning values. Source: ${t.source} and ${KPI_LINK}`, t.prompts);
}

/** Subjects the assistant should never try to match against the report. */
const OFF_TOPIC = /\bweather (?:in|today|tomorrow|now|like)|\bworld cup\b|\bjokes?\b|\bpoem\b|\bsongs?\b|\brecipes?\b|\bmovies?\b|\bbasketball\b|\bfootball\b|\bbitcoin\b|\bcrypto\w*|\bprice of (?:gold|oil|bitcoin)|\blottery\b|\bhoroscope\b|\bcapital of (?!barmm)/i;

const ABOUT = /\bwhat(?:'s| is)(?: the)? (?:bird|bangsamoro investment roadmap)\b(?! (?:target|survey|say))|\babout bird\b|\bbird (?:2026|in simple)|\bvision\b|\bpurpose of (?:bird|the roadmap)\b/i;
const MONEY_ADVICE = /\bshould i (?:invest|buy|put|sell)\b|\bguarantee|\b(?:best|safest) (?:stock|investment for me)|\bhow much (?:will|can|would) i (?:earn|make|profit)|\bget rich\b|\breturns? (?:on my|will i)/i;
const HOW_INVEST = /\bhow (?:do|can|to|could) (?:i |we |you |investors? )?(?:start )?(?:invest|put money)|\b(?:i|we) (?:want|would like|plan|am interested|are interested) (?:to|in) invest|\bstart (?:a|my) business\b|\bincentives?\b.*\binvestors?\b|\bwho (?:do|can|should) i (?:contact|talk|speak)|\bcontact (?:details|person|office|information)\b|\bcontact (?:mtit|boi|you)\b/i;

function lookUp(corpus: Corpus, q: string): AssistantReply | null {
  const d = corpus.data;
  const factText = (title: string) => corpus.facts.find((f) => f.title === title)?.text ?? '';
  const has = (re: RegExp) => re.test(q);

  if (has(MONEY_ADVICE)) {
    return REPLY('I cannot advise you on where to put your own money, and no return is guaranteed. I can show you what BIRD says about sectors, sites and risks, so you can discuss them with a licensed adviser.\n\nFor investment facilitation, the team at the [contact page](/contact.html) can help.',
      ['What are the main risks?', 'What are the investment opportunities in Tawi-Tawi?', 'How do I invest in BARMM?']);
  }
  if (has(HOW_INVEST)) {
    return REPLY('Here is a simple way to begin:\n\n1. **Choose a sector.** BIRD’s priorities include halal food and goods, seaweed and fisheries, farm processing, renewable energy, tourism, digital services and Islamic finance.\n2. **Look at the place.** Each province has its own outlook with priority sites and constraints.\n3. **Talk to the investment team.** Send an inquiry on the [contact page](/contact.html) or email invest@mtit.bangsamoro.gov.ph. They can guide you on incentives, permits and partners.\n4. **Check before you commit.** Power supply, land title, peace and order, and feasibility differ from site to site.\n\nThis is general information, not financial advice.',
      ['What are the investment opportunities in Tawi-Tawi?', 'Which economic zones are planned?', 'What are the main risks?']);
  }
  if (has(/\bsulu\b/i)) {
    return REPLY(`Sulu is not part of BARMM. The Supreme Court decision of 9 September 2024 placed it outside the region, so BIRD’s figures cover five provinces: Basilan, Lanao del Sur, Maguindanao del Norte, Maguindanao del Sur and Tawi-Tawi, plus the Special Geographic Area and Cotabato City.\n\nSource: [Report, Table 7-6](/report/Chapter7.html#ch7-r)`, ['Compare the provinces of BARMM', 'What is BIRD 2026–2035 in simple words?']);
  }
  if (has(/\bisabela\b/i)) {
    return REPLY('Isabela City is outside BARMM, so BIRD’s figures for Basilan do not include it. Within Basilan, the main BARMM city is Lamitan.', ['What are the investment opportunities in Basilan?', 'Compare the provinces of BARMM']);
  }
  if (has(/\bformulas?\b|\bhow\b.*\bscor(?:e|es|ed|ing)\b.*|\brelevance index\b|\bresilience index\b|\brisk index\b|\bvulnerability index\b|\bswot scor/i) && has(/\bswot\b|\bindex\b|\bfactors?\b|\bformulas?\b/i) && !has(/\bicor\b|\bkpi\b/i)) return formulas();
  if (has(/\b(?:so|wo|st|wt)\b[, /]+(?:and )?\b(?:so|wo|st|wt)\b/i) || has(/\btows\b/i)) {
    return REPLY(`These are the four kinds of strategy you get when you combine your SWOT factors:\n\n${list([
      '**SO:** use a strength to take an opportunity', '**WO:** fix a weakness so you can take an opportunity',
      '**ST:** use a strength to reduce a threat', '**WT:** reduce a weakness and avoid a threat',
    ])}\n\nThe set is called the TOWS matrix. Source: [Report, Chapter 3](/report/Chapter3.html)`,
    ['Which strategy does BIRD recommend, and why?', 'How are SWOT scores calculated?']);
  }
  if (has(/\b(?:ieds|heds|ifes|gems)\b|\bstrategy options?\b|\bstrategic options\b|\bfour (?:strategy |strategic )?options\b|\b(?:which|what|recommended|chosen|selected|best)\b.*\bstrategy\b.*/i) && !has(/\bhow (?:do|can|to) (?:i|we|you)\b|\bhow to\b/i)) {
    const scores = factText('Option composite scores (canonical weights, Table 3-8)').split(' · ');
    const names: Record<string, string> = { IEDS: 'Integrated Ecosystem Development Strategy', HEDS: 'Halal Economy Dominance Strategy', IFES: 'Infrastructure-First Enabling Strategy', GEMS: 'Green Economy Monetisation Strategy' };
    return REPLY(`BIRD recommends the **Integrated Ecosystem Development Strategy (IEDS)**. It works on production, infrastructure, finance, markets and governance together, because one weak link holds back the rest.\n\nThe report scored four options on seven criteria, out of 10:\n\n| Option | Score |\n|---|---|\n${
      scores.map((s) => { const [c, v] = s.trim().split(' '); return `| ${names[c] ?? c} (${c}) | ${v} |`; }).join('\n')}\n\nSurvey respondents also rated IEDS highest. Source: [Report, Chapter 3](/report/Chapter3.html)`,
    ['What are the five leverage points?', 'What happens in Phase 1?', 'What do SO, WO, ST and WT mean?']);
  }

  if (has(/\bpopulation\b|\bhow many people\b|\bhow many (?:residents|inhabitants)\b/i) && !has(/\bpover|\bpoor|\bjobs?\b|\bemploy|\bsurvey/i)) {
    const at = provincesIn(q);
    const known = at.filter(([, n]) => d.provinces[n].population);
    if (known.length) {
      return REPLY(`${known.map(([, n]) => `**${n}** has ${d.provinces[n].population!.replace(' (', ' people (')}.`).join(' ')}${known.length < at.length ? ' I have no separate count for the other place.' : ''}\n\nFor the whole region it is ${lower(factText('Population')).replace(/;.*/, '')}. Source: [${known[0][1]} outlook](${known[0][2]})`,
        [`What are the investment opportunities in ${known[0][1]}?`, 'Compare the provinces of BARMM']);
    }
    if (!at.length) return REPLY(`BARMM has ${lower(factText('Population')).replace(' (2024, excluding Sulu); ', ' people (2024, without Sulu). It grew by ').replace(' growth (2020–2024)', ' between 2020 and 2024')}.\n\nSource: [Report, Table 7-6](/report/Chapter7.html#ch7-r)`, ['Compare the provinces of BARMM', 'What are the main targets for 2035?']);
  }
  if (has(/\bislamic (?:banks?|branch)\b/i) && has(/\b(?:is there|are there|where|which|any|existing|branch)\b/i) && !has(/\btarget/i)) {
    const banks = d.masterplan.filter((x) => /islamic finance/i.test(x.sector));
    return REPLY(`Yes. BIRD’s site list includes:\n\n${list(banks.map((b) => `**${b.name}**, ${b.place}: ${lower(b.status)}`))}\n\nAl-Amanah Islamic Bank also serves the region and is central to BIRD’s Islamic finance plan. Source: [Territorial map](/bird-territorial-orchestration.html)`,
      ['What is the target for Islamic banking?', 'Explain LP4', 'What is Islamic finance?']);
  }
  if (has(/\bzbip\b|\binterconnection\b/i) && has(/\bcost|\bhow much\b|\bbudget\b|\bwhen\b|\bfinish|\bstatus\b|\bwho\b|\bdone\b|\bready\b/i)) {
    const z = d.actions.find((a) => /ZBIP/.test(a.action))!;
    return REPLY(`ZBIP is planned at **₱6.67B** and is led by ${z.lead}. The 2026 plan sets the start of construction for ${z.due.replace(/ \(commence\)/, '')}. The report’s milestones are 80% complete by 2028, operating by 2030 and fully integrated with the Mindanao grid by 2035.\n\nThese are plans, and dates can move with funding and permits. Source: [Report, Chapter 4](/report/Chapter4.html#p5-c1) and [Chapter 7](/report/Chapter7.html)`,
      ['Tell me about action 5', 'What is the electrification target?', 'What are the investment opportunities in Basilan?']);
  }
  if (has(/\bwho\b.*\b(?:prepared|made|wrote|created|built|owns?|developed|behind)\b.*\b(?:bird|report|roadmap|platform|plan|app|website)\b/i)) {
    return REPLY('BIRD is prepared for the Bureau of Investments of the Ministry of Trade, Investments and Tourism (MTIT), Bangsamoro Government. The platform was developed by ASilva Innovations.', ['What is BIRD 2026–2035 in simple words?', 'Who are the main actors in the BIRD ecosystem?', 'How do I invest in BARMM?']);
  }
  if (has(/\bgrdp\b/i) && has(/\bdifference\b|\bmean|^what (?:is|does) (?:the )?grdp\W*$|\bstand/i)) {
    return REPLY('**GDP** is the value of everything a whole country produces in a year. **GRDP** (gross regional domestic product) is the same measure for one region. BARMM’s GRDP was ₱266.59B in 2025, at constant 2018 prices.\n\nSource: [Report, Table 7-6](/report/Chapter7.html#ch7-r)', ['What is the target for the regional economy?', 'How fast is the economy growing?', 'Compare the provinces of BARMM']);
  }
  const meaning = definition(d, q) ?? regionSwot(d, q);
  if (meaning) return meaning;

  if (has(/\b(?:main|key|biggest|top|major|what|investment|principal)\b.*\brisks?\b/i) && !has(/\bindex\b|\bscor|\bclimate|\bcyber|\bmy\b/i) && !provincesIn(q).length) {
    return REPLY(`BIRD names five main risks to the plan, and a safeguard for each:\n\n${list([
      '**Too much to coordinate:** projects wait while many offices decide. The answer is one investment-facilitation network (BIF-Net) and a council for each cluster.',
      '**Money spread too thin:** many small budgets, few finished projects. The answer is a ranked list of projects that must be ready before they are funded.',
      '**Targets quietly lowered:** the answer is a scorecard review every quarter and a written plan when results fall behind.',
      '**Change of leadership:** priorities may shift. The answer is to put the roadmap into law and budget rules.',
      '**Growth only on the mainland:** islands may be left out. The answer is a proposed minimum share for lagging and island areas.',
    ])}\n\nInvestors also face power supply, land title, peace and climate risks that differ by site. Source: [Report, Chapter 3](/report/Chapter3.html#ch3-a-7-risks)`,
    ['What are the biggest threats to investment in BARMM?', 'What are the main challenges in Basilan?', 'Explain Limits to Growth in simple words']);
  }
  if (has(/\brespondents?\b|\b(?:validation )?survey (?:results?|say|says|said|shows?|showed|finds?|found|findings?)\b|\bresults? of the (?:validation )?survey\b/i)) {
    const rated = factText('Survey option ratings (n = 75 valid)').split(' · ').slice(0, 2).join(' and ');
    return REPLY(`The BIRD Validation Survey drew **76 responses** between 3 and 20 August 2026. In short, respondents said:\n\n${list([
      `They rated the integrated strategy highest of the four options (${rated}).`,
      'Between 95% and 99% agreed with the main problem pattern the report gives for each cluster.',
      'Need is ahead of readiness everywhere. The gap is widest in Enablers: infrastructure, health and skills.',
      '44 of 72 people (61.1%) named Tawi-Tawi as the province with the most untapped value, although no one from Tawi-Tawi answered. A separate workshop in Bongao on 28 October 2026 filled that gap.',
    ])}\n\nThese are opinions of the people who answered, not official statistics. Source: [Report, Chapter 2](/report/Chapter2.html#p7-dashboard) and the [survey results page](/survey-dashboard.html)`,
    ['Which strategy does BIRD recommend, and why?', 'What is the Enablers cluster?', 'What are the investment opportunities in Tawi-Tawi?']);
  }
  if (has(/\b(?:actors?|stakeholders|key players|who is involved|partners)\b/i) && !has(/\bperspective|\bobjectives?\b|\binvite|\bkpis?\b/i) && !provincesIn(q).length) {
    return REPLY(`BIRD maps 34 actors. The main ones in each part of the economy are:\n\n${list([
      '**Leading the roadmap:** MTIT and its Bureau of Investments, with the Bangsamoro Government and Parliament',
      '**Foundations** (farming, fishing, forests, energy): MAFAR, MENRE, SPDA, local governments, cooperatives and fisherfolk groups',
      '**Transformers** (industry and halal processing): the Bangsamoro Halal Board (BHB), the Bangsamoro Economic Zone Authority (BEZA) and manufacturers',
      '**Enablers** (infrastructure, health, education): MPW, MBHTE, MOH, MSSD, MICT and training institutions',
      '**Connectors** (trade, tourism, digital): tour operators, exporters, logistics firms and BIMP-EAGA bodies',
      '**Financiers:** Al-Amanah Islamic Bank, CARD, takaful operators, MFBM and Bangko Sentral ng Pilipinas',
    ])}\n\nSource: [Actors and value network](/actors-value-network.html) and [BEIE framework page](/ieb.html)`,
    ['What are the five investment clusters?', 'Explain LP3', 'How do I invest in BARMM?']);
  }

  const bird = /\bbird[- ]?0?(\d{2,3})\b/i.exec(q)?.[1];
  const byId = bird && !/^20/.test(bird) ? d.kpis.find((k) => k.id === `BIRD-${bird.padStart(3, '0')}`) : undefined;
  if (byId) return kpiAnswer(byId, d, q);
  const code = /\b(?:([FSPL][1-7])|(?:IP|LG)([1-7]))\b/.exec(q) ?? /\bobjective ([fspl][1-7])\b/i.exec(q);
  if (code) {
    const c = (code[1] ?? (/LG/.test(q) ? `L${code[2]}` : `P${code[2]}`)).toUpperCase();
    const o = objectiveAnswer(d, c);
    if (o) return o;
  }
  if (has(ABOUT)) {
    return REPLY(`**BIRD** is the Bangsamoro Investment Roadmap Development, a ten-year plan (2026 to 2035) to bring good investment to BARMM. It is prepared for the Bureau of Investments of MTIT.\n\nIts vision: by 2035, BARMM is known as Southeast Asia’s leading hub for resilient, ethical, inclusive and sustainable investment.\n\nIn short, it aims to:\n\n${list([
      'double the regional economy, from ₱266.59B (2025) to ₱550B',
      'bring family poverty below 8%, from 12.8% (2025)',
      'raise yearly investment approvals to ₱15B',
      'do this in three phases, guided by moral governance',
    ])}\n\nThese are targets, not promises. Source: [Executive Summary](/report/executive-summary.html)`,
    ['What are the five investment clusters?', 'What are the main targets for 2035?', 'What are the three phases?']);
  }
  const why = has(/\bwhy\b|\bhow (?:does|do|can|will|could)\b|\brisks?\b|\bchallenges?\b|\bsurvey|\brespondents?\b/i);
  const early = leveragePoint(d, q) ?? systemsAnswer(d, q) ?? phaseAnswer(d, q) ?? actionAnswer(d, q);
  if (early) return early;
  if (has(/\b(?:balanced )?scorecard\b|\bperspectives?\b|\bbsc\b/i) || (has(/\bobjectives?\b/i) && PERSPECTIVES.some(([re]) => re.test(q)))) return scorecard(d, q, factText);
  const maths = roadmapMaths(d, q, factText);
  if (maths) return maths;
  if (has(/\b(?:main|key|headline|top|all|pareto|bird(?:'s)?|roadmap) (?:\w+ )?(?:targets?|goals?|kpis?|indicators?)\b|\b(?:targets|goals) (?:for|by) 20\d\d\b/i) && !KPI_NAMES.some(([re]) => re.test(q))) return headlineTargets(d, yearsIn(q));
  const place = provinceAnswer(corpus, q) ?? (why ? null : siteAnswer(d, q));
  if (place) return place;
  if (!why && !provincesIn(q).length) {
    const cluster = clusterAnswer(d, q);
    if (cluster) return cluster;
    const kpi = KPI_NAMES.find(([re]) => re.test(q));
    // Growth of the economy, population and literacy detail live in the data register.
    const registerBetter = has(/\bgrowth\b|\bgrew\b|\bbasic literacy\b|\bpopulation\b|\bsubsistence\b|\bso far\b|\byear to date\b/i);
    if (kpi && !registerBetter && (has(MEASURE) || tokens(q).length <= 3)) return kpiAnswer(d.kpis.find((k) => k.id === kpi[1])!, d, q);
  }
  return topicAnswer(d, q) ?? (why ? null : clusterAnswer(d, q));
}

// ─── 6 and 7. Search, then an honest answer ──────────────────────────────────
function relatedPrompts(q: string): string[] {
  const p = provincesIn(q)[0];
  const picks: [RegExp, string][] = [
    [/halal/i, 'What is the target for halal-certified MSMEs?'],
    [/islamic|shariah|takaful|waqf|sukuk/i, 'What is the target for Islamic banking?'],
    [/energy|power|electric|solar/i, 'What is the electrification target?'],
    [/green|carbon|forest|climate/i, 'Which 2026 actions support the green economy?'],
    [/risk|threat|security|peace|conflict/i, 'Explain Shifting the Burden in simple words'],
    [/survey|respondent|validat/i, 'Which strategy does BIRD recommend, and why?'],
    [/govern/i, 'Explain LP3'],
    [/touris/i, 'Which tourism sites are planned?'],
    [/seaweed|fish|marine/i, 'What are the investment opportunities in Tawi-Tawi?'],
    [/job|skill|train|literacy|education/i, 'What is the target for functional literacy?'],
  ];
  const out = ['Tell me more', ...(p ? [`What are the investment opportunities in ${p[1].startsWith('Special') ? 'the ' : ''}${p[1]}?`] : []), ...picks.filter(([re]) => re.test(q)).map(([, t]) => t), 'What are the main targets for 2035?', 'What are the five investment clusters?'];
  return [...new Set(out)].filter((x) => x.toLowerCase() !== q.toLowerCase()).slice(0, 3);
}

const NOT_FOUND = 'I could not find that in the BIRD 2026–2035 report or its data, so I would rather not guess.\n\nYou can ask it another way, or send your question to the investment team on the [contact page](/contact.html). These are things I can answer:';

async function answer(ctx: AssistantContext): Promise<AssistantReply> {
  const app = ctx.app ?? 'platform';
  const raw = ctx.query.trim();
  const talk = smallTalk(raw, ctx);
  if (talk) return talk;

  const { corpus, passIdx } = await loadCorpus();
  const known = (w: string) => { const t = tokens(w)[0]; return !t || (passIdx.df.get(t) ?? 0) > 0; };
  const { query: q, more } = resolveConversation(ctx, (s) => tidyQuestion(s, known));

  if (more) {
    const said = (ctx.history ?? []).filter((h) => h.role === 'assistant').map((h) => h.content).join('\n');
    const skip = new Set([...said.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1].replace(PLATFORM_URL, '')));
    const deep = await answerFromCorpus(q, { skip, passagesOnly: true });
    return deep ? REPLY(deep.text, relatedPrompts(q))
      : { text: 'That is all the BIRD sources say about it. Would you like to look at something else?', prompts: starterPrompts(ctx.activeView, app).slice(0, 3), found: true };
  }

  if (OFF_TOPIC.test(q)) return { text: NOT_FOUND, prompts: starterPrompts(ctx.activeView, app).slice(0, 3), found: false };
  const direct = calculation(q) ?? guide(q, app) ?? (app === 'platform' ? planAnswer(q, ctx.plan) : null) ?? lookUp(corpus, q);
  if (direct) return direct;

  const abbr = abbreviation(corpus, q);
  const found = await answerFromCorpus(abbr ? `${abbr[0]} ${abbr[1]}` : q, { passagesOnly: !!abbr || /^why\b/i.test(q) });
  // Offer "Tell me more" only when there is more to tell.
  const shown = new Set([...(found?.text ?? '').matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]));
  const deeper = found && await answerFromCorpus(q, { skip: shown, passagesOnly: true });
  const next = (about: string) => relatedPrompts(about).filter((x) => deeper || x !== 'Tell me more');
  if (abbr) {
    return REPLY(`**${abbr[0]}** stands for ${abbr[1]}.${found ? `\n\n${found.text}` : ''}`, next(`${q} ${abbr[1]}`));
  }
  if (found) return REPLY(found.text, next(q));
  return { text: NOT_FOUND, prompts: starterPrompts(ctx.activeView, app).slice(0, 3), found: false };
}

/** Answer one question. Never throws: a failed download becomes a plain message. */
export async function askAssistant(ctx: AssistantContext): Promise<AssistantReply> {
  let reply: AssistantReply;
  try {
    reply = await answer(ctx);
  } catch (err) {
    console.error('BIRD Assistant:', err);
    return { text: 'I could not load the BIRD data just now. Please check your connection and ask again.', prompts: [ctx.query], found: true };
  }
  // Links are written for the platform; other sites need its full address.
  return ctx.app === 'survey' ? { ...reply, text: reply.text.replace(/\]\(\//g, `](${PLATFORM_URL}/`) } : reply;
}
