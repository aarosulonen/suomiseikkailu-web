import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { lingoNumber, replyMoneyResult } from '../web/dialog-rules.mjs';

const ticket = { text: 'Buy ticket', condition: 'money>,50', effect: 'money,-60,movement,1,link,#movement' };
const food = { text: 'Buy lunch', condition: '', effect: 'money,-25' };
const freeRide = { text: 'Walk', condition: '', effect: 'movement,2,link,#movement' };
const game = {
  towns: [
    { id: 1, actors: [{ sprite: 1, dialog: 1 }] },
    { id: 2, actors: [{ sprite: 2, dialog: 2 }] },
  ],
  routes: [
    { id: 1, from: 1, to: 2, points: [[0, 0], [100, 100]] },
    { id: 2, from: 2, to: 1, points: [[100, 100], [0, 0]] },
  ],
  dialogs: {
    1: [
      { text: 'Station', replies: [{ condition: '', effect: 'link,2', text: 'Fares' }] },
      { text: 'Travel', replies: [ticket] },
    ],
    2: [{ text: 'Trail', replies: [freeRide] }],
    3: [{ text: 'Cafe', replies: [food] }],
  },
};
const source = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
const appFunction = (name, next) => source.slice(source.indexOf(`function ${name}(`), source.indexOf(`function ${next}(`));
const rules = [
  appFunction('replyNumber', 'replyDestination'),
  appFunction('townData', 'agentTown'),
  appFunction('allowedReply', 'canDetectiveTravel'),
  appFunction('canDetectiveTravel', 'checkStranded'),
  appFunction('checkStranded', 'animateDialogSpeech'),
  appFunction('openDialog', 'chooseReply'),
  appFunction('chooseReply', 'routeFromTown'),
  appFunction('routeFromTown', 'startRoute'),
].join('\n');

function fixture(town = 1, money = 0) {
  const agent = { town, money, routeId: 0, x: 0, y: 0, waypoint: 0 };
  const calls = [];
  const context = {
    game,
    towns: new Map(game.towns.map(item => [item.id, item])),
    routes: new Map(game.routes.map(route => [route.id, route])),
    state: {
      time: 0,
      selected: 0,
      finished: false,
      detectives: [agent],
      townData: Array.from({ length: 41 }, () => [0, 0, 0, 0, 0, 0, 0]),
    },
    dialog: { id: 1, page: 1 },
    view: 'dialog',
    STORAGE_KEY: 'test-save',
    localStorage: { removeItem: key => calls.push(`removed:${key}`) },
    activeAudio: null,
    menu: () => {},
    lingoNumber,
    replyMoneyResult,
    overlay: {
      querySelectorAll: () => [],
      querySelector: () => ({ addEventListener: () => {} }),
    },
    showPanel: markup => { context.panel = markup; },
    html: value => value,
    agentTown: () => 'Testikaupunki',
    imagePath: () => undefined,
    replyDestination: () => null,
    playSound: () => null,
    animateDialogSpeech: () => {},
    openDialog: () => calls.push('refresh'),
    openCity: () => calls.push('city'),
    startRoute: (detective, routeId) => { detective.routeId = routeId; calls.push('route'); return true; },
    checkCapture: () => false,
    checkStranded: () => false,
    clearOverlay: () => {},
    updateSidebar: () => {},
    save: () => {},
  };
  runInNewContext(rules, context);
  return { agent, calls, context, choose: reply => runInNewContext('chooseReply(reply)', { ...context, reply }) };
}

test('ticket purchase requires its actual price, including exact balance', () => {
  const reply = ticket;
  assert.equal(replyMoneyResult(reply.effect, 59), null);
  assert.equal(replyMoneyResult(reply.effect, 60), 0);
  const short = fixture(1, 59);
  assert.equal(runInNewContext('allowedReply(reply)', { ...short.context, reply }), false);
  runInNewContext('openDialog(1, 2)', short.context);
  assert.equal(short.context.panel.includes(reply.text), false);
  short.choose(reply);
  assert.equal(short.agent.money, 59);
  assert.equal(short.agent.routeId, 0);
  assert.equal(short.context.panel.includes(reply.text), false);
  const exact = fixture(1, 60);
  runInNewContext('openDialog(1, 2)', exact.context);
  assert.equal(exact.context.panel.includes(reply.text), true);
  exact.choose(reply);
  assert.equal(exact.agent.money, 0);
  assert.equal(exact.agent.routeId, 1);
  assert.deepEqual(exact.calls, ['route']);
});

test('an unguarded purchase and an invalid route leave all state unchanged', () => {
  assert.equal(food.condition, '');
  assert.equal(replyMoneyResult(food.effect, 25), 0);
  const short = fixture(1, 24);
  assert.equal(runInNewContext('allowedReply(reply)', { ...short.context, reply: food }), false);
  runInNewContext('openDialog(3, 1)', short.context);
  assert.equal(short.context.panel.includes(food.text), false);
  short.choose(food);
  assert.equal(short.agent.money, 24);
  assert.equal(short.context.panel.includes(food.text), false);

  const invalid = fixture(1, 60);
  invalid.choose({ condition: '', effect: 'money,-60,info_source,test,disappear,3,movement,9999,link,#movement' });
  assert.equal(invalid.agent.money, 60);
  assert.equal(invalid.agent.routeId, 0);
  assert.equal(invalid.context.state.townData[0][3], 0);
  assert.equal(invalid.context.state.townData[0][5], 0);
  assert.equal(invalid.calls.length, 0);
});

test('existing negative money is preserved and a free ride stays available', () => {
  assert.equal(replyMoneyResult(freeRide.effect, -10), -10);
  const detective = fixture(2, -10);
  assert.equal(runInNewContext('canDetectiveTravel(state.detectives[0])', detective.context), true);
  detective.choose(freeRide);
  assert.equal(detective.agent.money, -10);
  assert.equal(detective.agent.routeId, 2);
  const paidOnly = fixture(1, -10);
  assert.equal(runInNewContext('canDetectiveTravel(state.detectives[0])', paidOnly.context), false);
});

test('the game ends only when every detective lacks a route', () => {
  const stranded = fixture(1, 0);
  stranded.context.state.detectives = [
    stranded.agent,
    { ...stranded.agent },
    { ...stranded.agent },
  ];
  assert.equal(runInNewContext('checkStranded()', stranded.context), true);
  assert.equal(stranded.context.state.finished, true);
  assert.equal(stranded.calls.includes('removed:test-save'), true);

  const freeRide = fixture(1, 0);
  freeRide.context.state.detectives = [
    freeRide.agent,
    { ...freeRide.agent },
    { ...freeRide.agent, town: 2, money: -10 },
  ];
  assert.equal(runInNewContext('checkStranded()', freeRide.context), false);
  assert.equal(freeRide.context.state.finished, false);
});
