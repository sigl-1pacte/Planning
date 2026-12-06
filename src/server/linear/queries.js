import { gql } from './client.js';

const PAGE_SIZE = 25;
const PAGE_INFO = 'pageInfo { hasNextPage endCursor }';

const TEAMS = `query Teams($after: String) {
  teams(first: ${PAGE_SIZE}, after: $after) { nodes { id key name members(first: 100) { nodes { id } } } ${PAGE_INFO} }
}`;

const USERS = `query Users($after: String) {
  users(first: ${PAGE_SIZE}, after: $after) { nodes { id name displayName email active url } ${PAGE_INFO} }
}`;

const PROJECTS = `query Projects($after: String) {
  projects(first: ${PAGE_SIZE}, after: $after) {
    nodes {
      id name color startDate targetDate
      status { id }
      teams { nodes { id } }
      projectMilestones { nodes { id name targetDate } }
    }
    ${PAGE_INFO}
  }
}`;

// Statuts de projet (Backlog, Planned, In Progress…) : propres à
// l'organisation, distincts des états de workflow des tâches.
const PROJECT_STATUSES = `query ProjectStatuses($after: String) {
  projectStatuses(first: 50, after: $after) {
    nodes { id name type color position }
    ${PAGE_INFO}
  }
}`;

const WORKFLOW_STATES = `query WorkflowStates($after: String) {
  workflowStates(first: 100, after: $after) {
    nodes { id name type position team { id } }
    ${PAGE_INFO}
  }
}`;

const ISSUES = `query Issues($after: String, $filter: IssueFilter) {
  issues(first: ${PAGE_SIZE}, after: $after, filter: $filter, orderBy: updatedAt) {
    nodes {
      id identifier url title description estimate priority dueDate updatedAt archivedAt
      state { id type }
      assignee { id }
      team { id }
      project { id }
      parent { id }
      relations { nodes { type relatedIssue { id } } }
      inverseRelations { nodes { type issue { id } } }
    }
    ${PAGE_INFO}
  }
}`;

const VIEWER = 'query Viewer { viewer { id name email } }';

const DIAGNOSTIC_ISSUES = `query DiagnosticIssues($first: Int!) {
  issues(first: $first, orderBy: updatedAt) {
    nodes {
      id identifier title description estimate dueDate updatedAt archivedAt
      state { type }
      assignee { id }
      team { id }
      project { id }
      relations { nodes { type relatedIssue { id } } }
      inverseRelations { nodes { type issue { id } } }
    }
  }
}`;

export const QUERIES = [TEAMS, USERS, PROJECTS, PROJECT_STATUSES, WORKFLOW_STATES, ISSUES, VIEWER, DIAGNOSTIC_ISSUES];

export async function paginate(key, query, field, variables, opts) {
  const nodes = [];
  let after = null;
  do {
    const data = await gql(key, query, { ...variables, after }, opts);
    const connection = data[field];
    nodes.push(...connection.nodes);
    after = connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor : null;
  } while (after);
  return nodes;
}

export async function fetchViewer(key, opts) {
  return (await gql(key, VIEWER, {}, opts)).viewer;
}

export async function fetchWorkspace(key, opts) {
  const teams = await paginate(key, TEAMS, 'teams', {}, opts);
  const users = await paginate(key, USERS, 'users', {}, opts);
  const projects = await paginate(key, PROJECTS, 'projects', {}, opts);
  const projectStatuses = await paginate(key, PROJECT_STATUSES, 'projectStatuses', {}, opts);
  const workflowStates = await paginate(key, WORKFLOW_STATES, 'workflowStates', {}, opts);
  const issues = await paginate(key, ISSUES, 'issues', { filter: null }, opts);
  return { teams, users, projects, projectStatuses, workflowStates, issues };
}

export function fetchIssuesSince(key, sinceIso, opts) {
  return paginate(key, ISSUES, 'issues', { filter: { updatedAt: { gt: sinceIso } } }, opts);
}

export async function fetchDiagnosticSample(key, limit, opts) {
  const users = await paginate(key, USERS, 'users', {}, opts);
  const data = await gql(key, DIAGNOSTIC_ISSUES, { first: limit }, opts);
  return { users, issues: data.issues.nodes };
}
