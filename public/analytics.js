/* Vercel Web Analytics for the static pages. The survey app loads it itself (src/App.tsx). */
(function () {
  'use strict';
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  // Same rule as src/lib/analytics.ts: no query, hash or share link leaves the page.
  window.va('beforeSend', function (e) {
    e.url = e.url.split(/[?#]/)[0].replace(/\/(shared?)\/[^/]+/, '/$1/[link]');
    return e;
  });
  var s = document.createElement('script');
  s.src = '/_vercel/insights/script.js';
  s.defer = true;
  document.head.appendChild(s);
})();
