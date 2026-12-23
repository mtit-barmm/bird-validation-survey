/**
 * BIRD Assistant — the one chat window used everywhere in both apps.
 *
 *   <AssistantPanel>        the chat itself, for a side panel or a dialog
 *   <FloatingAIAssistant>   the round button that opens the panel (default export)
 *
 * Answers come from src/lib/localKnowledgeEngine.ts, inside the browser. The platform
 * uses nothing else. The validation survey also passes `askOnline` (the
 * ai-strategy-assistant Edge Function) for questions the BIRD sources cannot answer;
 * such a reply says so, and the local reply is shown if the service is away.
 *
 * CLP: LP1–LP5 (answers carry the leverage points recorded in the data).
 * This file is identical in bird-2035 and bird-validation-survey.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, MessageCircle, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  ASSISTANT_NAME, askAssistant, greetingMessage, starterPrompts,
  type AssistantApp, type ChatTurn,
} from '@/lib/localKnowledgeEngine';
import { loadCorpus } from '@/lib/birdCorpus';
import { ChatText } from './ChatText';

export interface AssistantProps {
  /** The open plan. Read in the browser only; it is never sent anywhere. */
  plan?: unknown;
  activeView?: string;
  app?: AssistantApp;
  /** Asks the online service. Resolves to null when it cannot answer. */
  askOnline?: (question: string, history: ChatTurn[]) => Promise<string | null>;
}

interface Message { role: 'user' | 'assistant'; content: string; prompts?: string[]; online?: boolean }

const AVATAR_URL = 'https://appimize.app/assets/apps/user_1097/images/2c7d825bf937_232_1097.png';

const Avatar: React.FC<{ className?: string }> = ({ className }) => {
  const [failed, setFailed] = useState(false);
  return (
    <span className={cn('flex flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#022c22] text-[#E8C560]', className)} aria-hidden="true">
      {failed
        ? <Sparkles className="h-1/2 w-1/2" />
        : <img src={AVATAR_URL} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />}
    </span>
  );
};

const iconButton = 'rounded-md p-1.5 transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';

interface PanelProps extends AssistantProps {
  className?: string;
  onClose?: () => void;
  minimized?: boolean;
  onToggleMinimized?: () => void;
}

