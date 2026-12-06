import { barSegments, xOf, todayX, monthSpans, weekTicks } from './layout.js';
import { STATUS, esc, initials, shortDay, issueStatus, priorityIcon, priorityLabel } from './format.js';
import { addDays, isWorkingDay } from '../../shared/calendar.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const NO_PROJECT_COLOR = '#6A6F76';
const CARET = '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 2 6.8 5 3.5 8"/></svg>';

const px = (n) => `${n}px`;

export function createRowSink(leftRows, rightRows) {
  const sink = {
    top: 0,
    rightRows,
    push(left, right, height) {
      leftRows.appendChild(left);
      rightRows.appendChild(right);
      sink.top += height;
    },
  };
  return sink;
}

export function rowPair(className, height) {
  const left = document.createElement('div');
  const right = document.createElement('div');
  left.className = className;
  right.className = className;
  if (height) {
    left.style.height = px(height);
    right.style.height = px(height);
  }
  return [left, right];
}

function positioned(className, left, width) {
  const el = document.createElement('div');
  if (className) el.className = className;
  el.style.left = px(left);
  if (width !== undefined) el.style.width = px(width);
  return el;
}

export function renderAxis(axisEl, axis, todayIso) {
  axisEl.innerHTML = '<div class="mo"></div><div class="wh"></div>';
  const [months, weeks] = axisEl.children;
  for (const m of monthSpans(axis)) {
    const el = positioned('', m.left, m.width);
    el.textContent = m.label;
    months.appendChild(el);
  }
  for (const w of weekTicks(axis)) {
    const el = positioned(w.monthStart ? 'm1' : '', w.left, w.width);
    el.textContent = w.label;
    weeks.appendChild(el);
  }
  const x = todayX(axis, todayIso);
  if (x !== null) {
    const tag = positioned('today-tag', x);
    tag.textContent = 'Aujourd\'hui';
    months.appendChild(tag);
  }
}

export function renderGrid(gridEl, axis, holidays, todayIso, height) {
  gridEl.innerHTML = '';
  gridEl.style.width = px(axis.width);
  gridEl.style.height = px(height);
  for (let i = 0; i < axis.days; i++) {
    const d = addDays(axis.from, i);
    if (!isWorkingDay(d, holidays)) {
      gridEl.appendChild(positioned(holidays.has(d) ? 'h' : 'o', i * axis.dayWidth, axis.dayWidth));
    }
    if (d.endsWith('-01')) gridEl.appendChild(positioned('m', i * axis.dayWidth));
  }
  const x = todayX(axis, todayIso);
  if (x !== null) gridEl.appendChild(positioned('td', x));
}

function renderProjectMilestones(right, project, axis) {
  for (const milestone of project.milestones ?? []) {
    if (!milestone.date) continue;
    const x = todayX(axis, milestone.date);
    if (x === null) continue;
    const diamond = positioned('jd', x);
    diamond.style.color = project.color;
    diamond.dataset.milestone = milestone.id;
    diamond.title = `${milestone.name} · ${shortDay(milestone.date)}. Cliquer ou glisser pour déplacer`;
    const label = document.createElement('div');
    label.className = 'jt';
    // Couleur du projet en variable : le thème sombre l'éclaircit (styles.css).
    label.style.setProperty('--pc', project.color);
    label.dataset.milestone = milestone.id;
    label.textContent = `${milestone.name} · ${shortDay(milestone.date)}`;
    if (x < axis.width - 180) label.style.left = px(x + 10);
    else label.style.right = px(axis.width - x + 10);
    right.append(diamond, label);
  }
}

// Le repère (diamant + étiquette) vit dans la ligne du projet, mais le trait
// pointillé qui le prolonge doit couvrir tout le bloc du projet (ses tâches
// en dessous), pas seulement la hauteur de cette ligne-là — sinon on ne voit
// plus, d'un coup d'œil, quelles tâches sont avant ou après le jalon. Posé
// séparément dans le conteneur du plateau entier, sur la plage verticale
// [top, top+height) occupée par le bloc.
function renderProjectMilestoneLines(rightRows, project, axis, top, height) {
  for (const milestone of project.milestones ?? []) {
    if (!milestone.date) continue;
    const x = todayX(axis, milestone.date);
    if (x === null) continue;
    const line = positioned('jl', x);
    line.style.top = px(top);
    line.style.height = px(height);
    line.style.color = project.color;
    line.dataset.milestone = milestone.id;
    rightRows.appendChild(line);
  }
}

