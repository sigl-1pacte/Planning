export const STATUS = {
  todo: { label: 'À faire', color: '#8B98A3' },
  doing: { label: 'En cours', color: '#B9700A' },
  done: { label: 'Terminé', color: '#2C7A5C' },
  canceled: { label: 'Annulée', color: '#5E6A73' },
  blocked: { label: 'Bloqué', color: '#AE2C34' },
};

// Priorités Linear, dans l'ordre de ses menus (0 = aucune en dernier).
export const PRIORITIES = [
  { value: 1, label: 'Urgente' },
  { value: 2, label: 'Haute' },
  { value: 3, label: 'Moyenne' },
  { value: 4, label: 'Basse' },
  { value: 0, label: 'Aucune' },
];

export const priorityLabel = (p) => PRIORITIES.find((x) => x.value === (p ?? 0))?.label ?? 'Aucune';

// Pictogramme à la manière de Linear : carré « ! » pour urgente, trois barres
// dont 3, 2 ou 1 pleines pour haute, moyenne, basse, trois tirets pour aucune.
export function priorityIcon(p) {
  const v = p ?? 0;
  if (v === 1) {
    return '<svg class="prio-ic urgent" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><rect x="0.5" y="0.5" width="11" height="11" rx="2.5" fill="currentColor"/><path d="M6 3v3.6M6 8.6v.2" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>';
  }
  if (v === 0) {
    return '<svg class="prio-ic none" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M1.5 6h2M5 6h2M8.5 6h2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  }
  const filled = 5 - v;
  const bars = [[1, 7, 3], [4.5, 4.5, 5.5], [8, 2, 8]].map(([x, y, h], k) => `<rect x="${x}" y="${y}" width="2.6" height="${h}" rx="0.8" fill="currentColor"${k < filled ? '' : ' opacity=".28"'}/>`).join('');
  return `<svg class="prio-ic" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">${bars}</svg>`;
}

const PERSON_PALETTE = ['#2F4858', '#33658A', '#0D7278', '#7A5195', '#B9700A', '#A02E5A', '#3F7A3A', '#8A5A2B'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// Croix des boutons de fermeture (popup, tiroir) : dessinée plutôt qu'un
// « × » de police, centrée au pixel près quelle que soit la police.
export const CLOSE_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);

export function initials(user) {
  const letters = (user?.name ?? '').trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('');
  return letters.toUpperCase() || '??';
}

export function personColor(userId, users) {
  const i = users.findIndex((u) => u.id === userId);
  return PERSON_PALETTE[Math.max(0, i) % PERSON_PALETTE.length];
}

export const fr1 = (n) => n.toFixed(1).replace('.', ',');

export function shortDay(iso) {
  const [, m, d] = iso.split('-');
  return `${Number(d)}/${m}`;
}

// Affichée à côté d'un <input type="date"> natif : son propre texte suit la
// locale du navigateur (souvent MM/DD/YYYY hors locale française), ce qu'on
// ne peut pas forcer en CSS sans casser le widget. Ce texte-ci reste fiable.
export function ddmmyyyy(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function longDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function issueStatus(issue, blockedIds) {
  const closed = issue.status === 'done' || issue.status === 'canceled';
  return !closed && blockedIds.has(issue.id) ? 'blocked' : issue.status;
}

// Adresse de la tâche dans Linear : celle que Linear renvoie, sinon (tâche
// tout juste créée, pas encore relue) reconstruite à partir de l'espace de
// travail, lu dans l'adresse d'un profil (https://linear.app/<espace>/...).
export function linearIssueUrl(issue, users = []) {
  if (!issue) return null;
  if (issue.url) return issue.url;
  const workspace = users.map((u) => /^https:\/\/linear\.app\/([^/]+)\//.exec(u.url ?? '')?.[1]).find(Boolean);
  return workspace && issue.identifier ? `https://linear.app/${workspace}/issue/${issue.identifier}` : null;
}
