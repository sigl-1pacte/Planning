const conn = (nodes = []) => ({ nodes });

function issue(over) {
  return {
    description: null, estimate: null, dueDate: null, updatedAt: '2026-09-10T08:00:00.000Z',
    archivedAt: null, state: { id: 'st-iot-unstarted', type: 'unstarted' }, assignee: null, project: null, parent: null,
    relations: conn(), inverseRelations: conn(),
    ...over,
  };
}

export function rawWorkspace() {
  return {
    teams: [
      { id: 't-iot', key: 'IOT', name: 'IoT', members: conn([{ id: 'u-sacha' }, { id: 'u-louis' }]) },
      { id: 't-web', key: 'WEB', name: 'Web', members: conn([{ id: 'u-louis' }]) },
    ],
    users: [
      { id: 'u-sacha', name: 'Sacha', displayName: 'sacha', email: 'sacha@ex.fr', active: true, url: 'https://linear.app/1pacte/profiles/sacha' },
      { id: 'u-louis', name: 'Louis', displayName: 'louis', email: 'louis@ex.fr', active: true, url: 'https://linear.app/1pacte/profiles/louis' },
    ],
    projects: [
      {
        id: 'p-poc1', name: 'Réalisation POC v1', color: '#0D7278',
        startDate: '2026-09-16', targetDate: '2026-11-05', status: { id: 'ps-started' },
        teams: conn([{ id: 't-iot' }]),
        projectMilestones: conn([{ id: 'm-1', name: 'Objet construit', targetDate: '2026-11-05' }]),
      },
    ],
    projectStatuses: [
      { id: 'ps-started', name: 'In Progress', type: 'started', color: '#f2c94c', position: 2 },
      { id: 'ps-backlog', name: 'Backlog', type: 'backlog', color: '#bec2c8', position: 0 },
      { id: 'ps-completed', name: 'Completed', type: 'completed', color: '#5e6ad2', position: 3 },
    ],
    workflowStates: [
      { id: 'st-iot-unstarted', name: 'Todo', type: 'unstarted', position: 1, team: { id: 't-iot' } },
      { id: 'st-iot-started', name: 'In Progress', type: 'started', position: 2, team: { id: 't-iot' } },
      { id: 'st-iot-completed', name: 'Done', type: 'completed', position: 3, team: { id: 't-iot' } },
      { id: 'st-iot-canceled', name: 'Canceled', type: 'canceled', position: 4, team: { id: 't-iot' } },
      { id: 'st-web-unstarted', name: 'Todo', type: 'unstarted', position: 1, team: { id: 't-web' } },
      { id: 'st-web-completed', name: 'Done', type: 'completed', position: 2, team: { id: 't-web' } },
    ],
    issues: [
      issue({
        id: 'i-11', identifier: 'IOT-11', url: 'https://linear.app/1pacte/issue/IOT-11/conception', title: 'Conception', team: { id: 't-iot' }, project: { id: 'p-poc1' },
        description: 'Starting date: 16/09/2026\nContributors: @sacha @louis', dueDate: '2026-09-25', estimate: 8, priority: 2,
        state: { id: 'st-iot-started', type: 'started' }, assignee: { id: 'u-sacha' },
        relations: conn([{ type: 'blocks', relatedIssue: { id: 'i-12' } }]),
      }),
      issue({
        id: 'i-12', identifier: 'IOT-12', title: 'Software', team: { id: 't-iot' }, project: { id: 'p-poc1' },
        description: 'Starting date: 28/09/2026', dueDate: '2026-10-09', estimate: 5,
        assignee: { id: 'u-louis' }, parent: { id: 'i-11' },
        inverseRelations: conn([{ type: 'blocks', issue: { id: 'i-11' } }]),
      }),
      issue({
        id: 'i-13', identifier: 'IOT-13', title: 'Sans date', team: { id: 't-iot' }, project: { id: 'p-poc1' },
        description: 'Pas encore planifiée', estimate: 3,
      }),
      issue({
        id: 'i-20', identifier: 'WEB-1', title: 'Hors projet', team: { id: 't-web' },
        description: 'Starting date: 21/09/2026', dueDate: '2026-09-22',
        state: { id: 'st-web-completed', type: 'completed' },
        relations: conn([{ type: 'related', relatedIssue: { id: 'i-11' } }]),
      }),
    ],
  };
}