const byStart = (a, b) => (a.start === b.start ? (a.id < b.id ? -1 : 1) : a.start < b.start ? -1 : 1);

// Ordonne les issues d'un bloc par date de début, mais garde chaque fil de
// dépendances et chaque sous-issue juste sous sa tâche d'origine plutôt que
// de les disperser selon leur seule date : on part des tâches racines (sans
// bloqueuse ni parente dans le bloc), triées par date de début, et pour
// chacune on descend d'abord dans tout son fil (sous-issues ET dépendantes,
// elles-mêmes triées par date) avant de passer à la racine suivante. Un
// rattachement (sous-issue ou dépendance) dont l'autre bout est hors du bloc
// (autre projet/équipe, ou masqué) reste au niveau racine — pas de lien
// inter-blocs pour ne pas complexifier le rendu. Seule la relation
// sous-issue → parente indente visuellement (profondeur) ; une dépendance ne
// fait que fixer la position, sans indentation.
function orderIssues(issues) {
  const ids = new Set(issues.map((i) => i.id));

  const childrenOf = new Map();
  for (const issue of issues) {
    if (issue.parentId && issue.parentId !== issue.id && ids.has(issue.parentId)) {
      if (!childrenOf.has(issue.parentId)) childrenOf.set(issue.parentId, []);
      childrenOf.get(issue.parentId).push(issue);
    }
  }
  const isChild = new Set([...childrenOf.values()].flat().map((i) => i.id));

  const dependentsOf = new Map();
  for (const issue of issues) {
    for (const blockerId of issue.blockedBy) {
      if (blockerId === issue.id || !ids.has(blockerId)) continue;
      if (!dependentsOf.has(blockerId)) dependentsOf.set(blockerId, []);
      dependentsOf.get(blockerId).push(issue);
    }
  }
  const isDependent = new Set([...dependentsOf.values()].flat().map((i) => i.id));

  const successorsOf = (issue) => {
    const kids = (childrenOf.get(issue.id) ?? []).map((s) => ({ issue: s, isChild: true }));
    const kidIds = new Set(kids.map((s) => s.issue.id));
    const deps = (dependentsOf.get(issue.id) ?? [])
      .filter((s) => !kidIds.has(s.id))
      .map((s) => ({ issue: s, isChild: false }));
    return [...kids, ...deps].sort((a, b) => byStart(a.issue, b.issue));
  };

  const out = [];
  const visited = new Set();
  const visit = (issue, depth, parentId) => {
    if (visited.has(issue.id)) return;
    visited.add(issue.id);
    out.push({ issue, depth, parentId });
    for (const { issue: succ, isChild: succIsChild } of successorsOf(issue)) {
      visit(succ, succIsChild ? depth + 1 : depth, succIsChild ? issue.id : null);
    }
  };

  const roots = issues.filter((i) => !isChild.has(i.id) && !isDependent.has(i.id)).sort(byStart);
  for (const root of roots) visit(root, 0, null);
  // Filet de sécurité : une issue restée non visitée (cycle de dépendances,
  // ou chaîne dont chaque maillon dépend d'un autre) est tout de même
  // affichée, dans l'ordre d'origine, plutôt que d'être silencieusement
  // perdue de l'affichage.
  for (const issue of issues) visit(issue, 0, null);
  return out;
}

