import { routeFromTown, startRoute } from './travel.mjs';

export function lingoNumber(value) {
  const match = String(value ?? '').match(/^\s*([+-]?)\s*(\d+)/);
  return match ? Number(`${match[1]}${match[2]}`) : null;
}

export function replyMoneyResult(effect, money) {
  const parts = effect.split(',').map(part => part.trim());
  let balance = money;
  for (let index = 0; index + 1 < parts.length; index += 2) {
    if (parts[index].toLowerCase() !== 'money') continue;
    const change = lingoNumber(parts[index + 1]) || 0;
    if (change < 0 && balance + change < 0) return null;
    balance += change;
  }
  return balance;
}

export function townData(state, id) {
  return state.townData[id - 1] || [0, 0, 0, 0, 0, 0, 0];
}

function replyNumber(source, field) {
  const parts = source.split(',').map(part => part.trim());
  for (let index = 0; index + 1 < parts.length; index += 2) {
    if (parts[index].toLowerCase() === field) {
      return lingoNumber(parts[index + 1]);
    }
  }
  return null;
}

export function replyDestination({ towns, routes }, reply, pages, visited = new Set()) {
  const movement = replyNumber(reply.effect, 'movement');
  if (movement !== null) return routes.get(movement)?.to || null;
  const goal = replyNumber(reply.condition, 'goaltown');
  const link = replyNumber(reply.effect, 'link');
  if (link !== null && !visited.has(link) && pages[link - 1]) {
    const nextReplies = pages[link - 1].replies;
    const directDestinations = new Set(nextReplies.map(next => {
      const routeId = replyNumber(next.effect, 'movement');
      return routeId === null ? null : routes.get(routeId)?.to;
    }).filter(Boolean));
    if (directDestinations.size === 1) return [...directDestinations][0];
    if (directDestinations.size > 1) return directDestinations.has(goal) ? goal : null;
    const nextVisited = new Set(visited).add(link);
    const destinations = new Set(nextReplies.map(next => replyDestination({ towns, routes }, next, pages, nextVisited)).filter(Boolean));
    if (destinations.size === 1) return [...destinations][0];
  }
  return towns.has(goal) ? goal : null;
}

export function allowedReply(state, reply, agent = state.detectives[state.selected]) {
  if (replyMoneyResult(reply.effect, agent.money) === null) return false;
  const parts = reply.condition.split(',').map(part => part.trim().toLowerCase());
  const clue = townData(state, agent.town);
  for (let index = 0; index + 1 < parts.length; index += 2) {
    const [condition, value] = [parts[index], lingoNumber(parts[index + 1])];
    if (condition === 'money>' && agent.money < value) return false;
    if (condition === 'money<' && agent.money >= value) return false;
    if (condition === 'c_visit') {
      let age = 3;
      if (clue[0] !== 0 && state.time - clue[0] < 600) age = 2;
      if (clue[0] !== 0 && state.time - clue[0] < 230) age = 1;
      if (age !== value) return false;
    }
    if (condition === 'c_transport' && (clue[2] !== value || state.time - clue[0] > 600)) return false;
    if (condition === 'c_goaltown' && (clue[1] !== value || state.time - clue[0] > 600)) return false;
  }
  return true;
}

export function canDetectiveTravel({ towns, routes, dialogs }, state, agent) {
  if (agent.routeId) return true;
  const town = towns.get(agent.town);
  if (!town) return false;
  return town.actors.some(actor => {
    if (townData(state, agent.town)[5] === actor.sprite) return false;
    const pages = dialogs[actor.dialog];
    if (!pages?.length) return false;
    const visited = new Set();
    const canReachRoute = (pageNumber, money) => {
      const key = `${pageNumber}:${money}`;
      if (visited.has(key) || !pages[pageNumber - 1]) return false;
      visited.add(key);
      return pages[pageNumber - 1].replies.some(reply => {
        if (!allowedReply(state, reply, { ...agent, money })) return false;
        const remaining = replyMoneyResult(reply.effect, money);
        if (remaining === null) return false;
        const parts = reply.effect.split(',').map(part => part.trim().toLowerCase());
        const linkIndex = parts.indexOf('link');
        const link = linkIndex < 0 ? null : parts[linkIndex + 1];
        const routeId = replyNumber(reply.effect, 'movement');
        if (routeId && (!link || link === '#movement')) {
          if (routeFromTown(routes, routeId, agent.town)) return true;
        }
        const nextPage = Number(link);
        return Number.isInteger(nextPage) && nextPage > 0 && canReachRoute(nextPage, remaining);
      });
    };
    return canReachRoute(1, agent.money);
  });
}

export function applyReply(world, state, reply) {
  const parts = reply.effect.split(',').map(part => part.trim());
  const agent = state.detectives[state.selected];
  let nextPage = null;
  let movement = 0;
  for (let index = 0; index < parts.length; index += 2) {
    const command = parts[index].toLowerCase();
    const value = parts[index + 1];
    if (command === 'movement') movement = lingoNumber(value) || 0;
    if (command === 'link') nextPage = value;
  }
  const balance = replyMoneyResult(reply.effect, agent.money);
  const startsTravel = movement && (nextPage === '#movement' || !nextPage);
  const route = startsTravel ? routeFromTown(world.routes, movement, agent.town) : null;
  if (!allowedReply(state, reply, agent) || balance === null || (startsTravel && !route)) return null;
  agent.money = balance;
  for (let index = 0; index < parts.length; index += 2) {
    const command = parts[index].toLowerCase();
    const value = parts[index + 1];
    if (command === 'info_source') townData(state, agent.town)[3] = value;
    if (command === 'disappear') townData(state, agent.town)[5] = lingoNumber(value) || 0;
  }
  if (route) startRoute(world, state, agent, route);
  return { route, nextPage };
}

export function finishIfStranded(world, state) {
  if (state.finished || state.detectives.some(agent => canDetectiveTravel(world, state, agent))) return false;
  state.finished = true;
  return true;
}
