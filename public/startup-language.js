// The two lines of the page that shows while the app loads, in the language the person last used (src/app/runtime/features/login-language.js keeps the
// one picked on the sign-in page, core-tail-lifecycle.js the one in use), and on a first visit in the language of the browser or the system (the same
// rule as detectSystemLanguage in login-language.js: any Chinese stays as the page has it). Nothing changes when none of the five fits: the lines stay as the page has them.
// The app's own words are not loaded yet, so the lines are kept here. Keep the five languages in step with the ones of src/data/i18n.
(function () {
  // The language the page starts in, '' when none of the five fits.
  var startLanguage = function () {
    var known = ['zh-TW', 'en', 'fr', 'ru', 'es'];
    var kept = [localStorage.getItem('noureon_login_language'), localStorage.getItem('noureon_ui_language')];
    for (var k = 0; k < kept.length; k += 1) if (known.indexOf(kept[k]) >= 0) return kept[k];
    var wanted = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (var i = 0; i < wanted.length; i += 1) {
      var tag = String(wanted[i] || '').toLowerCase();
      if (tag.indexOf('zh') === 0) return 'zh-TW';
      for (var n = 1; n < known.length; n += 1) if (tag === known[n] || tag.indexOf(known[n] + '-') === 0) return known[n];
    }
    return '';
  };
  // Nobody signed in before (a first visit, or someone who signed out) has no workspace to get ready: the lines are not shown. They are for the ones who come back
  // to a workspace: the app writes `noureon_workspace_hint` once it knows who is there (src/app/bootstrap/startup-hint.js); a session of the cloud account that
  // is still kept in the browser (Supabase's `sb-…-auth-token`) counts too, for the first visit after this was added.
  try {
    var returning = localStorage.getItem('noureon_workspace_hint') === '1';
    for (var at = 0; !returning && at < localStorage.length; at += 1) returning = /^sb-.+-auth-token$/.test(localStorage.key(at) || '');
    var cover = document.querySelector('[data-startup-skeleton]');
    if (!returning && cover) cover.className += ' startup-skeleton--quiet';
    // A workspace is opened: the files of the app (the build lists them in the page, scripts/list-app-files.mjs) are fetched now, all at once, instead of one step after the other. They are only fetched
    // here: the app runs them when it is their turn. The bar counts them (src/app/bootstrap/startup-progress.js goes on from there).
    var files = returning && cover ? (cover.getAttribute('data-app-files') || '').split(' ').filter(Boolean) : [];
    // (And the words of the language it starts in, one file for each language.)
    var words = files.length ? new RegExp('(?:^| )' + (startLanguage() || 'zh-TW') + '=(\\S+)').exec(cover.getAttribute('data-app-texts') || '') : null;
    if (words) files.push(words[1]);
    var there = 0;
    var count = function () {
      there += 1;
      var value = 0.04 + 0.5 * (there / files.length);
      if (value > (parseFloat(cover.style.getPropertyValue('--startup-progress')) || 0)) cover.style.setProperty('--startup-progress', String(value));
    };
    files.forEach(function (file) {
      var link = document.createElement('link');
      var style = /\.css$/.test(file);
      link.rel = style ? 'preload' : 'modulepreload';
      if (style) link.as = 'style';
      link.crossOrigin = '';
      link.href = file;
      link.onload = count;
      link.onerror = count;
      document.head.appendChild(link);
    });
  } catch (error) {
    // The lines are shown.
  }
  try {
    var texts = {
      en: ['Getting your workspace ready', 'One moment'],
      fr: ['Préparation de votre espace de travail', 'Un instant'],
      ru: ['Подготовка рабочего пространства', 'Минутку'],
      es: ['Preparando tu espacio de trabajo', 'Un momento']
    };
    // The home page of a language (noureon.com/fr) is written in it already and stays so for a visitor who never picked one.
    var picked = localStorage.getItem('noureon_login_language') || localStorage.getItem('noureon_ui_language');
    if (!picked && typeof location !== 'undefined' && /^\/(zh-tw|en|fr|ru|es)\/?$/.test(location.pathname)) return;
    var chosen = texts[startLanguage()];
    if (!chosen) return;
    var title = document.getElementById('startup-skeleton-title');
    var label = document.querySelector('.startup-skeleton__message-label');
    if (title) title.textContent = chosen[0];
    if (label && label.firstChild) label.firstChild.nodeValue = chosen[1];
  } catch (error) {
    // The lines stay in Traditional Chinese.
  }
})();