export function renderGroups(sink, { view, axis, holidays, load, users, collapsed, selectedIssueId, states = [], projectStatuses = [] }) {
  // Le badge affiche le vrai statut Linear (« In Review », « Backlog »…) ; sans
  // liste de statuts, repli sur le libellé générique à quatre valeurs.
  const stateNameOf = new Map(states.map((s) => [s.id, s.name]));
  const projectStatusOf = new Map((projectStatuses ?? []).map((s) => [s.id, s.name]));
  const blocked = new Set(view.conflicts.map((c) => c.issueId));
  const rowY = {};
  const colorOf = {};

  for (const group of view.groups) {
    const [teamLeft, teamRight] = rowPair('r tb');
    teamLeft.innerHTML = `<a href="#/team/${encodeURIComponent(group.team.key)}">${esc(group.team.name)}</a>
      <span class="pm">${esc(group.team.key)}</span>
      <button class="addb" type="button" data-action="add-project" data-team="${esc(group.team.id)}">Ajouter un projet</button>`;
    sink.push(teamLeft, teamRight, 30);

    const blocks = group.projects.map((p) => ({
      key: `${group.team.id}:${p.project.id}`, project: p.project, issues: p.issues,
    }));
    if (group.noProject.length) {
      blocks.push({
        key: `${group.team.id}:none`,
        project: { id: null, name: 'Sans projet', color: NO_PROJECT_COLOR, startDate: null, targetDate: null },
        issues: group.noProject,
      });
    }

    for (const block of blocks) {
      const blockTop = sink.top;
      const open = !collapsed.has(block.key);
      renderProjectRow(sink, block, open, axis, group.team.id, projectStatusOf.get(block.project.statusId));
      if (open) {
        for (const { issue, depth, parentId } of orderIssues(block.issues)) {
          colorOf[issue.id] = block.project.color;
          renderIssueRow(sink, issue, {
            color: block.project.color,
            status: issueStatus(issue, blocked),
            axis, holidays, load, users,
            stateName: stateNameOf.get(issue.stateId) ?? null,
            selected: issue.id === selectedIssueId,
            depth, parentId,
          });
          rowY[issue.id] = sink.top - 12;
        }
      }
      renderProjectMilestoneLines(sink.rightRows, block.project, axis, blockTop, sink.top - blockTop);
    }
  }
  const [addLeft, addRight] = rowPair('r tb add');
  addLeft.innerHTML = '<button class="addb" type="button" data-action="add-team">Ajouter une team</button>';
  sink.push(addLeft, addRight, 30);
  return { rowY, colorOf };
}

function renderProjectRow(sink, { key, project, issues }, open, axis, teamId, statusName = null) {
  const points = issues.reduce((s, i) => s + (i.estimate ?? 0), 0);
  const done = issues.filter((i) => i.status === 'done').reduce((s, i) => s + (i.estimate ?? 0), 0);
  const pct = points ? Math.round((done / points) * 100) : 0;
  const color = esc(project.color);
  const [left, right] = rowPair(`r p${open ? ' op' : ''}`);
  if (project.id) { left.dataset.openProject = project.id; right.dataset.openProject = project.id; }
  left.innerHTML = `<span class="tw" data-tog="${esc(key)}">${CARET}</span>
    <span class="sw" style="background:${color}"></span>
    <span class="pn" title="${project.id ? `Cliquer pour modifier ${esc(project.name)}` : esc(project.name)}">${esc(project.name)}</span>
    <span class="pbar" title="${pct} % des points terminés"><i style="width:${pct}%;background-color:${color}"></i></span>
    <span class="pm">${statusName ? `${esc(statusName)} · ` : ''}${issues.length} tâches · ${points} pts · ${pct} %</span>
    <button class="addb" type="button" data-action="add-task" data-team="${esc(teamId)}" data-project="${esc(project.id ?? '')}" title="Ajouter une tâche">+ Tâche</button>
    ${project.id ? `<button class="addb" type="button" data-action="add-milestone" data-project="${esc(project.id)}" title="Ajouter un jalon">+ Jalon</button>` : ''}`;
  if (project.startDate && project.targetDate) {
    const start = xOf(axis, project.startDate);
    const band = positioned('pband', start, Math.max(2, xOf(axis, project.targetDate) + axis.dayWidth - start));
    band.style.backgroundColor = project.color;
    right.appendChild(band);
  }
  renderProjectMilestones(right, project, axis);
  sink.push(left, right, 28);
}

