import { recordRouteStart, recordRouteEnd } from './replay.mjs';

export function routeFromTown(routes, routeId, town) {
  const route = routes.get(routeId);
  return route?.from === town && route.points?.length >= 2 ? route : null;
}

export function startRoute({ towns }, state, agent, route) {
  const routeId = route.id;
  agent.routeId = routeId;
  agent.waypoint = 1;
  agent.x = route.points[0][0] / 100;
  agent.y = route.points[0][1] / 100 - 10;
  recordRouteStart(state, agent === state.criminal ? 3 : state.detectives.indexOf(agent), routeId, agent, towns);
}

export function advanceRoute({ routes, towns }, state, agent) {
  if (!agent.routeId) return false;
  const route = routes.get(agent.routeId);
  if (!route) { agent.routeId = 0; return true; }
  let allowance = route.speed / 100;
  while (allowance > 0 && agent.routeId) {
    const point = route.points[agent.waypoint];
    if (!point) {
      agent.routeId = 0;
      agent.town = route.to;
      agent.waypoint = 0;
      const destination = towns.get(route.to);
      agent.x = destination.x; agent.y = destination.y;
      recordRouteEnd(state, agent === state.criminal ? 3 : state.detectives.indexOf(agent), agent, towns);
      return true;
    }
    const targetX = point[0] / 100;
    const targetY = point[1] / 100 - 10;
    const distance = Math.hypot(targetX - agent.x, targetY - agent.y);
    if (distance <= allowance) {
      agent.x = targetX; agent.y = targetY; agent.waypoint++; allowance -= distance;
    } else {
      agent.x += (targetX - agent.x) * allowance / distance;
      agent.y += (targetY - agent.y) * allowance / distance;
      allowance = 0;
    }
  }
  return false;
}

export function selectEscapeRoute({ routes, possible }, state) {
  const from = state.criminal.town;
  const outgoing = town => (possible[town - 1] || []).map(id => routes.get(id))
    .filter(route => route && route.from === town && route.mode !== state.blockedMode && route.points.length >= 2);
  const choices = outgoing(from);
  if (!choices.length) return null;
  const byDestination = new Map();
  const modePenalty = movement => movement.mode === 3 || movement.mode === 5 ? 10 : 0;
  for (const route of choices) {
    const current = byDestination.get(route.to);
    if (!current || modePenalty(route) < modePenalty(current)) byDestination.set(route.to, route);
  }
  const history = state.criminalHistory ??= [from];
  const visitCounts = new Map();
  for (const town of history) visitCounts.set(town, (visitCounts.get(town) || 0) + 1);
  const score = route => {
    const occupied = state.detectives.filter(agent => !agent.routeId && agent.town === route.to).length;
    const incoming = state.detectives.filter(agent => agent.routeId && routes.get(agent.routeId)?.to === route.to).length;
    const neighboringTowns = new Set(outgoing(route.to).map(next => next.to));
    const nearby = state.detectives.filter(agent => !agent.routeId && neighboringTowns.has(agent.town)).length;
    const freshNeighbors = [...neighboringTowns].filter(town => !visitCounts.has(town)).length;
    const travelPenalty = modePenalty(route) && freshNeighbors >= 2 ? 3 : modePenalty(route);
    const lastVisit = history.lastIndexOf(route.to);
    const visitsAgo = lastVisit < 0 ? Infinity : history.length - 1 - lastVisit;
    const recentPenalty = visitsAgo > 0 && visitsAgo <= 6 ? (7 - visitsAgo) * 4 : 0;
    const visits = visitCounts.get(route.to) || 0;
    return neighboringTowns.size * 0.5 + (visits ? 0 : 8) - occupied * 200 - incoming * 200
      - nearby * 10 - travelPenalty - recentPenalty - Math.min(visits * 2, 6);
  };
  const candidates = [...byDestination.values()].map(route => ({ route, value: score(route) }));
  const bestValue = Math.max(...candidates.map(candidate => candidate.value));
  const weights = candidates.map(candidate => Math.exp((candidate.value - bestValue) / 5));
  let draw = Math.random() * weights.reduce((total, weight) => total + weight, 0);
  let chosen = candidates[candidates.length - 1].route;
  for (let index = 0; index < candidates.length; index++) {
    draw -= weights[index];
    if (draw <= 0) { chosen = candidates[index].route; break; }
  }
  return chosen;
}
