import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeReplay, ensureReplay, recordRouteStart, recordRouteEnd, finishReplay,
  replayActorAt, replayActorTrail, replayMoments,
} from '../web/replay.mjs';

const towns = new Map([
  [1, { id: 1, name: 'Alku', x: 10, y: 10 }],
  [2, { id: 2, name: 'Väli', x: 110, y: 10 }],
  [3, { id: 3, name: 'Loppu', x: 210, y: 10 }],
]);
const routes = new Map([
  [1, { id: 1, from: 1, to: 2, speed: 100, points: [[1000, 2000], [11000, 2000]] }],
  [2, { id: 2, from: 2, to: 1, speed: 100, points: [[11000, 2000], [1000, 2000]] }],
]);
const agent = town => ({ town, routeId: 0, x: 0, y: 0, waypoint: 0 });
const gameState = () => ({
  time: 100,
  detectives: [agent(1), agent(2), agent(3)],
  criminal: agent(1),
});

test('records actual travel time, positions, and a return trip', () => {
  const state = gameState();
  state.replay = makeReplay(state, towns);
  state.detectives[0] = { town: 1, routeId: 1, x: 10, y: 10, waypoint: 1 };
  recordRouteStart(state, 0, 1, state.detectives[0], towns);
  state.time = 150;
  assert.deepEqual(replayActorAt(state.replay, 0, 150, routes), { x: 60, y: 10 });
  state.time = 201;
  state.detectives[0] = { town: 2, routeId: 0, x: 110, y: 10, waypoint: 0 };
  recordRouteEnd(state, 0, state.detectives[0], towns);
  state.time = 220;
  state.detectives[0] = { town: 2, routeId: 2, x: 110, y: 10, waypoint: 1 };
  recordRouteStart(state, 0, 2, state.detectives[0], towns);
  state.time = 321;
  state.detectives[0] = { town: 1, routeId: 0, x: 10, y: 10, waypoint: 0 };
  recordRouteEnd(state, 0, state.detectives[0], towns);
  finishReplay(state, 'win', towns);
  assert.deepEqual(replayActorAt(state.replay, 0, 210, routes), { x: 110, y: 10 });
  assert.deepEqual(replayActorAt(state.replay, 0, 270, routes), { x: 60, y: 10 });
  assert.deepEqual(replayActorAt(state.replay, 0, 321, routes), { x: 10, y: 10 });
  assert.equal(replayActorTrail(state.replay, 0, 270, routes).length, 2);
  assert.match(replayMoments(state.replay, routes, towns).at(-1).text, /palasi/);
});

test('starts an old save at its current position and stops unfinished travel at the game end', () => {
  const state = gameState();
  state.detectives[0] = { town: 1, routeId: 1, x: 40, y: 10, waypoint: 1 };
  const replay = ensureReplay(state, towns);
  assert.equal(replay.partial, true);
  assert.deepEqual(replayActorAt(replay, 0, 100, routes), { x: 40, y: 10 });
  state.time = 120;
  state.detectives[0].x = 60;
  finishReplay(state, 'loss', towns);
  assert.deepEqual(replayActorAt(replay, 0, 120, routes), { x: 60, y: 10 });
  assert.equal(replay.actors[0].segments[0].end.unfinished, true);
  assert.equal(replayActorTrail(replay, 0, 120, routes)[0].at(-1).x, 60);
});

test('continues a recorded trip after loading a saved game', () => {
  let state = gameState();
  state.replay = makeReplay(state, towns);
  state.criminal = { town: 1, routeId: 1, x: 10, y: 10, waypoint: 1 };
  recordRouteStart(state, 3, 1, state.criminal, towns);
  state.time = 150;
  state.criminal.x = 60;
  state = JSON.parse(JSON.stringify(state));
  assert.equal(ensureReplay(state, towns).partial, false);
  assert.deepEqual(replayActorAt(state.replay, 3, 150, routes), { x: 60, y: 10 });
  state.time = 201;
  state.criminal = { town: 2, routeId: 0, x: 110, y: 10, waypoint: 0 };
  recordRouteEnd(state, 3, state.criminal, towns);
  finishReplay(state, 'loss', towns);
  assert.deepEqual(replayActorAt(state.replay, 3, 201, routes), { x: 110, y: 10 });
  assert.equal(state.replay.actors[3].segments[0].end.unfinished, undefined);
});