export const AssistantPanel: React.FC<PanelProps> = ({
  plan, activeView = 'default', app = 'platform', askOnline, className, onClose, minimized = false, onToggleMinimized,
}) => {
  const [messages, setMessages] = useState<Message[]>([{ role: 'assistant', content: greetingMessage(app) }]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const lastRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const chat = useRef(0); // rises with "start again", so a late answer is dropped

  useEffect(() => { void loadCorpus().catch(() => undefined); }, []); // ready before the first question
  useEffect(() => { if (!minimized) inputRef.current?.focus({ preventScroll: true }); }, [minimized]);

  // Show the start of a new answer, not its end, so long answers read from the top.
  useEffect(() => {
    const log = logRef.current, last = lastRef.current;
    if (!log || messages.length < 2) return;
    const top = !loading && last ? last.offsetTop - 12 : log.scrollHeight;
    log.scrollTo({ top, behavior: 'smooth' });
  }, [messages, loading]);

  const send = useCallback(async (text: string) => {
    const query = text.trim();
    if (!query || busy.current) return;
    busy.current = true;
    const id = chat.current;
    const history: ChatTurn[] = messages.slice(1).slice(-12).map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, { role: 'user', content: query }]);
    setInput('');
    setLoading(true);

    const local = await askAssistant({ query, activeView, plan, history, app });
    let answer: Message = { role: 'assistant', content: local.text, prompts: local.prompts };
    if (!local.found && askOnline) {
      const online = await askOnline(query, history).catch(() => null);
      if (online) answer = { role: 'assistant', content: online, prompts: local.prompts, online: true };
    }
    if (chat.current !== id) return;
    setMessages((m) => [...m, answer]);
    setLoading(false);
    busy.current = false;
    inputRef.current?.focus({ preventScroll: true });
  }, [messages, activeView, plan, app, askOnline]);

  const startAgain = () => {
    chat.current += 1;
    busy.current = false;
    setLoading(false);
    setMessages([{ role: 'assistant', content: greetingMessage(app) }]);
  };

  const last = messages[messages.length - 1];
  const prompts = loading ? [] : messages.length === 1 ? starterPrompts(activeView, app) : last.prompts ?? [];

  return (
    <section
      aria-label={ASSISTANT_NAME}
      className={cn('flex min-h-0 flex-col overflow-hidden bg-[#011a12] text-[#ecfdf5]', className)}
    >
      <header className="flex flex-shrink-0 items-center justify-between gap-2 bg-[#C9A84C] px-4 py-3 text-[#022c22]">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar className="h-8 w-8" />
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight">{ASSISTANT_NAME}</p>
            <p className="truncate text-xs">{app === 'survey' ? 'Your guide to the survey and BIRD' : 'Answers from the BIRD 2026–2035 data'}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 1 && !minimized && (
            <button type="button" onClick={startAgain} aria-label="Start the chat again" title="Start again" className={iconButton}><RotateCcw className="h-4 w-4" /></button>
          )}
          {onToggleMinimized && (
            <button type="button" onClick={onToggleMinimized} aria-label={minimized ? 'Expand the chat' : 'Minimise the chat'} className={iconButton}>
              {minimized ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          )}
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Close the chat" className={iconButton}><X className="h-4 w-4" /></button>
          )}
        </div>
      </header>

      {!minimized && (
        <>
          <div ref={logRef} role="log" aria-live="polite" aria-label="Chat messages" className="relative min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            {messages.map((m, i) => (
              <div key={i} ref={i === messages.length - 1 ? lastRef : undefined} className={cn('flex gap-2', m.role === 'user' && 'justify-end')}>
                {m.role === 'assistant' && <Avatar className="mt-1 h-6 w-6 border border-[#C9A84C]/40" />}
                <div className={cn(
                  'min-w-0 max-w-[88%] break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                  m.role === 'user' ? 'rounded-br-sm bg-[#C9A84C] text-[#022c22]' : 'rounded-bl-sm border border-[#C9A84C]/20 bg-[#022c22]',
                )}>
                  {m.role === 'user' ? <span className="whitespace-pre-wrap">{m.content}</span> : <ChatText text={m.content} />}
                  {m.online && (
                    <p className="mt-2 border-t border-[#C9A84C]/20 pt-2 text-xs text-[#ecfdf5]/70">
                      Written by the BIRD online service, not taken directly from the BIRD data. Please check it before you rely on it.
                    </p>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-[#ecfdf5]/70">
                <Avatar className="h-6 w-6 border border-[#C9A84C]/40" />
                <span className="motion-safe:animate-pulse">Looking for the answer…</span>
              </div>
            )}

            {prompts.length > 0 && (
              <div className="pl-8">
                <p className="mb-1.5 text-xs font-semibold text-[#E8C560]">{messages.length === 1 ? 'You can ask' : 'You can also ask'}</p>
                <div className="flex flex-col items-start gap-1.5">
                  {prompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void send(p)}
                      className="rounded-xl border border-[#C9A84C]/40 px-3 py-2 text-left text-xs leading-snug transition-colors hover:border-[#E8C560] hover:bg-[#C9A84C]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8C560]"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* A div, not a form: the survey page is itself one large form. */}
          <div className="flex flex-shrink-0 items-center gap-2 border-t border-[#C9A84C]/20 p-2.5">
            <input
              ref={inputRef}
              value={input}
              maxLength={500}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void send(input); } }}
              placeholder="Type your question"
              aria-label={`Ask the ${ASSISTANT_NAME}`}
              className="min-w-0 flex-1 rounded-full border border-[#C9A84C]/30 bg-[#022c22] px-4 py-2 text-base text-[#ecfdf5] outline-none placeholder:text-[#ecfdf5]/60 focus:ring-2 focus:ring-[#C9A84C] sm:text-sm"
            />
            <button
              type="button"
              onClick={() => void send(input)}
              disabled={loading || !input.trim()}
              aria-label="Send"
              className="flex-shrink-0 rounded-full bg-[#C9A84C] p-2.5 text-[#022c22] transition-colors hover:bg-[#E8C560] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
          <p className="flex-shrink-0 px-4 pb-2 text-center text-[11px] leading-snug text-[#ecfdf5]/60">
            General information, not financial advice.
            {askOnline && ' Questions the BIRD data cannot answer go to an online AI service, so please leave out personal details.'}
          </p>
        </>
      )}
    </section>
  );
};

const FloatingAIAssistant: React.FC<AssistantProps> = (props) => {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false); // keeps the conversation while the window is closed
  const [minimized, setMinimized] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setOpen(false); requestAnimationFrame(() => buttonRef.current?.focus()); }, []);

  return (
    <>
      {!open && (
        <button
          ref={buttonRef}
          type="button"
          onClick={() => { setUsed(true); setOpen(true); setMinimized(false); }}
          aria-label={`Open the ${ASSISTANT_NAME}`}
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full border-2 border-[#E8C560]/60 bg-[#022c22] py-1.5 pl-1.5 pr-4 text-sm font-semibold text-[#E8C560] shadow-xl transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8C560] print:hidden"
        >
          <Avatar className="h-10 w-10" />
          <span className="hidden sm:inline">{ASSISTANT_NAME}</span>
          <MessageCircle className="h-4 w-4 sm:hidden" aria-hidden="true" />
        </button>
      )}
      {used && (
        <div
          role="dialog"
          aria-label={ASSISTANT_NAME}
          hidden={!open}
          onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
          className={cn(
            'fixed bottom-5 right-5 z-50 w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-[#C9A84C]/40 shadow-2xl sm:w-[420px] print:hidden',
            open && 'flex',
            !minimized && 'h-[min(640px,calc(100dvh-2.5rem))]',
          )}
        >
          <AssistantPanel
            {...props}
            className="w-full"
            minimized={minimized}
            onToggleMinimized={() => setMinimized((m) => !m)}
            onClose={close}
          />
        </div>
      )}
    </>
  );
};

export default React.memo(FloatingAIAssistant);