function teamSummary(issue, info, users) {
  const people = issue.contributorIds.map((id) => ({
    user: users.find((u) => u.id === id),
    rate: info?.perPerson[id]?.ratePct ?? null,
  }));
  if (!people.length) return '<span class="ov">personne</span>';
  if (people.length > 3) {
    const rates = people.map((p) => p.rate ?? 0);
    return `<i>${people.length} pers.</i> · ${Math.min(...rates)}–${Math.max(...rates)} %`;
  }
  return people
    .map((p) => `<i>${esc(initials(p.user))}</i> <span class="${(p.rate ?? 0) > 100 ? 'ov' : ''}">${p.rate ?? '?'}%</span>`)
    .join(' · ');
}

// Construit (ou reconstruit, en pleine mise à jour live pendant un
// redimensionnement de bord — voir main.js) les barres, pointillés de
// week-end et poignées d'une issue dans le panneau de droite. Exportée pour
// être rejouée telle quelle pendant le glisser-déposer, plutôt que de
// dupliquer cette logique de découpage en tronçons ouvrés dans main.js.
export function renderIssueBar(right, issue, { color, status, axis, holidays }) {
  right.querySelectorAll('.bar, .gp, .rsz').forEach((el) => el.remove());
  const barColor = status === 'blocked' ? STATUS.blocked.color : color;
  const addGap = (left, width) => {
    if (width <= 0) return;
    const gap = positioned('gp', left, width);
    gap.style.backgroundColor = barColor;
    right.appendChild(gap);
  };

  const segments = barSegments(axis, issue.start, issue.end, holidays);
  segments.forEach((segment, k) => {
    const bar = positioned(`bar ${status === 'blocked' ? 'block' : issue.status}`, segment.left, segment.width);
    bar.style.backgroundColor = barColor;
    bar.dataset.open = issue.id;
    right.appendChild(bar);
    const next = segments[k + 1];
    if (next) addGap(segment.left + segment.width, next.left - (segment.left + segment.width));
  });
  // Une tâche qui commence ou finit un jour chômé n'a aucun tronçon travaillé
  // à cet endroit : barSegments ne couvre que les jours ouvrés, donc ces
  // extrémités n'étaient couvertes par aucun élément (ni barre ni pointillé),
  // pas juste transparentes — l'extrémité disparaissait complètement.
  const startX = xOf(axis, issue.start);
  const endX = xOf(axis, issue.end) + axis.dayWidth;
  if (segments.length) {
    const first = segments[0];
    const last = segments[segments.length - 1];
    addGap(startX, first.left - startX);
    addGap(last.left + last.width, endX - (last.left + last.width));
  } else {
    addGap(startX, endX - startX);
  }

  // Poignées de redimensionnement aux deux vraies extrémités de l'issue
  // (pas à chaque bout de segment coupé par un week-end) : glisser l'une
  // d'elles ne change que cette date-là (pas de cascade côté début ; côté
  // fin, les dépendantes en conflit sont réglées après coup).
  const handleLeft = positioned('rsz rsz-l', startX - 3, 6);
  handleLeft.dataset.resize = issue.id;
  handleLeft.dataset.edge = 'start';
  right.appendChild(handleLeft);
  const handleRight = positioned('rsz rsz-r', endX - 3, 6);
  handleRight.dataset.resize = issue.id;
  handleRight.dataset.edge = 'end';
  right.appendChild(handleRight);
}

