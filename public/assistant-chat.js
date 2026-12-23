/* BIRD 2026–2035 · BIRD Assistant for the public pages.
   site-chrome.js loads this file on every page that has the shared menu.
   The answers come from /bird-assistant.js, built from src/bird-assistant.ts, so they are
   the same as in the app. It is downloaded only when a reader opens the chat, and
   questions stay in the browser.
   The validation survey site has the same file at its root, loaded with data-app="survey".
   Everything is drawn inside a shadow root, so page styles and chat styles never mix. */
(function () {
  'use strict';
  // The slides fill the screen, the user manual has its own chat window, and a framed page has its host's.
  if (window.top !== window.self || document.getElementById('aiFab') || /\/slides(?:\.html)?$/.test(location.pathname)) return;
  if (document.querySelector('bird-assistant-chat')) return;
  var me = document.currentScript;
  var ENGINE = new URL('../bird-assistant.js', me.src).href;
  var APP = me.getAttribute('data-app') || 'platform'; // 'survey' on the validation survey site
  var PAGE = APP === 'platform' ? location.pathname : undefined;

  var CSS =
    ':host{all:initial}' +
    '*{box-sizing:border-box}' +
    '.root{font:15px/1.55 "DM Sans",system-ui,-apple-system,"Segoe UI",sans-serif;color:#ecfdf5}' +
    'button,input{font:inherit;color:inherit}button{cursor:pointer}' +
    ':focus-visible{outline:3px solid #E8C560;outline-offset:2px}' +
    '[hidden]{display:none!important}' +
    '.fab{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(var(--lift,0px) + max(16px,env(safe-area-inset-bottom)));z-index:950;display:flex;align-items:center;gap:9px;min-height:52px;padding:0 20px 0 16px;border:1px solid #E8C560;border-radius:26px;background:#C9A84C;color:#022c22;font-weight:700;box-shadow:0 6px 20px rgba(0,0,0,.35)}' +
    '.fab:hover{background:#E8C560}.fab svg{width:24px;height:24px;flex:none}' +
    '.box{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:16px;z-index:10050;display:flex;flex-direction:column;width:420px;max-width:calc(100vw - 32px);height:min(640px,calc(100vh - 32px));height:min(640px,calc(100dvh - 32px));border:1px solid rgba(201,168,76,.55);border-radius:16px;background:#022c22;box-shadow:0 18px 50px rgba(0,0,0,.5);overflow:hidden}' +
    '.head{display:flex;align-items:center;gap:8px;padding:12px 10px 12px 16px;background:#011a12;border-bottom:1px solid rgba(201,168,76,.4)}' +
    '.head div{flex:1;min-width:0}.title{display:block;font-weight:700;color:#E8C560}.sub{display:block;font-size:13px;color:#b6d8cb}' +
    '.icon{display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:10px;background:none}.icon:hover{background:rgba(201,168,76,.18)}.icon svg{width:20px;height:20px}' +
    '.log{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:16px}' +
    '.msg{margin:0 0 14px;overflow-wrap:anywhere}.me{width:fit-content;max-width:88%;margin-left:auto;padding:8px 14px;border-radius:14px 14px 4px 14px;background:#C9A84C;color:#022c22;font-weight:500}' +
    '.msg p{margin:0 0 10px}.msg ul,.msg ol{margin:0 0 10px;padding-left:20px}.msg li{margin:0 0 5px}.msg a{color:#E8C560;text-underline-offset:2px}.msg strong{color:#fff}' +
    '.scroll{overflow-x:auto;margin:0 0 10px}.msg table{border-collapse:collapse;font-size:13.5px;overflow-wrap:normal}.msg th,.msg td{padding:6px 9px;border:1px solid rgba(201,168,76,.3);text-align:left;vertical-align:top}.msg th{color:#E8C560}' +
    '.asks{display:grid;gap:8px;margin:0 0 12px}.asks span{font-size:13px;color:#b6d8cb}.asks button{padding:10px 14px;border:1px solid rgba(201,168,76,.45);border-radius:12px;background:rgba(201,168,76,.08);text-align:left}.asks button:hover{background:rgba(201,168,76,.2)}' +
    '.wait{color:#b6d8cb}' +
    'form{display:flex;gap:8px;padding:12px 12px 6px;border-top:1px solid rgba(201,168,76,.4);background:#011a12}' +
    'input{flex:1;min-width:0;height:46px;padding:0 14px;border:1px solid rgba(201,168,76,.55);border-radius:12px;background:#022c22;font-size:16px}input::placeholder{color:#9fc5b7}' +
    '.send{width:46px;height:46px;display:grid;place-items:center;border:0;border-radius:12px;background:#C9A84C;color:#022c22}.send:disabled{opacity:.5;cursor:default}.send svg{width:20px;height:20px}' +
    '.foot{margin:0;padding:0 12px 10px;background:#011a12;text-align:center;font-size:12.5px;color:#b6d8cb}' +
    '@media(max-width:600px){.fab{min-width:56px;min-height:56px;padding:0;justify-content:center;border-radius:28px}.fab span{display:none}' +
    '.box{inset:0;width:auto;max-width:none;height:auto;border:0;border-radius:0}.head{padding-top:max(12px,env(safe-area-inset-top))}.foot{padding-bottom:max(10px,env(safe-area-inset-bottom))}}' +
    '@media print{.root{display:none}}';

  var svg = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'; };
  var host = document.createElement('bird-assistant-chat');
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<style>' + CSS + '</style><div class="root" lang="en">' +
    '<button type="button" class="fab" aria-label="Open the BIRD Assistant" aria-haspopup="dialog">' + svg('M21 12a8 8 0 0 1-8 8H4l2-3.2A8 8 0 1 1 21 12ZM9 11h8M9 14h5') + '<span>BIRD Assistant</span></button>' +
    '<div class="box" role="dialog" aria-label="BIRD Assistant" hidden>' +
      '<div class="head"><div><span class="title">BIRD Assistant</span><span class="sub">' + (APP === 'survey' ? 'Ask about the survey and the roadmap' : 'Ask about any figure on this page') + '</span></div>' +
        '<button type="button" class="icon again" aria-label="Start again" title="Start again">' + svg('M4 5v5h5M5 15a8 8 0 1 0 1-8L4 10') + '</button>' +
        '<button type="button" class="icon shut" aria-label="Close" title="Close">' + svg('M6 6l12 12M18 6L6 18') + '</button></div>' +
      '<div class="log" aria-live="polite" tabindex="-1"></div>' +
      '<form><input type="text" aria-label="Your question" placeholder="Type your question" autocomplete="off" maxlength="500" enterkeyhint="send">' +
        '<button class="send" aria-label="Send" disabled>' + svg('M4 12h15M13 6l6 6-6 6') + '</button></form>' +
      '<p class="foot">General information, not financial advice.</p>' +
    '</div></div>';
  var $ = function (s) { return root.querySelector(s); };
  var fab = $('.fab'), box = $('.box'), log = $('.log'), form = $('form'), input = $('input'), send = $('.send');
  var turns = [], busy = false, engine = null, chat = 0;

  function load() {
    engine = engine || import(ENGINE).catch(function (e) { engine = null; throw e; });
    return engine;
  }
  function add(cls, html, text) {
    var el = document.createElement('div');
    el.className = cls;
    if (html) el.innerHTML = html; else el.textContent = text;
    el.querySelectorAll('table').forEach(function (t) {
      var w = document.createElement('div');
      w.className = 'scroll'; w.tabIndex = 0;
      t.replaceWith(w); w.appendChild(t);
    });
    log.appendChild(el);
    return el;
  }
  function offer(prompts, label) {
    log.querySelectorAll('.asks').forEach(function (a) { a.remove(); });
    if (!prompts || !prompts.length) return;
    var el = add('asks', '', '');
    var s = document.createElement('span');
    s.textContent = label; el.appendChild(s);
    prompts.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = p; el.appendChild(b);
    });
  }
  async function greet() {
    var mine = ++chat;
    turns = []; log.textContent = '';
    var wait = add('msg', '', 'As-salamu alaykum! I am the BIRD Assistant. Type your question below.');
    try {
      var ai = await load();
      if (mine !== chat || turns.length) return;
      wait.remove();
      add('msg', ai.answerToHtml(ai.greetingMessage(APP)));
      offer(ai.starterPrompts('default', APP, PAGE), 'Questions to start with');
    } catch (e) { console.error('BIRD Assistant:', e); }
  }
  async function ask(text) {
    text = text.trim();
    if (!text || busy) return;
    busy = true; send.disabled = true; input.value = '';
    var mine = chat, history = turns.slice(-12), r, html;
    turns.push({ role: 'user', content: text });
    offer();
    var q = add('msg me', '', text), wait = add('msg wait', '', 'Looking in the BIRD data…');
    log.scrollTop = log.scrollHeight;
    try {
      var ai = await load();
      r = await ai.askAssistant({ query: text, history: history, app: APP, page: PAGE });
      html = ai.answerToHtml(r.text);
    } catch (e) {
      console.error('BIRD Assistant:', e);
      r = { text: 'I could not load the BIRD data just now. Please check your connection and ask again.', prompts: [text] };
    }
    busy = false; send.disabled = !input.value.trim();
    if (mine !== chat) return;
    wait.remove();
    add('msg', html, r.text);
    turns.push({ role: 'assistant', content: r.text });
    offer(r.prompts, 'You can also ask');
    log.scrollTop = q.offsetTop - log.offsetTop - 10; // start of the answer, not its end
  }
  function open() {
    box.hidden = false; fab.hidden = true;
    if (!log.childNodes.length) greet();
    input.focus({ preventScroll: true });
  }
  function shut() { box.hidden = true; fab.hidden = false; place(); fab.focus({ preventScroll: true }); }

  /* Keep the button clear of whatever a page fixes to the bottom of the screen, such as the report's page bar. */
  function place() {
    if (fab.hidden) return;
    var lift = 0, x = innerWidth - 44;
    fab.style.visibility = '';
    for (var i = 0; i < 3; i++) {
      var hit = document.elementsFromPoint(x, innerHeight - lift - 40).find(function (e) { return e !== host; }), bar = null;
      for (var e = hit; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') bar = e;
      if (!bar) break;
      var top = bar.getBoundingClientRect().top;
      if (top < innerHeight * 0.4) { if (getComputedStyle(bar).pointerEvents !== 'none') fab.style.visibility = 'hidden'; break; } // a full-screen layer
      lift = innerHeight - top;
    }
    host.style.setProperty('--lift', lift + 'px');
  }
  var due = 0;
  function soon() { clearTimeout(due); due = setTimeout(place, 150); }

  fab.addEventListener('click', open);
  $('.shut').addEventListener('click', shut);
  $('.again').addEventListener('click', function () { if (!busy) { greet(); input.focus(); } });
  form.addEventListener('submit', function (e) { e.preventDefault(); ask(input.value); });
  input.addEventListener('input', function () { send.disabled = busy || !input.value.trim(); });
  log.addEventListener('click', function (e) {
    var b = e.target.closest('.asks button');
    if (b) ask(b.textContent);
  });
  // Page shortcuts must not react to typing in the chat.
  box.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') shut(); });
  ['resize', 'scroll', 'click', 'keyup'].forEach(function (t) { window.addEventListener(t, soon, { passive: true }); });

  document.body.appendChild(host);
  place(); setTimeout(place, 1500);
})();
