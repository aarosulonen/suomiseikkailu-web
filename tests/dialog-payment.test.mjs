import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allowedReply, applyReply, canDetectiveTravel, finishIfStranded, replyDestination,
} from '../web/dialog-rules.mjs';
import { advanceRoute, selectEscapeRoute } from '../web/travel.mjs';
import { makeReplay } from '../web/replay.mjs';

const ticket = { text: 'Buy ticket', condition: 'money>,50', effect: 'money,-60,movement,1,link,#movement' };
const food = { text: 'Buy lunch', condition: '', effect: 'money,-25' };
const freeRide = { text: 'Walk', condition: '', effect: 'movement,2,link,#movement' };
const world = {
  towns: new Map([
    [1, { id: 1, x: 0, y: 0, actors: [{ sprite: 1, dialog: 1 }] }],
    [2, { id: 2, x: 2, y: 0, actors: [{ sprite: 2, dialog: 2 }] }],
  ]),
  routes: new Map([
    [1, { id: 1, from: 1, to: 2, mode: 1, speed: 150, points: [[0, 1000], [100, 1000], [200, 1000]] }],
    [2, { id: 2, from: 2, to: 1, mode: 2, speed: 150, points: [[200, 1000], [0, 1000]] }],
  ]),
  possible: [[1], [2]],
  dialogs: {
    1: [
      { text: 'Station', replies: [{ condition: '', effect: 'link,2', text: 'Fares' }] },
      { text: 'Travel', replies: [ticket] },
    ],
    2: [{ text: 'Trail', replies: [freeRide] }],
    3: [{ text: 'Cafe', replies: [food] }],
  },
};

function fixture(town = 1, money = 0) {
  const agent = { town, money, routeId: 0, x: 0, y: 0, waypoint: 0 };
  const state = {
    time: 0,
    selected: 0,
    finished: false,
    detectives: [agent, { ...agent }, { ...agent }],
    criminal: { town: 2, routeId: 0 },
    townData: Array.from(world.towns, () => Array(7).fill(0)),
  };
  state.replay = makeReplay(state, world.towns);
  return state;
}

test('the actual fare controls ticket availability even with a lower dialogue threshold', () => {
  const state = fixture(1, 59);
  const before = structuredClone(state);
  assert.equal(allowedReply(state, ticket), false);
  assert.equal(applyReply(world, state, ticket), null);
  assert.deepEqual(state, before);
  assert.equal(canDetectiveTravel(world, state, state.detectives[0]), false);
});

test('paying the exact fare starts a trip and records its arrival across waypoints', () => {
  const state = fixture(1, 60);
  const agent = state.detectives[0];
  const pages = world.dialogs[1];
  assert.equal(replyDestination(world, pages[0].replies[0], pages), 2);
  assert.equal(canDetectiveTravel(world, state, agent), true);
  assert.equal(allowedReply(state, ticket), true);
  assert.equal(applyReply(world, state, ticket).route.id, 1);
  assert.equal(agent.money, 0);
  assert.equal(agent.routeId, 1);
  state.time++;
  assert.equal(advanceRoute(world, state, agent), false);
  assert.equal(agent.x, 1.5);
  state.time++;
  assert.equal(advanceRoute(world, state, agent), true);
  assert.equal(agent.town, 2);
  assert.equal(agent.routeId, 0);
  const [trip] = state.replay.actors[0].segments;
  assert.equal(trip.endTime, 2);
  assert.equal(trip.end.town, 2);
});

test('a purchase without an explicit condition still requires enough money', () => {
  const state = fixture(1, 24);
  assert.equal(allowedReply(state, food), false);
  assert.equal(applyReply(world, state, food), null);
  assert.equal(state.detectives[0].money, 24);
  state.detectives[0].money = 25;
  applyReply(world, state, food);
  assert.equal(state.detectives[0].money, 0);
});

test('invalid routes cannot charge money, change clues or start a replay segment', () => {
  for (const route of [2, 9999]) {
    const state = fixture(1, 60);
    const before = structuredClone(state);
    const effect = `money,-60,info_source,test,disappear,3,movement,${route},link,#movement`;
    assert.equal(applyReply(world, state, { condition: '', effect }), null);
    assert.deepEqual(state, before);
  }
});

test('a free ride preserves an existing negative balance', () => {
  const state = fixture(2, -10);
  const agent = state.detectives[0];
  assert.equal(canDetectiveTravel(world, state, agent), true);
  applyReply(world, state, freeRide);
  assert.equal(agent.money, -10);
  assert.equal(agent.routeId, 2);
});

test('a round ends once and only when every detective lacks a route', () => {
  const state = fixture(1, -10);
  state.detectives[2].town = 2;
  assert.equal(finishIfStranded(world, state), false);
  assert.equal(state.finished, false);
  state.townData[1][5] = 2;
  assert.equal(finishIfStranded(world, state), true);
  assert.equal(state.finished, true);
  assert.equal(finishIfStranded(world, state), false);
});

test('the Professor waits when the only route uses a blocked travel mode', () => {
  const state = fixture();
  state.blockedMode = 2;
  assert.equal(selectEscapeRoute(world, state), null);
  state.blockedMode = 0;
  assert.equal(selectEscapeRoute(world, state).id, 2);
});
