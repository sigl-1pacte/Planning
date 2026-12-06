// src/ui/app.js
import { buildView, rangeFor } from './view.js';
import { computeLoad, unassignedLoad, unstaffedIssues } from '../shared/load.js';
import { daysBetween } from '../shared/calendar.js';
import { createAxis, dayWidthFor } from './render/layout.js';
import {
  createRowSink, renderAxis, renderGrid, renderGroups, renderDependencies,
} from './render/board.js';
import { renderLoadRows } from './render/loadRows.js';
import { buildChartSvg } from './render/loadChart.js';
import { summarize, renderFacts, renderPeopleTable, renderProjectsTable, renderLegend } from './render/tables.js';
import { renderUnplannedTab } from './render/unplannedTab.js';
import { renderOrgChart } from './render/orgChart.js';
import { renderKanban } from './render/kanban.js';
import { renderFilterBar } from './render/filterBar.js';
import { issueFilter } from '../shared/filters.js';
import { esc, longDay, shortDay } from './render/format.js';
import { scopedConflicts } from './conflictResolution.js';
import { routeHash } from './router.js';

const zoomButton = (prefs, zoom, label) => `<button type="button" data-zoom="${zoom}" class="${prefs.zoom === zoom ? 'on' : ''}">${label}</button>`;

// Tâches sans contributeur qui ont commencé ou vont commencer : chaque
// identifiant ouvre la tâche pour y ajouter quelqu'un.
const UNSTAFFED_SHOWN = 12;
function unstaffedBanner(list, team) {
  const link = ({ issue }) => `<a class="lk" data-open="${esc(issue.id)}" title="${esc(issue.title)}, début le ${shortDay(issue.start)}">${esc(issue.identifier)}</a>`;
  const group = (label, items) => {
    if (!items.length) return '';
    const shown = items.slice(0, UNSTAFFED_SHOWN);
    const more = items.length - shown.length;
    return ` ${label} : ${shown.map(link).join(', ')}${more > 0 ? ` et ${more} autre${more > 1 ? 's' : ''}` : ''}.`;
  };
  const n = list.length;
  return `<div class="banner"><b>${n} tâche${n > 1 ? 's' : ''} sans contributeur${team ? ` pour ${esc(team.name)}` : ''}.</b>${group('Devraient être en cours', list.filter((u) => u.started))}${group('Commencent d\'ici 7 jours', list.filter((u) => !u.started))}</div>`;
}

export function renderLoadError(root, message) {
  root.innerHTML = `<section class="sheet"><div class="banner err">${esc(message)}</div><p class="note">Nouvelle tentative automatique toutes les 30 secondes.</p></section>`;
}

