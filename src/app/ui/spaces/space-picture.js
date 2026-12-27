// How the page of a space takes a picture of itself, for the model that made it (docs/superpowers/specs/2026-12-27-spaces-design.md, §3): the page as it stands is copied, its canvases, pictures and fonts are put
// into the copy, and an SVG draws it onto a canvas. Two screens side by side: the first, and what one sees after scrolling down one screen (or, with `height`, only the top of the first: the picture on the card). Kept as text: it runs in the frame of the space.

export const SPACE_PICTURE = String.raw`
var takePicture = async function (wanted) {
  var width = window.innerWidth, height = window.innerHeight, scale = wanted.scale || 1, tall = Math.min(height, wanted.height || height), screens = !wanted.height && document.documentElement.scrollHeight > height * 1.25 ? 2 : 1;
  var toData = function (blob) { return new Promise(function (done, no) { var reader = new FileReader(); reader.onload = function () { done(reader.result); }; reader.onerror = no; reader.readAsDataURL(blob); }); };
  var within = function (promise, ms) { return Promise.race([promise, new Promise(function (done, no) { setTimeout(function () { no(new Error('too slow')); }, ms); })]); };
  var read = function (url) { return within(ownFetch(url).then(function (got) { return got.blob(); }).then(toData), 2500).catch(function () { return ''; }); };
  // The fonts in use: of a family that comes in a hundred pieces only the ones that were loaded.
  var fonts = async function () {
    var sheets = Array.from(document.querySelectorAll('link[rel~=stylesheet][href^="https://fonts.googleapis.com"]')).map(function (link) { return link.href; });
    document.querySelectorAll('style').forEach(function (style) { (style.textContent.match(/https:\/\/fonts\.googleapis\.com[^"')\s]+/g) || []).forEach(function (url) { sheets.push(url); }); });
    if (!sheets.length) return '';
    var clean = function (value) { return String(value).replace(/["'\s]/g, '').toLowerCase(); };
    var used = Array.from(document.fonts).filter(function (face) { return face.status === 'loaded'; }).map(function (face) { return [clean(face.family), face.style, clean(face.weight), clean(face.unicodeRange)].join('|'); });
    var out = [];
    var texts = await Promise.all(sheets.map(function (url) { return within(ownFetch(url).then(function (got) { return got.text(); }), 2500).catch(function () { return ''; }); }));
    texts.join('\n').replace(/@font-face\s*{([^}]*)}/g, function (whole, body) {
      var of = function (name, other) { var found = new RegExp(name + '\\s*:\\s*([^;]+)').exec(body); return found ? found[1].trim() : other; };
      if (used.indexOf([clean(of('font-family', '')), of('font-style', 'normal'), clean(of('font-weight', '400')), clean(of('unicode-range', 'U+0-10FFFF'))].join('|')) >= 0) out.push(whole);
      return '';
    });
    return (await Promise.all(out.slice(0, 40).map(async function (face) { var url = /url\(([^)]+)\)/.exec(face); var data = url && await read(url[1].replace(/["']/g, '')); return data ? face.replace(url[0], 'url(' + data + ')') : ''; }))).join('\n');
  };
  var root = document.documentElement, copy = root.cloneNode(true), jobs = [];
  var pair = function (selector, fn) { var from = root.querySelectorAll(selector), to = copy.querySelectorAll(selector); from.forEach(function (one, index) { if (to[index]) fn(one, to[index]); }); };
  pair('canvas', function (one, two) { var image = document.createElement('img'); try { image.src = one.toDataURL(); } catch (error) {} image.style.cssText = two.style.cssText; if (two.id) image.id = two.id; image.className = two.className; var size = getComputedStyle(one); image.style.width = size.width; image.style.height = size.height; image.style.display = size.display === 'none' ? 'none' : size.display === 'inline' ? 'inline-block' : size.display; two.replaceWith(image); });
  pair('img', function (one, two) { two.removeAttribute('srcset'); two.removeAttribute('loading'); if (/^blob:/.test(one.src)) jobs.push(read(one.src).then(function (data) { two.setAttribute('src', data); })); });
  pair('input, textarea', function (one, two) { if (/^(checkbox|radio)$/.test(one.type)) { if (one.checked) two.setAttribute('checked', ''); else two.removeAttribute('checked'); } else if (one.localName === 'textarea') two.textContent = one.value; else if (one.type !== 'file') two.setAttribute('value', one.value); });
  pair('select', function (one, two) { Array.from(two.options).forEach(function (option, index) { if (index === one.selectedIndex) option.setAttribute('selected', ''); else option.removeAttribute('selected'); }); });
  copy.querySelectorAll('script, link, iframe, video, audio, noscript').forEach(function (one) { one.remove(); });
  var html = getComputedStyle(root), body = getComputedStyle(document.body);
  var ground = /^(?:rgba\(0, 0, 0, 0\)|transparent)$/.test(html.backgroundColor) && html.backgroundImage === 'none' ? body : html;
  var faces = await fonts();
  await Promise.all(jobs);
  var held = copy.querySelector('img[src^="data:"]');
  var style = document.createElement('style');
  style.textContent = faces + '*,*::before,*::after{animation-delay:-600s!important;animation-play-state:paused!important;transition:none!important;caret-color:transparent!important}';
  copy.querySelector('head').append(style);
  copy.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  var canvas = document.createElement('canvas');
  canvas.width = (width * screens + 12 * (screens - 1)) * scale;
  canvas.height = tall * scale;
  var pen = canvas.getContext('2d');
  pen.scale(scale, scale);
  pen.fillStyle = 'gray';
  pen.fillRect(0, 0, canvas.width, tall);
  for (var screen = 0; screen < screens; screen += 1) {
    copy.style.marginTop = screen ? -Math.min(height, root.scrollHeight - height) + 'px' : '';
    var words = new XMLSerializer().serializeToString(copy);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" style="font-size:' + html.fontSize + '"><foreignObject x="0" y="0" width="' + width + '" height="' + height + '"><div xmlns="http://www.w3.org/1999/xhtml" style="width:' + width + 'px;height:' + height + 'px;overflow:hidden;background-color:' + ground.backgroundColor + ';background-image:' + ground.backgroundImage.replace(/"/g, '&quot;').replace(/&(?!quot;)/g, '&amp;') + '">' + words + '</div></foreignObject></svg>';
    var image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await within(image.decode(), 4000);
    // (What is inside such a picture, a font or another picture, may be there only a moment after it says that it is.)
    if (faces || held) await new Promise(function (done) { setTimeout(done, 120); });
    pen.save();
    pen.beginPath();
    pen.rect(screen * (width + 12), 0, width, tall);
    pen.clip();
    pen.drawImage(image, screen * (width + 12), 0, width, height);
    pen.restore();
  }
  return canvas.toDataURL('image/jpeg', wanted.quality || 0.82);
};
`;
