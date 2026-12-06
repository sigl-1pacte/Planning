// src/ui/exportPng.js
// Export de la feuille en image PNG, sans bibliothèque : la feuille est
// recopiée avec ses styles calculés figés en ligne, posée dans un SVG
// (<foreignObject>), puis dessinée sur un canevas.
//
// Rendu « papier » comme à l'impression : thème clair, aucun verre, et la
// frise déroulée sur toute sa largeur au lieu de la portion visible. Le temps
// de lire les styles, <html> passe en classe png-export (règles dans
// styles.css) et en thème clair ; tout se fait dans la même tâche JS, si
// bien que l'écran n'affiche jamais cet état intermédiaire.

// Limites des canevas des navigateurs (Safari est le plus strict) : au-delà,
// l'image sort vide. On réduit la définition plutôt que de couper.
const MAX_SIDE = 16000;
const MAX_AREA = 120_000_000;

const SKIPPED = new Set(['SCRIPT', 'TEMPLATE', 'NOSCRIPT', 'DIALOG']);
// Sans effet sur une image figée, et certaines la gêneraient (animation
// figée à son premier état, curseur, sélection).
const IGNORED_PROPS = /^(transition|animation|cursor|pointer-events|user-select|-webkit-user-select|will-change|scroll-|overscroll|caret|content-visibility)/;

// Valeurs par défaut d'un élément de chaque balise, mesurées dans une iframe
// vierge (sans les feuilles de style de la page, comme dans l'image), pour
// n'écrire en ligne que ce qui en diffère.
function defaultsCache() {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:absolute;left:-99999px;top:0;width:100px;height:100px;visibility:hidden;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write('<!DOCTYPE html><html><body></body></html>');
  doc.close();
  const cache = new Map();
  return {
    get(el) {
      const key = `${el.namespaceURI}|${el.localName}`;
      if (!cache.has(key)) {
        const probe = doc.createElementNS(el.namespaceURI, el.localName);
        const host = el.namespaceURI === 'http://www.w3.org/2000/svg' && el.localName !== 'svg'
          ? doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
          : null;
        if (host) host.appendChild(probe);
        doc.body.appendChild(host ?? probe);
        const cs = frame.contentWindow.getComputedStyle(probe);
        const values = {};
        for (const prop of cs) values[prop] = cs.getPropertyValue(prop);
        cache.set(key, values);
        (host ?? probe).remove();
      }
      return cache.get(key);
    },
    dispose: () => frame.remove(),
  };
}

// Toujours écrites : la valeur par défaut d'une balise dépend parfois de ses
// attributs (un lien avec href est souligné, sans href il ne l'est pas).
const FORCED = new Set(['text-decoration-line', 'color', 'display', 'box-sizing']);

// Styles qui ne se déduisent pas d'eux-mêmes dans la copie : différents de la
// valeur par défaut de la balise, ou de celle du parent (qu'une propriété
// héritée prendrait sinon).
function styleText(cs, defaults, parentCs) {
  let text = '';
  for (const prop of cs) {
    if (IGNORED_PROPS.test(prop) || prop.startsWith('--')) continue;
    const value = cs.getPropertyValue(prop);
    if (!FORCED.has(prop) && value === defaults[prop] && (!parentCs || value === parentCs.getPropertyValue(prop))) continue;
    text += `${prop}:${value.replace(/"/g, "'")};`;
  }
  return text;
}

function cloneWithStyles(source, { defaults, pseudoRules, counter }, parentCs = null) {
  if (source.nodeType === Node.TEXT_NODE) return source.cloneNode(false);
  if (source.nodeType !== Node.ELEMENT_NODE || SKIPPED.has(source.tagName)) return null;
  const cs = getComputedStyle(source);
  if (cs.display === 'none') return null;

  const clone = source.cloneNode(false);
  clone.removeAttribute('id');
  clone.removeAttribute('class');
  if (source.namespaceURI === 'http://www.w3.org/2000/svg') {
    // Les marqueurs des flèches sont référencés par id : on les garde.
    if (source.id) clone.setAttribute('id', source.id);
  }
  clone.setAttribute('style', styleText(cs, defaults.get(source), parentCs));

  // Valeurs saisies : la copie ne reprend que les attributs.
  if (source instanceof HTMLInputElement) {
    if (source.type === 'checkbox' || source.type === 'radio') clone.toggleAttribute('checked', source.checked);
    else clone.setAttribute('value', source.value);
  } else if (source instanceof HTMLTextAreaElement) {
    clone.textContent = source.value;
  } else if (source instanceof HTMLSelectElement) {
    for (const [i, option] of [...source.options].entries()) {
      clone.appendChild(option.cloneNode(true)).toggleAttribute('selected', i === source.selectedIndex);
    }
  }

  // ::before et ::after ne se copient pas : on les réécrit en règles CSS
  // attachées à une classe propre à l'élément.
  for (const pseudo of ['::before', '::after']) {
    const ps = getComputedStyle(source, pseudo);
    const content = ps.getPropertyValue('content');
    if (!content || content === 'none' || content === 'normal') continue;
    counter.n += 1;
    const cls = `px${counter.n}`;
    clone.classList.add(cls);
    pseudoRules.push(`.${cls}${pseudo}{${styleText(ps, defaults.get(source), cs)}content:${content};}`);
  }

  if (!(source instanceof HTMLSelectElement) && !(source instanceof HTMLTextAreaElement)) {
    for (const child of source.childNodes) {
      const copy = cloneWithStyles(child, { defaults, pseudoRules, counter }, cs);
      if (copy) clone.appendChild(copy);
    }
  }
  return clone;
}

