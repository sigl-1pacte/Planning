import { parseStartingDate, parseContributors, parseRealPoints } from './parsing.js';

const STATUS = {
  triage: 'todo', backlog: 'todo', unstarted: 'todo',
  started: 'doing', completed: 'done', canceled: 'canceled',
};

const isoDay = (v) => (v ? String(v).slice(0, 10) : null);
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function mapWorkspace(raw) {
  const users = raw.users
    .map((u) => ({ id: u.id, name: u.name, displayName: u.displayName ?? null, email: u.email, active: u.active, url: u.url }))
    .sort(byId);
  const teams = raw.teams.map((t) => ({
    id: t.id, key: t.key, name: t.name, memberIds: (t.members?.nodes ?? []).map((m) => m.id).sort(),
  })).sort(byId);
  const workflowStates = raw.workflowStates
    .map((s) => ({ id: s.id, name: s.name, type: s.type, position: s.position, teamId: s.team.id }))
    .sort((a, b) => a.teamId.localeCompare(b.teamId) || a.position - b.position);
  const projects = raw.projects.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color ?? '#6A6F76',
    startDate: isoDay(p.startDate),
    targetDate: isoDay(p.targetDate),
    statusId: p.status?.id ?? null,
    teamIds: p.teams.nodes.map((t) => t.id).sort(),
    milestones: p.projectMilestones.nodes
      .map((m) => ({ id: m.id, name: m.name, date: isoDay(m.targetDate) }))
      .sort(byId),
  })).sort(byId);
  const projectStatuses = (raw.projectStatuses ?? [])
    .map((s) => ({ id: s.id, name: s.name, type: s.type, color: s.color, position: s.position }))
    .sort((a, b) => a.position - b.position);

  const known = new Set(raw.issues.map((i) => i.id));
  const blockers = new Map();
  const addBlock = (blocked, blocker) => {
    if (!known.has(blocked) || !known.has(blocker)) return;
    if (!blockers.has(blocked)) blockers.set(blocked, new Set());
    blockers.get(blocked).add(blocker);
  };
  for (const i of raw.issues) {
    for (const r of i.relations.nodes) if (r.type === 'blocks') addBlock(r.relatedIssue.id, i.id);
    for (const r of i.inverseRelations.nodes) if (r.type === 'blocks') addBlock(i.id, r.issue.id);
  }

  const issues = raw.issues
    .map((i) => mapIssue(i, users, [...(blockers.get(i.id) ?? [])].sort()))
    .sort(byId);

  return { teams, users, projects, projectStatuses, workflowStates, issues };
}

// Exportée pour l'aperçu local des écritures (src/ui/optimistic.js) : une
// tâche modifiée dans le navigateur est relue exactement comme depuis Linear.
export function mapIssue(i, users, blockedBy) {
  const start = parseStartingDate(i.description);
  const end = isoDay(i.dueDate);
  let unplannedReason = null;
  if (!start.ok) unplannedReason = start.reason;
  else if (!end) unplannedReason = 'Aucune date d\'échéance (Due date)';
  else if (end < start.date) unplannedReason = `Échéance ${end} antérieure au début ${start.date}`;
  const planned = unplannedReason === null;

  const contrib = parseContributors(i.description, users);
  let contributorIds = [];
  let contributorsSource = 'none';
  if (contrib.userIds.length) {
    contributorIds = contrib.userIds;
    contributorsSource = 'description';
  } else if (contrib.nobody) {
    contributorsSource = 'nobody';
  } else if (i.assignee) {
    contributorIds = [i.assignee.id];
    contributorsSource = 'assignee';
  }

  return {
    id: i.id,
    identifier: i.identifier,
    // Lien direct vers la tâche dans Linear (bouton « Ouvrir dans Linear »).
    url: i.url ?? null,
    title: i.title,
    teamId: i.team.id,
    projectId: i.project?.id ?? null,
    parentId: i.parent?.id ?? null,
    estimate: i.estimate ?? null,
    // Priorité Linear : 0 aucune, 1 urgente, 2 haute, 3 moyenne, 4 basse.
    priority: i.priority ?? 0,
    realPoints: parseRealPoints(i.description),
    status: STATUS[i.state.type] ?? 'todo',
    stateId: i.state.id,
    assigneeId: i.assignee?.id ?? null,
    start: planned ? start.date : null,
    end: planned ? end : null,
    unplannedReason,
    // Dates lues telles quelles dans Linear, même quand la tâche n'est pas
    // planifiée (start/end restent null dans ce cas) : sert à préremplir les
    // champs — une échéance déjà posée dans Linear ne doit pas disparaître.
    startDate: start.ok ? start.date : null,
    dueDate: end,
    contributorIds,
    contributorsSource,
    unresolvedMentions: contrib.unresolved,
    blockedBy,
    updatedAt: i.updatedAt,
    // Conservée pour les écritures qui réécrivent la description (cascade de
    // replanification) : sans elle, remplacer la ligne « Starting date »
    // effacerait le reste de la description, Contributors compris.
    rawDescription: i.description ?? null,
  };
}