// `filters` : filtre et vues de la barre de filtres (voir filterBar.js), sur
// la frise et le kanban seulement.
export function renderApp(root, { state, route, prefs, selectedIssueId, today, viewportWidth, onPlan, keepRail = false, kanbanExpanded, filters = null }) {
  const { snapshot, planning } = state;
  const domain = snapshot.domain;
  const kanban = route.tab === 'kanban';
  const hasSwitch = !route.tab || kanban;
  const filter = hasSwitch && filters ? issueFilter(filters.filter, { me: filters.me, today }) : null;
  const view = buildView(domain, { route, showCanceled: prefs.showCanceled, filter });
  // Période de toute la vue, filtre ou pas : filtrer ne déplace pas la frise.
  const range = rangeFor(domain, filter ? buildView(domain, { route, showCanceled: prefs.showCanceled }) : view, today);
  const days = daysBetween(range.from, range.to) + 1;
  const axis = createAxis(range, dayWidthFor(prefs.zoom, { viewportWidth, days, customWidth: prefs.dayWidth }));
  const load = computeLoad(domain, planning, { range, teamId: view.teamId });
  const holidays = new Set(planning.holidays.map((h) => h.day));
  const team = view.teamId ? domain.teams.find((t) => t.id === view.teamId) : null;
  // Frise ou kanban : le même périmètre (globale ou une team) sous deux
  // formes. Depuis le kanban, les onglets des teams y restent.
  const scopeHash = (teamKey, tab = kanban ? 'kanban' : null) => routeHash({ view: teamKey ? 'team' : 'global', teamKey, tab });

  const banners = [];
  if (snapshot.stale) {
    banners.push(`<div class="banner">Linear n'a pas pu être interrogé (${esc(snapshot.lastError)}) : données du ${esc(new Date(snapshot.fetchedAt).toLocaleString('fr-FR'))}.</div>`);
  }
  if (state.error) banners.push(`<div class="banner err">${esc(state.error)}</div>`);
  if (view.notFound) banners.push(`<div class="banner err">Team « ${esc(route.teamKey)} » introuvable dans le workspace.</div>`);
  if (view.cycles.length) {
    const ident = (id) => domain.issues.find((i) => i.id === id)?.identifier ?? id;
    banners.push(`<div class="banner">Dépendances circulaires : ${view.cycles.map((c) => esc([...c, c[0]].map(ident).join(' → '))).join(' ; ')}</div>`);
  } else {
    const conflicts = scopedConflicts(domain, view.teamId);
    if (conflicts.length) {
      banners.push(`<div class="banner act"><span>${conflicts.length} conflit${conflicts.length > 1 ? 's' : ''} de dépendances${team ? ` pour ${esc(team.name)}` : ''} : une dépendante démarre avant la fin de sa bloqueuse (terminées et annulées exclues).</span>
        <button class="btn" type="button" data-action="resolve-conflicts">Résoudre automatiquement</button></div>`);
    }
  }
  const unstaffed = unstaffedIssues(domain, { today, teamId: view.teamId });
  if (unstaffed.length) banners.push(unstaffedBanner(unstaffed, team));

  const railHtml = `
    <div class="rail"><div class="in">
      <img class="logo" src="/logo-96.png" alt="1pacte" width="44" height="44">
      <div><h1>1PACTE Planning Dashboard · ${esc(team ? team.name : 'toutes les teams')}</h1>
        <div class="sb">${longDay(axis.from)} → ${longDay(axis.to)}</div></div>
      <nav class="nav">
        <a href="${scopeHash(null)}" class="${route.view === 'global' && hasSwitch ? 'on' : ''}">Vue globale</a>
        ${domain.teams.map((t) => `<a href="${esc(scopeHash(t.key))}" class="${team?.id === t.id && hasSwitch ? 'on' : ''}">${esc(t.key)}</a>`).join('')}
        <a href="#/unplanned" class="${route.tab === 'unplanned' ? 'on' : ''}">Non planifiées (${domain.issues.filter((i) => !i.start).length})</a>
        <a href="#/org" class="${route.tab === 'org' ? 'on' : ''}">Organisation</a>
      </nav>
      <nav class="vsw" aria-label="Affichage"${hasSwitch ? '' : ' hidden'}>
        <a href="${esc(scopeHash(route.teamKey, null))}" class="${kanban ? '' : 'on'}">Frise</a><a href="${esc(scopeHash(route.teamKey, 'kanban'))}" class="${kanban ? 'on' : ''}">Kanban</a>
      </nav>
      <div class="tools">
        <div class="zoom"${route.tab === 'org' || kanban ? ' hidden' : ''}>
          ${zoomButton(prefs, 'all', 'Tout')}${zoomButton(prefs, 'quarter', 'Trimestre')}${zoomButton(prefs, 'month', 'Mois')}
          <input type="range" data-zoom-range min="2" max="60" step="1" value="${Math.round(axis.dayWidth)}" aria-label="Largeur d'un jour">
        </div>
        <button class="btn accent" type="button" data-action="load-chart">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 13.5V2M2 13.5h12"/><path d="M4.5 11 8 7l2 2 3.5-4"/></svg>
          Recommandations</button>
        <button class="btn" type="button" data-action="refresh">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M13 8a5 5 0 1 1-1.6-3.66"/><path d="M13 2.5V6h-3.5"/></svg>
          Actualiser</button>
        <button class="btn icon" type="button" data-action="theme" aria-label="Basculer entre thème clair et sombre" title="Thème clair / sombre">
          <svg class="theme-moon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8z"/></svg>
          <svg class="theme-sun" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="2.8"/><path d="M8 1.5v1.6M8 12.9v1.6M14.5 8h-1.6M3.1 8H1.5M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1M12.6 12.6l-1.1-1.1M4.5 4.5 3.4 3.4"/></svg>
        </button>
        <button class="btn" type="button" data-action="settings">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.2"/><path d="M8 1.6v1.7M8 12.7v1.7M14.4 8h-1.7M3.3 8H1.6M12.4 3.6l-1.2 1.2M4.8 11.2l-1.2 1.2M12.4 12.4l-1.2-1.2M4.8 4.8 3.6 3.6"/></svg>
          Réglages</button>
        <details class="mdx">
          <summary class="btn" title="Exporter la vue en Markdown">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 1.8H4.2a1 1 0 0 0-1 1v10.4a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V5.1z"/><path d="M9.5 1.8v3.3h3.3M5.6 8.5h4.8M5.6 11h3.2"/></svg>
            Markdown</summary>
          <div class="mdx-menu">
            <button class="btn ghost" type="button" data-action="md-download">Télécharger le fichier .md</button>
            <button class="btn ghost" type="button" data-action="md-copy">Copier dans le presse-papiers</button>
          </div>
        </details>
        <button class="btn" type="button" data-action="png" title="Télécharger la vue en image PNG, frise déroulée">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><circle cx="5.8" cy="6.2" r="1.2"/><path d="m2.5 12 3.8-3.6 2.6 2.4 2-1.8 2.6 2.4"/></svg>
          PNG</button>
        <button class="btn pri" type="button" data-action="print">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6V2h7v4M4.5 12.5h7V9h-7z"/><rect x="2" y="6" width="12" height="5.5" rx="1"/></svg>
          Imprimer / PDF</button>
      </div>
    </div></div>
`;
  const sheetHtml = `
    <section class="sheet">
      <div class="hd">
        <div><h2>${route.tab === 'org' ? 'Organisation des teams' : kanban ? 'Kanban des tâches' : 'Planning, dépendances et charge prévisionnelle'}</h2>
          <div class="s cd">Données Linear du ${esc(new Date(snapshot.fetchedAt).toLocaleString('fr-FR'))}</div></div>
        <div class="facts"></div>
      </div>
      ${banners.join('')}
      <div class="fb" data-fb hidden></div>
      <div class="board">
        <div class="pl">
          <div class="ax"><span>Statut · tâche · équipe</span><span style="margin-left:auto">pts · début · fin</span></div>
          <div data-left></div>
        </div>
        <div class="pr"><div class="canvas" style="width:${axis.width}px">
          <div class="ax" data-axis></div>
          <div class="rows" data-right><div class="gr" data-grid></div><svg class="dep" data-deps></svg></div>
        </div></div>
      </div>
      <div class="lg"></div>
      <section class="unp"></section>
      <section class="org" hidden></section>
      <section class="kb" hidden></section>
      <div class="cols page-slide">
        <div class="blk"><h3>Répartition par personne</h3><div class="tbl"><table>
          <thead><tr><th>Personne</th><th class="r">Points</th><th class="r">Heures</th><th class="r">Sem. actives</th><th class="r">Heures / sem.</th><th class="r">Taux moyen</th><th class="r">Pic</th></tr></thead>
          <tbody data-people></tbody></table></div></div>
        <div class="blk"><h3>Projets, avancement et jalons</h3><div class="tbl"><table>
          <thead><tr><th>Projet</th><th>Période</th><th class="r">Tâches</th><th class="r">Points</th><th class="r">Heures</th><th class="r">Terminé</th><th>Jalons</th></tr></thead>
          <tbody data-projects></tbody></table></div></div>
      </div>
      <section class="slide-chart print-only">
        <h2>Charge vs disponibilité · ${esc(team ? team.name : 'toutes les teams')}</h2>
        ${buildChartSvg(load, view.people, planning.settings.loadCeilingPct) || ''}
      </section>
      <div class="ft"><span>Planning connecté à Linear · lecture et écriture</span><span>Édition du ${longDay(today)}</span></div>
    </section>`;
  // Zoom en direct (curseur en cours de glissement) : seule la feuille est
  // redessinée ; le bandeau, et donc le curseur que l'on tient, reste en
  // place — le remplacer interromprait le glissement.
  const keptRail = keepRail ? root.querySelector(':scope > .rail') : null;
  if (keptRail && root.querySelector(':scope > .sheet')) {
    root.querySelector(':scope > .sheet').outerHTML = sheetHtml;
    keptRail.querySelector('.sb').textContent = `${longDay(axis.from)} → ${longDay(axis.to)}`;
    for (const button of keptRail.querySelectorAll('[data-zoom]')) button.classList.toggle('on', button.dataset.zoom === prefs.zoom);
  } else {
    root.innerHTML = railHtml + sheetHtml;
  }

  if (hasSwitch && filters && !view.notFound) {
    const bar = root.querySelector('[data-fb]');
    bar.hidden = false;
    const matches = filter
      ? domain.issues.filter((i) => (!view.teamId || i.teamId === view.teamId) && (prefs.showCanceled || i.status !== 'canceled') && filter(i)).length
      : null;
    renderFilterBar(bar, { domain, teamId: view.teamId, ...filters, matches });
  }

  if (route.tab === 'org') {
    for (const sel of ['.board', '.cols', '.lg', '.unp', '.slide-chart']) root.querySelector(sel).hidden = true;
    root.querySelector('.org').hidden = false;
    renderOrgChart(root.querySelector('.org'), { domain, planning });
    return { view, axis, load };
  }

  if (kanban) {
    for (const sel of ['.board', '.cols', '.lg', '.slide-chart']) root.querySelector(sel).hidden = true;
    root.querySelector('.kb').hidden = false;
    renderKanban(root.querySelector('.kb'), {
      domain, teamId: view.teamId, showCanceled: prefs.showCanceled, conflicts: view.conflicts, selectedIssueId, today, expanded: kanbanExpanded, filter,
    });
    return { view, axis, load };
  }

  if (route.tab === 'unplanned') {
    root.querySelector('.board').hidden = true;
    root.querySelector('.cols').hidden = true;
    root.querySelector('.unp').hidden = false;
    renderUnplannedTab(root.querySelector('.unp'), {
      issues: view.unplanned, teams: domain.teams, onPlan,
    });
    return { view, axis, load };
  }

  const left = root.querySelector('[data-left]');
  const right = root.querySelector('[data-right]');
  const sink = createRowSink(left, right);
  const { rowY, colorOf } = renderGroups(sink, {
    view, axis, holidays, load, users: domain.users, collapsed: prefs.collapsed, selectedIssueId,
    states: domain.workflowStates, projectStatuses: domain.projectStatuses,
  });
  // Bande de charge seulement : les tâches sans personne y sont réparties
  // entre les membres de leur team, qui y ont donc une ligne même sans autre
  // tâche.
  const unassigned = unassignedLoad(domain, planning, { teamId: view.teamId });
  const loadPeople = [...view.people, ...domain.users.filter((u) => unassigned[u.id] && !view.people.includes(u))]
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  renderLoadRows(sink, {
    people: loadPeople, load, planning, axis, users: domain.users, teamScoped: Boolean(view.teamId), mode: prefs.loadMode, unassigned,
  });
  renderGrid(root.querySelector('[data-grid]'), axis, holidays, today, sink.top);
  renderDependencies(root.querySelector('[data-deps]'), { rowY, colorOf, issues: domain.issues, conflicts: view.conflicts, axis, height: sink.top });
  renderAxis(root.querySelector('[data-axis]'), axis, today);

  const summaryContext = { view, load, planning, domain };
  renderFacts(root.querySelector('.facts'), summarize(summaryContext));
  renderLegend(root.querySelector('.lg'), summaryContext);
  renderPeopleTable(root.querySelector('[data-people]'), summaryContext);
  renderProjectsTable(root.querySelector('[data-projects]'), summaryContext);

  return { view, axis, load };
}
