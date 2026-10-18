export function makeReplay(state, towns, partial = false) {
  const actors = [...state.detectives, state.criminal].map(agent => {
    const town = towns.get(agent.town);
    return {
      start: {
        town: agent.town,
        routeId: agent.routeId || 0,
        x: agent.routeId ? agent.x : town.x,
        y: agent.routeId ? agent.y : town.y,
        waypoint: agent.routeId ? agent.waypoint : 0,
      },
      segments: [],
    };
  });
  const replay = { startTime: state.time, endTime: null, partial, outcome: null, actors };
  actors.forEach((actor, index) => {
    if (actor.start.routeId) actor.segments.push({
      routeId: actor.start.routeId,
      startTime: state.time,
      start: { ...actor.start },
      endTime: null,
      end: null,
    });
  });
  return replay;
}

export function ensureReplay(state, towns) {
  if (!state.replay?.actors || state.replay.actors.length !== 4) {
    state.replay = makeReplay(state, towns, true);
  }
  return state.replay;
}

export function recordRouteStart(state, actorIndex, routeId, agent, towns) {
  const replay = ensureReplay(state, towns);
  replay.actors[actorIndex].segments.push({
    routeId,
    startTime: state.time,
    start: { town: agent.town, routeId, x: agent.x, y: agent.y, waypoint: agent.waypoint },
    endTime: null,
    end: null,
  });
}

export function recordRouteEnd(state, actorIndex, agent, towns) {
  const segments = ensureReplay(state, towns).actors[actorIndex].segments;
  const segment = segments[segments.length - 1];
  if (!segment || segment.endTime !== null) return;
  segment.endTime = state.time;
  segment.end = { town: agent.town, x: agent.x, y: agent.y };
}

export function finishReplay(state, outcome, towns) {
  const replay = ensureReplay(state, towns);
  replay.endTime = state.time;
  replay.outcome = outcome;
  [...state.detectives, state.criminal].forEach((agent, index) => {
    const segments = replay.actors[index].segments;
    const segment = segments[segments.length - 1];
    if (segment && segment.endTime === null) {
      segment.endTime = state.time;
      segment.end = { town: agent.town, x: agent.x, y: agent.y, unfinished: true };
    }
  });
  return replay;
}

function routeProgress(route, segment, elapsed) {
  let position = { x: segment.start.x, y: segment.start.y };
  const points = [position];
  let remaining = Math.max(0, elapsed) * route.speed / 100;
  for (let index = segment.start.waypoint; index < route.points.length; index++) {
    const target = { x: route.points[index][0] / 100, y: route.points[index][1] / 100 - 10 };
    const distance = Math.hypot(target.x - position.x, target.y - position.y);
    if (remaining < distance) {
      if (distance) position = {
        x: position.x + (target.x - position.x) * remaining / distance,
        y: position.y + (target.y - position.y) * remaining / distance,
      };
      points.push(position);
      return points;
    }
    remaining -= distance;
    position = target;
    points.push(position);
  }
  return points;
}

export function replayActorAt(replay, actorIndex, time, routes) {
  const actor = replay.actors[actorIndex];
  let position = { x: actor.start.x, y: actor.start.y };
  for (const segment of actor.segments) {
    if (time < segment.startTime) break;
    if (segment.endTime !== null && time >= segment.endTime) {
      position = { x: segment.end.x, y: segment.end.y };
      continue;
    }
    const route = routes.get(segment.routeId);
    return route ? routeProgress(route, segment, time - segment.startTime).at(-1) : position;
  }
  return position;
}

export function replayActorTrail(replay, actorIndex, time, routes) {
  const actor = replay.actors[actorIndex];
  const trails = [];
  for (const segment of actor.segments) {
    if (time < segment.startTime) break;
    const route = routes.get(segment.routeId);
    if (!route) continue;
    const endTime = segment.endTime === null ? time : Math.min(time, segment.endTime);
    const points = routeProgress(route, segment, endTime - segment.startTime);
    if (segment.endTime !== null && time >= segment.endTime && !segment.end.unfinished) {
      points.push({ x: segment.end.x, y: segment.end.y });
    } else if (segment.endTime !== null && time >= segment.endTime) {
      points[points.length - 1] = { x: segment.end.x, y: segment.end.y };
    }
    trails.push(points);
  }
  return trails;
}

export function replayMoments(replay, routes, towns) {
  const moments = [];
  const professor = replay.actors[3].segments;
  replay.actors.forEach((actor, actorIndex) => {
    const visited = new Set(actor.start.routeId ? [] : [actor.start.town]);
    for (const segment of actor.segments) {
      const route = routes.get(segment.routeId);
      if (!route || segment.endTime === null || segment.end?.unfinished) continue;
      const townName = towns.get(route.to)?.name || 'kaupunkiin';
      if (actorIndex < 3) {
        const nearMiss = professor.some(chase => {
          const escape = routes.get(chase.routeId);
          return escape?.from === route.to && chase.startTime < segment.endTime
            && segment.endTime - chase.startTime <= 60;
        });
        if (nearMiss) moments.push({ time: segment.endTime, text: `Etsivä ${actorIndex + 1} saapui kaupunkiin ${townName} – Professori ehti juuri lähteä!` });
        else if (visited.has(route.to)) moments.push({ time: segment.endTime, text: `Etsivä ${actorIndex + 1} palasi kaupunkiin ${townName}. Vielä yksi kierros?` });
      } else if (visited.has(route.to)) {
        moments.push({ time: segment.endTime, text: `Professori palasi kaupunkiin ${townName}. Unohtuiko jotain?` });
      }
      visited.add(route.to);
    }
  });
  return moments.sort((a, b) => a.time - b.time);
}
