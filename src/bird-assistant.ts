/**
 * The BIRD Assistant for static pages, built to /bird-assistant.js.
 * Pages load it with `import('/bird-assistant.js')`, so they give the same
 * answers as the app, from the same local data. Nothing is sent anywhere.
 */
export { askAssistant, greetingMessage, starterPrompts } from './lib/localKnowledgeEngine';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Links, bold and italics inside one line. The text is escaped first. */
const inline = (s: string) =>
  escapeHtml(s)
    .replace(/\[([^\]]+)\]\(((?:\/|https:\/\/)[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\s][^*]*)\*/g, '<em>$1</em>');

const KINDS: [RegExp, string][] = [
  [/^\s*[•–-]\s+/, 'ul'],
  [/^\s*\d+[.)]\s+/, 'ol'],
  [/^\s*\|.*\|\s*$/, 'table'],
];
const kindOf = (line: string) => KINDS.find(([re]) => re.test(line))?.[1] ?? 'p';

/** Turn an answer into HTML, with the same marks ChatText.tsx understands. */
export function answerToHtml(text: string): string {
  const out: string[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; ) {
    if (!lines[i].trim()) { i++; continue; }
    const kind = kindOf(lines[i]);
    const block: string[] = [];
    while (i < lines.length && lines[i].trim() && kindOf(lines[i]) === kind) block.push(lines[i++]);
    if (kind === 'ul' || kind === 'ol') {
      const items = block.map((l) => `<li>${inline(l.replace(/^\s*(?:[•–-]|\d+[.)])\s+/, ''))}</li>`);
      out.push(`<${kind}>${items.join('')}</${kind}>`);
    } else if (kind === 'table') {
      const rows = block
        .map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
        .filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c)));
      const row = (cells: string[], tag: string) => `<tr>${cells.map((c) => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
      out.push(`<table>${rows.map((r, n) => row(r, n ? 'td' : 'th')).join('')}</table>`);
    } else {
      out.push(`<p>${block.map(inline).join('<br>')}</p>`);
    }
  }
  return out.join('');
}