// Fige la feuille en rendu papier et renvoie { markup, width, height }.
function snapshotSheet(sheet) {
  const html = document.documentElement;
  const saved = { theme: html.dataset.theme, pink: html.hasAttribute('data-pink'), style: sheet.getAttribute('style') };
  html.dataset.theme = 'light';
  html.removeAttribute('data-pink');
  html.classList.add('png-export');
  const defaults = defaultsCache();
  try {
    // Frise déroulée : la feuille s'élargit de tout ce qui dépassait.
    let extra = 0;
    for (const scroller of sheet.querySelectorAll('.pr, .kb-cols')) {
      extra = Math.max(extra, scroller.scrollWidth - scroller.clientWidth);
    }
    sheet.style.width = `${Math.ceil(sheet.getBoundingClientRect().width + extra)}px`;
    const { width, height } = sheet.getBoundingClientRect();
    const pseudoRules = [];
    const clone = cloneWithStyles(sheet, { defaults, pseudoRules, counter: { n: 0 } }, getComputedStyle(html));
    clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    const style = document.createElement('style');
    style.textContent = pseudoRules.join('\n');
    clone.prepend(style);
    return { markup: new XMLSerializer().serializeToString(clone), width: Math.ceil(width), height: Math.ceil(height) };
  } finally {
    defaults.dispose();
    html.classList.remove('png-export');
    if (saved.theme === undefined) delete html.dataset.theme;
    else html.dataset.theme = saved.theme;
    html.toggleAttribute('data-pink', saved.pink);
    if (saved.style === null) sheet.removeAttribute('style');
    else sheet.setAttribute('style', saved.style);
  }
}

// Les polices web (Geist, chargée depuis Google Fonts) ne sont pas
// accessibles à une image SVG : sans elles, le texte retombe sur une autre
// police, plus large, et déborde. On les embarque en URL data, une fois.
let fontCss = null;
const toDataUrl = async (url) => {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};
async function embeddedFonts() {
  if (fontCss !== null) return fontCss;
  const links = [...document.querySelectorAll('link[rel="stylesheet"][href*="fonts.googleapis.com"]')];
  const parts = await Promise.all(links.map(async (link) => {
    try {
      let css = await (await fetch(link.href)).text();
      const urls = [...new Set([...css.matchAll(/url\((['"]?)(https:[^'")]+)\1\)/g)].map((m) => m[2]))];
      const data = await Promise.all(urls.map((u) => toDataUrl(u).catch(() => null)));
      urls.forEach((u, i) => { if (data[i]) css = css.split(u).join(data[i]); });
      return css;
    } catch {
      return '';
    }
  }));
  fontCss = parts.join('\n');
  return fontCss;
}

export function pngScale(width, height, wanted = 2) {
  return Math.max(0.1, Math.min(wanted, MAX_SIDE / width, MAX_SIDE / height, Math.sqrt(MAX_AREA / (width * height))));
}

export async function sheetToPngBlob(sheet) {
  const fonts = await embeddedFonts();
  const { markup, width, height } = snapshotSheet(sheet);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
    + `<defs><style>${fonts.replace(/</g, '\\3c ')}</style></defs>`
    + `<foreignObject x="0" y="0" width="100%" height="100%">${markup}</foreignObject></svg>`;
  // En URL data et non blob : Chrome considère une image SVG à
  // <foreignObject> chargée depuis un blob comme d'origine inconnue, et
  // refuse alors d'exporter le canevas.
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  // Les polices embarquées se chargent après le décodage de l'image : sans
  // ce court délai, le premier dessin sort encore en police de secours.
  if (fonts) await new Promise((resolve) => setTimeout(resolve, 300));
  const scale = pngScale(width, height, Math.max(2, window.devicePixelRatio || 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.scale(scale, scale);
  g.drawImage(img, 0, 0, width, height);
  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Image trop grande pour le navigateur.'))), 'image/png');
  });
}

export async function downloadSheetPng(sheet, filename) {
  const blob = await sheetToPngBlob(sheet);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