function renderIssueRow(sink, issue, { color, status, axis, holidays, load, users, stateName = null, selected, depth = 0, parentId = null }) {
  const [left, right] = rowPair(`r tk${issue.status === 'canceled' ? ' cx' : ''}${selected ? ' sel' : ''}${depth > 0 ? ' sub' : ''}`);
  left.dataset.t = issue.id;
  right.dataset.t = issue.id;
  // Toute la ligne ouvre le panneau de l'issue, pas seulement le badge
  // équipe : le data-open le plus proche l'emporte (closest), donc un
  // élément interne avec son propre data-open (ex. la barre) prime toujours.
  left.dataset.open = issue.id;
  right.dataset.open = issue.id;
  if (parentId) {
    // Contour de sous-issue : cliquer la zone vide de la ligne ouvre l'issue
    // parente ; les éléments internes (badge équipe, barre) gardent leur
    // propre data-open vers la sous-issue elle-même (le plus proche l'emporte).
    left.dataset.open = parentId;
    right.dataset.open = parentId;
  }
  const info = load.issues[issue.id];
  const warn = issue.unresolvedMentions.length > 0 || issue.contributorsSource === 'none';
  const noEstimate = issue.estimate === null;

  // La couleur reste celle du type de statut (ou rouge si conflit de
  // dépendance) ; le texte est le nom réel du statut dans Linear.
  const pillLabel = stateName ?? STATUS[status].label;
  const pillTitle = status === 'blocked' ? `${pillLabel}, bloquée par un conflit de dépendance` : pillLabel;
  left.innerHTML = `<span class="pill" style="background-color:${STATUS[status].color}" title="${esc(pillTitle)}">${esc(pillLabel)}</span>
    <span class="prio p${issue.priority ?? 0}" title="Priorité : ${priorityLabel(issue.priority)}">${priorityIcon(issue.priority)}</span>
    <span class="id"${depth > 0 ? ` style="padding-left:${depth * 14}px"` : ''}>${esc(issue.identifier)}</span>
    <span class="nmw" title="${esc(issue.title)}">${esc(issue.title)}</span>
    <span class="flag" title="${warn ? 'Contributeurs à vérifier' : ''}">${warn ? '!' : ''}</span>
    <span class="tm" data-open="${esc(issue.id)}" title="Répartition">${teamSummary(issue, info, users)}</span>
    <span class="pts${noEstimate ? ' none' : ''}" title="${noEstimate ? 'Sans estimation' : 'Points'}">${noEstimate ? '?' : issue.estimate}</span>
    <span class="dt">${shortDay(issue.start)}</span><span class="dt">${shortDay(issue.end)}</span>`;

  renderIssueBar(right, issue, { color, status, axis, holidays });

  const label = document.createElement('div');
  label.className = 'bl';
  const barEnd = xOf(axis, issue.end) + axis.dayWidth;
  if (barEnd > axis.width - 70) label.style.right = px(axis.width - xOf(axis, issue.start) + 5);
  else label.style.left = px(barEnd + 5);
  label.textContent = `${issue.status === 'done' ? '✓ ' : ''}${info?.days.length ?? 0} j · ${Math.round(info?.hours ?? 0)} h`;
  right.appendChild(label);

  sink.push(left, right, 24);
}

export function renderDependencies(svg, { rowY, colorOf, issues, conflicts, axis, height }) {
  svg.setAttribute('width', axis.width);
  svg.setAttribute('height', height);
  const conflicting = new Set(conflicts.map((c) => `${c.issueId}|${c.blockerId}`));
  const colors = [...new Set(Object.values(colorOf)), STATUS.blocked.color];
  svg.innerHTML = `<defs>${colors.map((c, i) => `<marker id="mk${i}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${esc(c)}"/></marker>`).join('')}</defs>`;

  const byId = new Map(issues.map((i) => [i.id, i]));
  for (const issue of issues) {
    for (const blockerId of issue.blockedBy) {
      if (rowY[issue.id] === undefined || rowY[blockerId] === undefined) continue;
      const blocker = byId.get(blockerId);
      const conflict = conflicting.has(`${issue.id}|${blockerId}`);
      const color = conflict ? STATUS.blocked.color : colorOf[issue.id];
      const x1 = xOf(axis, blocker.end) + axis.dayWidth;
      const y1 = rowY[blockerId];
      const x2 = xOf(axis, issue.start);
      const y2 = rowY[issue.id];
      const mid = (y1 + y2) / 2;
      const points = x2 >= x1 + 9
        ? `${x1},${y1} ${x1 + 5},${y1} ${x1 + 5},${y2} ${x2 - 4},${y2}`
        : `${x1},${y1} ${x1 + 5},${y1} ${x1 + 5},${mid} ${x2 - 10},${mid} ${x2 - 10},${y2} ${x2 - 4},${y2}`;
      const line = document.createElementNS(SVG_NS, 'polyline');
      line.setAttribute('points', points);
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', conflict ? '1.4' : '1');
      line.setAttribute('opacity', conflict ? '.9' : '.66');
      if (conflict) line.setAttribute('stroke-dasharray', '3 2');
      line.setAttribute('marker-end', `url(#mk${colors.indexOf(color)})`);
      line.dataset.from = blockerId;
      line.dataset.to = issue.id;
      svg.appendChild(line);
    }
  }
}
