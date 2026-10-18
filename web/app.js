import { makeReplay, ensureReplay, recordRouteStart, recordRouteEnd, finishReplay, replayActorAt, replayActorTrail, replayMoments } from './replay.mjs';
import { lingoNumber, replyMoneyResult } from './dialog-rules.mjs';

const canvas = document.querySelector('#map');
const context = canvas.getContext('2d');
const mapNorthButton = document.querySelector('#map-north');
const mapSouthButton = document.querySelector('#map-south');
const professorBeacon = document.querySelector('#professor-beacon');
const destinationHighlight = document.querySelector('#destination-highlight');
const overlay = document.querySelector('#overlay');
const detectiveList = document.querySelector('#detectives');
const statusNode = document.querySelector('#status');
const clockNode = document.querySelector('#clock');
const radarButton = document.querySelector('#radar');
const debugMenu = document.querySelector('#debug-menu');
const debugShowProfessorInput = document.querySelector('#debug-show-professor');
const debugProfessorStatus = document.querySelector('#debug-professor-status');
const debugCenterProfessorButton = document.querySelector('#debug-center-professor');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const game = await fetch('./game-data.json?v=8').then(response => {
  if (!response.ok) throw new Error('Peliaineistoa ei voitu ladata. Käynnistä paikallinen verkkopalvelin.');
  return response.json();
});
const towns = new Map(game.towns.map(town => [town.id, town]));
const routes = new Map(game.routes.map(route => [route.id, route]));
const imageCache = new Map();
const STORAGE_KEY = 'suomi-seikkailu-prototype-v1';
const DEBUG_STORAGE_KEY = 'suomi-seikkailu-debug-professor-v1';
const levelMoney = { 1: 5000, 2: 1400, 3: 900 };
const waitByLevel = { 1: 54, 2: 35, 3: 20 };
const markerColors = ['#d71b38', '#2686c3', '#1fa25c'];
const replayColors = ['#ff5168', '#5ac7ff', '#60e292', '#ffe06f'];
let state = null;
let view = 'menu';
let dialog = null;
let activeAudio = null;
let cityAmbience = null;
let ambientTownId = 0;
let soundEnabled = true;
let mapDrag = null;
let suppressMapClickUntil = 0;
let overlayReturnFocus = null;
let pendingMessage = null;
let previewScroll = null;
let debugShowProfessor = localStorage.getItem(DEBUG_STORAGE_KEY) === 'true';
const animationStops = new Set();
debugShowProfessorInput.checked = debugShowProfessor;

function html(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function imagePath(library, name) {
  const path = game.assets[`${library.toLowerCase()}:${String(name).toLowerCase()}`];
  return path ? `${path}?v=8` : undefined;
}

function loadImage(path) {
  if (!path) return null;
  if (!imageCache.has(path)) {
    const image = new Image();
    image.src = path;
    image.onload = drawMap;
    imageCache.set(path, image);
  }
  const image = imageCache.get(path);
  return image.complete && image.naturalWidth ? image : null;
}

function preloadImages(paths) {
  for (const path of paths) {
    if (!path) continue;
    const image = new Image();
    image.src = path;
  }
}

async function preloadDecodedImages(paths) {
  await Promise.all(paths.filter(Boolean).map(async path => {
    const image = new Image();
    image.src = path;
    try { await image.decode(); } catch { /* A missing frame must not block the ending. */ }
  }));
}

function trackInterval(callback, delay) {
  const timer = setInterval(callback, delay);
  const stop = () => {
    clearInterval(timer);
    animationStops.delete(stop);
  };
  animationStops.add(stop);
  return stop;
}

function trackTimeout(callback, delay) {
  const timer = setTimeout(() => {
    animationStops.delete(stop);
    callback();
  }, delay);
  const stop = () => {
    clearTimeout(timer);
    animationStops.delete(stop);
  };
  animationStops.add(stop);
  return stop;
}

function stopAnimations() {
  for (const stop of [...animationStops]) stop();
}

function actorFrameStyle(name, anchorX = 88, anchorY = 88, width = 176, height = 176) {
  const frame = game.actorFrames[name.toLowerCase()];
  if (!frame) return '';
  const [registrationX, registrationY, frameWidth, frameHeight] = frame;
  return `left:${(anchorX - registrationX) / width * 100}%;top:${(anchorY - registrationY) / height * 100}%;width:${frameWidth / width * 100}%;height:${frameHeight / height * 100}%`;
}

function castFrameStyle(library, member) {
  const frame = (library === 'INTRO' ? game.introFrames : game.successFrames)[member];
  if (!frame) return '';
  const [registrationX, registrationY, width, height] = frame;
  return `left:${(324 - registrationX) / 648 * 100}%;top:${(243 - registrationY) / 486 * 100}%;width:${width / 648 * 100}%;height:${height / 486 * 100}%`;
}

function setActorFrame(image, name, anchorX = 88, anchorY = 88, width = 176, height = 176) {
  const path = imagePath('ACTORS', name);
  if (!path) return;
  image.src = path;
  image.style.cssText = actorFrameStyle(name, anchorX, anchorY, width, height);
}

function playSound(name, library = 'SOUNDS') {
  if (!soundEnabled) return null;
  const path = imagePath(library, /^\d+$/.test(String(name)) ? `#${name}` : name);
  if (!path) return null;
  if (activeAudio) activeAudio.pause();
  activeAudio = new Audio(path);
  activeAudio.volume = 0.85;
  for (const event of ['playing', 'pause', 'ended']) activeAudio.addEventListener(event, updateAmbientVolume);
  activeAudio.play().catch(() => {});
  updateAmbientVolume();
  return activeAudio;
}

function updateAmbientVolume() {
  if (cityAmbience) cityAmbience.volume = activeAudio && !activeAudio.paused && !activeAudio.ended ? 0.10 : 0.28;
}

function syncCityAmbience() {
  const townId = soundEnabled && state && (view === 'city' || view === 'dialog')
    ? state.detectives[state.selected]?.town : 0;
  if (townId === ambientTownId && cityAmbience) { updateAmbientVolume(); return; }
  cityAmbience?.pause();
  cityAmbience = null;
  ambientTownId = 0;
  if (!townId) return;
  const path = imagePath('TOW_SND', `#${townId}`);
  if (!path) return;
  cityAmbience = new Audio(path);
  cityAmbience.loop = true;
  ambientTownId = townId;
  updateAmbientVolume();
  cityAmbience.play().catch(() => {});
}

function save() {
  if (!state || state.finished) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function clearOverlay() {
  clearDestinationPreview();
  stopAnimations();
  overlay.classList.add('hidden');
  overlay.classList.remove('map-overlay');
  overlay.innerHTML = '';
  document.body.classList.remove('overlay-open');
  document.querySelector('.topbar').inert = false;
  document.querySelector('.game-layout').inert = false;
  document.querySelector('footer').inert = false;
  syncCityAmbience();
  updateProfessorBeacon();
  const returnFocus = overlayReturnFocus;
  overlayReturnFocus = null;
  if (returnFocus && returnFocus !== document.body && returnFocus.isConnected) returnFocus.focus();
  else canvas.focus();
}

function showPanel(markup, panelClass = '') {
  if (overlay.classList.contains('hidden')) overlayReturnFocus = document.activeElement;
  debugMenu.open = false;
  clearDestinationPreview();
  stopAnimations();
  overlay.innerHTML = `<div class="panel ${panelClass}">${markup}</div>`;
  overlay.classList.toggle('map-overlay', panelClass.includes('city-panel') || panelClass.includes('dialog-panel'));
  overlay.classList.remove('hidden');
  document.body.classList.add('overlay-open');
  document.querySelector('.topbar').inert = true;
  document.querySelector('.game-layout').inert = true;
  document.querySelector('footer').inert = true;
  const heading = overlay.querySelector('h1, h2');
  if (heading) {
    heading.id = 'panel-heading';
    heading.tabIndex = -1;
    overlay.setAttribute('aria-labelledby', heading.id);
    heading.focus({ preventScroll: true });
  } else overlay.removeAttribute('aria-labelledby');
  syncCityAmbience();
  updateProfessorBeacon();
}

overlay.addEventListener('keydown', event => {
  if (event.key !== 'Tab') return;
  const focusable = [...overlay.querySelectorAll('button, summary, [href], [tabindex]')]
    .filter(element => element.tabIndex >= 0 && !element.disabled && !element.closest('[inert]') && element.getClientRects().length);
  if (!focusable.length) { event.preventDefault(); return; }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement?.id === 'panel-heading')) {
    event.preventDefault(); last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault(); first.focus();
  }
});

function townData(id) {
  return state.townData[id - 1] || [0, 0, 0, 0, 0, 0, 0];
}

function agentTown(agent) {
  return towns.get(agent.town)?.name || 'tuntematon';
}

function agentPosition(agent) {
  if (agent.routeId) return { x: agent.x, y: agent.y };
  const town = towns.get(agent.town);
  return { x: town.x, y: town.y };
}

function updateProfessorBeacon() {
  const active = state?.criminal && !state.finished && view !== 'menu' && view !== 'intro';
  debugCenterProfessorButton.disabled = !active || !debugShowProfessor;
  if (!active) {
    debugProfessorStatus.textContent = 'Aloita peli nähdäksesi sijainnin.';
    professorBeacon.classList.remove('visible');
    return;
  }
  const route = routes.get(state.criminal.routeId);
  debugProfessorStatus.textContent = !debugShowProfessor
    ? 'Sijainti piilotettu. Ota jatkuva näyttö käyttöön.'
    : route
      ? `Professori matkalla: ${towns.get(route.to)?.name || 'tuntematon'}`
      : `Professori: ${agentTown(state.criminal)}`;
  const position = agentPosition(state.criminal);
  const y = position.y - state.scroll * 10;
  const visible = (debugShowProfessor || state.radarUntil > state.time)
    && position.x >= 0 && position.x <= canvas.width && y >= 0 && y <= canvas.height;
  professorBeacon.classList.toggle('visible', visible);
  if (visible) {
    professorBeacon.style.left = `${position.x / canvas.width * 100}%`;
    professorBeacon.style.top = `${y / canvas.height * 100}%`;
  }
}

function centerProfessorOnMap() {
  if (!state?.criminal || state.finished) return;
  state.scroll = Math.max(1, Math.min(87, Math.round((agentPosition(state.criminal).y - 240) / 10)));
  drawMap();
  save();
}

function selectDetective(index) {
  state.selected = index;
  const agent = state.detectives[index];
  state.scroll = Math.max(1, Math.min(87, Math.round((agentPosition(agent).y - 240) / 10)));
  updateSidebar();
  drawMap();
  save();
}

function startGame(level) {
  const scenario = game.scenarios[Math.floor(Math.random() * game.scenarios.length)];
  const money = levelMoney[level];
  state = {
    level, scenario: scenario.id, time: scenario.time,
    detectives: scenario.detectives.map(town => ({ town, money, routeId: 0, x: 0, y: 0, waypoint: 0 })),
    criminal: { town: scenario.criminal, routeId: 0, x: 0, y: 0, waypoint: 0 },
    criminalHistory: [scenario.criminal],
    townData: structuredClone(scenario.townData),
    selected: (scenario.id - 1) % 3, scroll: 45,
    crimes: 1, radarUnlocked: false, radarCooldown: 0, radarUntil: 0,
    blockedMode: 0, criminalWaitUntil: scenario.time + waitByLevel[level],
    finished: false,
  };
  state.replay = makeReplay(state, towns);
  view = 'map';
  selectDetective(state.selected);
  showIntroNews();
}

function menu() {
  activeAudio?.pause();
  view = 'menu';
  const hasSave = Boolean(localStorage.getItem(STORAGE_KEY));
  showPanel(`<img class="menu-logo" src="${html(imagePath('INTFACE', 'background_main'))}" alt="Suomi-seikkailu" />
    <h1>Professori on karkuteillä</h1>
    <p>Ohjaa kolmea etsivää, kuulustele kaupunkilaisia ja seuraa roiston jälkiä Suomen halki.</p>
    <div class="choice-row"><button data-level="1">Helppo</button><button data-level="2">Normaali</button><button data-level="3">Vaikea</button></div>
    ${hasSave ? '<button id="continue">Jatka tallennettua peliä</button>' : ''}
    <p><small>Uusi peli arpoo yhden 12 rikostilanteesta. Keskustelut, karttareitit ja äänet ovat alkuperäisestä pelistä.</small></p>`);
  overlay.querySelectorAll('[data-level]').forEach(button => button.addEventListener('click', () => startGame(Number(button.dataset.level))));
  overlay.querySelector('#continue')?.addEventListener('click', () => {
    try {
      state = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!state?.detectives || !state?.townData) throw new Error('Tallenne on virheellinen');
      ensureReplay(state, towns);
      view = 'map';
      clearOverlay();
      updateSidebar();
      drawMap();
      if (!checkCapture()) checkStranded();
    } catch {
      localStorage.removeItem(STORAGE_KEY);
      menu();
    }
  });
}

function updateSidebar() {
  if (!state) return;
  clockNode.textContent = `${Math.floor(state.time / 60)}:${String(state.time % 60).padStart(2, '0')}`;
  if (detectiveList.children.length !== state.detectives.length) {
    detectiveList.innerHTML = state.detectives.map((agent, index) => `<button type="button" class="detective agent-${index + 1}" data-index="${index}">
    <img class="detective-icon" src="${html(imagePath('INTFACE', `goto${index + 1}_1`))}" alt="" />
    <span class="detective-details"><b>Etsivä ${index + 1}</b><small class="location"></small><small class="money"></small></span></button>`).join('');
    detectiveList.querySelectorAll('[data-index]').forEach(button => button.addEventListener('click', () => {
      const index = Number(button.dataset.index);
      selectDetective(index);
      if (!state.detectives[index].routeId && view === 'map') openCity();
    }));
  }
  state.detectives.forEach((agent, index) => {
    const button = detectiveList.children[index];
    button.classList.toggle('active', index === state.selected);
    if (index === state.selected) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
    button.querySelector('.location').textContent = agent.routeId
      ? `Matkalla: ${towns.get(routes.get(agent.routeId)?.to)?.name || '?'}` : agentTown(agent);
    button.querySelector('.money').textContent = `${agent.money} mk`;
  });
  radarButton.disabled = !state.radarUnlocked || state.radarCooldown > state.time || state.radarUntil > state.time;
  radarButton.textContent = !state.radarUnlocked ? 'Tutkain (odottaa)' : state.radarCooldown > state.time ? 'Tutkain latautuu' : 'Paikanna Professori';
  statusNode.textContent = state.criminal.routeId ? 'Professori on liikkeellä. Etsi vihjeitä kaupungeista.' : 'Professori voi vaihtaa kaupunkia milloin tahansa.';
}

function movingDetectiveFrame(agent, index) {
  const route = routes.get(agent.routeId);
  if (!route || !Number.isInteger(route.mode) || route.mode < 1 || route.mode > 6) return null;
  let waypoint = agent.waypoint;
  let target = route.points[waypoint];
  while (target && Math.hypot(target[0] / 100 - agent.x, target[1] / 100 - 10 - agent.y) < 0.01) {
    target = route.points[++waypoint];
  }
  if (!target) return null;
  const dx = target[0] / 100 - agent.x;
  const dy = target[1] / 100 - 10 - agent.y;
  const sector = (Math.round(Math.atan2(dx, -dy) * 6 / Math.PI) + 12) % 12;
  const direction = sector || 12;
  const member = direction + 12 * (route.mode - 1) + 100 * index;
  const frame = game.mapFrames?.[member];
  const image = loadImage(imagePath('MAP_OBJ', `#${member}`));
  return frame && image ? { frame, image } : null;
}

function drawMap() {
  context.clearRect(0, 0, canvas.width, canvas.height);
  mapNorthButton.disabled = !state || state.scroll <= 1;
  mapSouthButton.disabled = !state || state.scroll >= 87;
  const map = loadImage(imagePath('INTFACE', 'map'));
  if (map) context.drawImage(map, 0, -state?.scroll * 10 || 0);
  if (!state) { updateProfessorBeacon(); return; }
  for (const town of game.towns) {
    const y = town.y - state.scroll * 10;
    if (town.x > 530 || y < -8 || y > 490) continue;
    context.fillStyle = '#121819d9';
    context.beginPath(); context.arc(town.x, y, 3, 0, Math.PI * 2); context.fill();
  }
  state.detectives.forEach((agent, index) => {
    const position = agentPosition(agent);
    const y = position.y - state.scroll * 10;
    if (y < -20 || y > 500) return;
    if (agent.routeId) {
      const sprite = movingDetectiveFrame(agent, index);
      if (sprite) {
        const [anchorX, anchorY, width, height] = sprite.frame;
        const x = position.x - anchorX;
        const top = y - anchorY;
        if (index === state.selected) {
          context.strokeStyle = '#ffe17d';
          context.lineWidth = 2;
          context.strokeRect(x - 2, top - 2, width + 4, height + 4);
        }
        context.drawImage(sprite.image, x, top);
        return;
      }
    }
    const radius = index === state.selected ? 11 : 9;
    context.fillStyle = '#10140e'; context.fillRect(position.x - radius - 2, y - radius - 2, radius * 2 + 4, radius * 2 + 4);
    context.fillStyle = markerColors[index]; context.fillRect(position.x - radius, y - radius, radius * 2, radius * 2);
    context.fillStyle = '#122018'; context.fillRect(position.x - radius + 3, y - radius + 3, radius * 2 - 6, radius * 2 - 6);
    context.font = 'bold 13px Verdana'; context.fillStyle = '#fff1ba'; context.textAlign = 'center';
    context.textBaseline = 'middle'; context.fillText(String(index + 1), position.x, y + 1);
  });
  updateProfessorBeacon();
}

function showDestinationPreview(id) {
  const town = towns.get(id);
  if (!state || !town || view !== 'dialog') return;
  if (previewScroll === null) previewScroll = state.scroll;
  const mapBounds = canvas.getBoundingClientRect();
  const panelTop = overlay.querySelector('.panel')?.getBoundingClientRect().top ?? mapBounds.bottom;
  const visibleBottom = Math.min(mapBounds.bottom, panelTop);
  const visibleHeight = (visibleBottom - mapBounds.top) * canvas.height / mapBounds.height;
  const highestVisibleY = Math.min(440, visibleHeight - 28);
  if (highestVisibleY < 60) return;
  let y = town.y - state.scroll * 10;
  if (y < 40 || y > highestVisibleY) {
    const desiredY = Math.min(180, highestVisibleY / 2);
    state.scroll = Math.max(1, Math.min(87, Math.round((town.y - desiredY) / 10)));
    drawMap();
    y = town.y - state.scroll * 10;
  }
  destinationHighlight.style.left = `${town.x / canvas.width * 100}%`;
  destinationHighlight.style.top = `${y / canvas.height * 100}%`;
  destinationHighlight.querySelector('.destination-name').textContent = town.name;
  destinationHighlight.classList.toggle('left-edge', town.x < 75);
  destinationHighlight.classList.toggle('right-edge', town.x > 465);
  destinationHighlight.classList.toggle('top-edge', y < 50);
  destinationHighlight.classList.add('visible');
}

function clearDestinationPreview() {
  destinationHighlight.classList.remove('visible');
  if (previewScroll === null || !state) return;
  state.scroll = previewScroll;
  previewScroll = null;
  drawMap();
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

function replyDestination(reply, pages, visited = new Set()) {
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
    const destinations = new Set(nextReplies.map(next => replyDestination(next, pages, nextVisited)).filter(Boolean));
    if (destinations.size === 1) return [...destinations][0];
  }
  return towns.has(goal) ? goal : null;
}

function animateTownPeople() {
  if (reducedMotion.matches) return;
  overlay.querySelectorAll('.scene .person').forEach(button => {
    const base = 51 + (Number(button.dataset.sprite) - 1) * 3;
    const frames = [base, base + 1, base + 2, base + 1].map(member => imagePath('TWN_OBJ', `#${member}`));
    const image = button.querySelector('img');
    preloadImages(frames);
    let stopTimer = null;
    let frame = 0;
    const start = () => {
      if (stopTimer || !image) return;
      stopTimer = trackInterval(() => {
        frame = (frame + 1) % frames.length;
        setTownPersonFrame(button, base + [0, 1, 2, 1][frame]);
      }, 133);
    };
    const stop = () => {
      stopTimer?.();
      stopTimer = null;
      frame = 0;
      if (image) setTownPersonFrame(button, base);
    };
    button.addEventListener('pointerenter', start);
    button.addEventListener('pointerleave', stop);
    button.addEventListener('focus', start);
    button.addEventListener('blur', stop);
  });
}

function townPersonStyle(x, y, sceneMember, spriteMember) {
  const [sceneX, sceneY, sceneWidth, sceneHeight] = game.townFrames[sceneMember];
  const [spriteX, spriteY, spriteWidth, spriteHeight] = game.townFrames[spriteMember];
  // Director positions the scene at window + (100, 97), and actors at window + (x, y).
  const left = x + sceneX - 100 - spriteX;
  const top = y + sceneY - 97 - spriteY;
  return `left:${left / sceneWidth * 100}%;top:${top / sceneHeight * 100}%;width:${spriteWidth / sceneWidth * 100}%;height:${spriteHeight / sceneHeight * 100}%`;
}

function setTownPersonFrame(button, member) {
  button.style.cssText = townPersonStyle(Number(button.dataset.x), Number(button.dataset.y), Number(button.dataset.scene), member);
  button.querySelector('img').src = imagePath('TWN_OBJ', `#${member}`);
}

function startArrivalAnimation(scene, detective, voice) {
  const layer = scene.querySelector('.arrival');
  if (!layer) return;
  const revealPeople = () => {
    overlay.querySelectorAll('[data-dialog]').forEach(button => { button.inert = false; });
    layer.remove();
  };
  if (reducedMotion.matches) { revealPeople(); return; }
  const base = layer.querySelector('.arrival-base');
  const mouth = layer.querySelector('.arrival-mouth');
  preloadImages([1, 2, 3, 4].flatMap(frame => [
    imagePath('ACTORS', `a${detective}00${frame}`), imagePath('ACTORS', `a${detective}m${frame}`),
  ]));
  setActorFrame(base, `a${detective}001`, 88, 88, 177, 176);
  let tick = 0;
  let exitStep = 0;
  let exiting = false;
  let heardAudio = false;
  let stopTimer = null;
  const onPlaying = () => { heardAudio = true; };
  voice?.addEventListener('playing', onPlaying);
  const stop = () => {
    stopTimer?.();
    voice?.removeEventListener('playing', onPlaying);
    if (voice && !voice.ended) voice.pause();
    revealPeople();
    animationStops.delete(stop);
  };
  animationStops.add(stop);
  layer.addEventListener('click', stop);
  layer.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      stop();
    }
  });
  stopTimer = trackInterval(() => {
    tick++;
    if (tick === 1 || tick === 2) setActorFrame(base, `a${detective}00${tick + 1}`, 88, 88, 177, 176);
    if (tick < 3) return;
    if (!exiting && ((heardAudio && (voice.paused || voice.ended)) || (!heardAudio && tick > 12))) {
      exiting = true;
      mouth.hidden = true;
    }
    if (exiting) {
      const frame = [3, 2, 1, 4][exitStep++];
      if (frame) setActorFrame(base, `a${detective}00${frame}`, 88, 88, 177, 176);
      else stop();
      return;
    }
    if (heardAudio && !voice.paused) {
      const frame = [1, 2, 3, 4, 3, 2][tick % 6];
      setActorFrame(mouth, `a${detective}m${frame}`, 88, 88, 177, 176);
      mouth.hidden = false;
    }
  }, 100);
}

function openCity(announce = true) {
  const agent = state.detectives[state.selected];
  if (agent.routeId) return;
  if (!announce) activeAudio?.pause();
  view = 'city';
  const town = towns.get(agent.town);
  const scene = imagePath('TWN_OBJ', `#${town.sceneMember}`);
  const people = town.actors.filter(actor => townData(town.id)[5] !== actor.sprite);
  const personButton = (actor, index) => {
    const member = 51 + (actor.sprite - 1) * 3;
    const sprite = imagePath('TWN_OBJ', `#${member}`);
    return `<button type="button" class="person" data-dialog="${actor.dialog}" data-sprite="${actor.sprite}" data-x="${actor.x}" data-y="${actor.y}" data-scene="${town.sceneMember}" aria-label="Puhu henkilölle ${index + 1}" ${announce ? 'inert' : ''} style="${townPersonStyle(actor.x, actor.y, town.sceneMember, member)}">
      <img src="${html(sprite)}" alt="" /></button>`;
  };
  showPanel(`<div class="city-head"><div><h2>${html(town.name)}</h2><p>Etsivä ${state.selected + 1} · ${agent.money} mk</p></div><button id="back-map">Takaisin kartalle</button></div>
    <div class="scene"><img src="${html(scene)}" alt="Kaupunkinäkymä: ${html(town.name)}" />${people.map(personButton).join('')}
      ${announce ? '<div class="arrival" role="button" tabindex="0" aria-label="Ohita saapumisanimaatio"><img class="arrival-base" alt="" /><img class="arrival-mouth" alt="" hidden /></div>' : ''}</div>
    <div class="person-shortcuts" role="group" aria-label="Kaupungin henkilöt"><strong>Keskustele</strong>${people.map((actor, index) => `<button type="button" data-dialog="${actor.dialog}" ${announce ? 'inert' : ''}>Henkilö ${index + 1}</button>`).join('')}</div>`, `city-panel agent-${state.selected + 1}`);
  const sceneNode = overlay.querySelector('.scene');
  animateTownPeople();
  overlay.querySelector('#back-map').addEventListener('click', () => { view = 'map'; clearOverlay(); });
  overlay.querySelectorAll('[data-dialog]').forEach(button => button.addEventListener('click', () => openDialog(Number(button.dataset.dialog))));
  if (announce) {
    const voice = playSound(!state.firstTownOpened ? `a${state.selected + 1}gi${state.scenario}` : `a${state.selected + 1}ti${town.id}`);
    startArrivalAnimation(sceneNode, state.selected + 1, voice);
    state.firstTownOpened = true;
  }
  save();
}

function allowedReply(reply, agent = state.detectives[state.selected]) {
  if (replyMoneyResult(reply.effect, agent.money) === null) return false;
  const parts = reply.condition.split(',').map(part => part.trim().toLowerCase());
  const clue = townData(agent.town);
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

function canDetectiveTravel(agent) {
  if (agent.routeId) return true;
  const town = towns.get(agent.town);
  if (!town) return false;
  return town.actors.some(actor => {
    if (townData(agent.town)[5] === actor.sprite) return false;
    const pages = game.dialogs[actor.dialog];
    if (!pages?.length) return false;
    const visited = new Set();
    const canReachRoute = (pageNumber, money) => {
      const key = `${pageNumber}:${money}`;
      if (visited.has(key) || !pages[pageNumber - 1]) return false;
      visited.add(key);
      return pages[pageNumber - 1].replies.some(reply => {
        if (!allowedReply(reply, { ...agent, money })) return false;
        const remaining = replyMoneyResult(reply.effect, money);
        if (remaining === null) return false;
        const parts = reply.effect.split(',').map(part => part.trim().toLowerCase());
        const linkIndex = parts.indexOf('link');
        const link = linkIndex < 0 ? null : parts[linkIndex + 1];
        const routeId = replyNumber(reply.effect, 'movement');
        if (routeId && (!link || link === '#movement')) {
          if (routeFromTown(routeId, agent.town)) return true;
        }
        const nextPage = Number(link);
        return Number.isInteger(nextPage) && nextPage > 0 && canReachRoute(nextPage, remaining);
      });
    };
    return canReachRoute(1, agent.money);
  });
}

function checkStranded() {
  if (state.finished || state.detectives.some(canDetectiveTravel)) return false;
  state.finished = true;
  localStorage.removeItem(STORAGE_KEY);
  activeAudio?.pause();
  view = 'end';
  showPanel('<h1>Professori pääsi pakoon</h1><p>Etsivien matkakassat eivät enää riitä kaupungista lähtemiseen, eikä ilmaista kyytiä ole tarjolla.</p><button id="again">Uusi peli</button>');
  overlay.querySelector('#again').addEventListener('click', menu);
  return true;
}

function animateDialogSpeech(voice, actor) {
  const mouth = overlay.querySelector('.portrait-mouth');
  if (!voice || !mouth || reducedMotion.matches) return;
  const sequence = [1, 2, 3, 4, 3, 2];
  preloadImages(sequence.map(frame => imagePath('ACTORS', `${actor}m${frame}`)));
  let stopTimer = null;
  let frame = 0;
  const start = () => {
    if (stopTimer) return;
    mouth.hidden = false;
    setActorFrame(mouth, `${actor}m1`);
    stopTimer = trackInterval(() => {
      frame = (frame + 1) % sequence.length;
      setActorFrame(mouth, `${actor}m${sequence[frame]}`);
    }, 90);
  };
  const stop = () => {
    stopTimer?.();
    mouth.hidden = true;
    voice.removeEventListener('playing', start);
    voice.removeEventListener('ended', stop);
    voice.removeEventListener('pause', stop);
    animationStops.delete(stop);
  };
  animationStops.add(stop);
  voice.addEventListener('playing', start);
  voice.addEventListener('ended', stop);
  voice.addEventListener('pause', stop);
  if (!voice.paused && !voice.ended) start();
}

function openDialog(id, page = 1) {
  const pages = game.dialogs[id];
  if (!pages?.[page - 1]) { openCity(false); return; }
  dialog = { id, page };
  view = 'dialog';
  const current = pages[page - 1];
  const replies = current.replies.filter(reply => allowedReply(reply));
  const portrait = imagePath('ACTORS', current.actor);
  const mouth = imagePath('ACTORS', `${current.actor}m1`);
  showPanel(`<div class="dialog-head"><h2>${html(agentTown(state.detectives[state.selected]))}</h2><button id="end-dialog">Lopeta keskustelu</button></div>
    <div class="dialog-layout">${portrait ? `<div class="portrait-stage"><img class="dialog-portrait" src="${html(portrait)}" alt="Keskustelukumppani" />${mouth ? `<img class="portrait-mouth" src="${html(mouth)}" style="${actorFrameStyle(`${current.actor}m1`)}" alt="" hidden />` : ''}</div>` : ''}
      <div class="dialog-body"><div class="dialog-text">${html(current.text)}</div>
        <div class="reply-list">${replies.map((reply, index) => {
          const destination = replyDestination(reply, pages);
          return `<button type="button" data-reply="${index}" ${destination ? `data-destination="${destination}"` : ''}>${html(reply.text)}</button>`;
        }).join('')}</div></div></div>`, `dialog-panel agent-${state.selected + 1}`);
  overlay.querySelectorAll('[data-reply]').forEach(button => button.addEventListener('click', () => chooseReply(replies[Number(button.dataset.reply)])));
  const updatePreview = () => {
    const button = overlay.querySelector('[data-destination]:focus-visible') || overlay.querySelector('[data-destination]:hover');
    if (button) showDestinationPreview(Number(button.dataset.destination));
    else clearDestinationPreview();
  };
  overlay.querySelectorAll('[data-destination]').forEach(button => {
    button.addEventListener('pointerenter', updatePreview);
    button.addEventListener('pointerleave', updatePreview);
    button.addEventListener('focus', updatePreview);
    button.addEventListener('blur', updatePreview);
  });
  overlay.querySelector('#end-dialog').addEventListener('click', () => openCity(false));
  animateDialogSpeech(playSound(current.sound), current.actor);
}

function chooseReply(reply) {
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
  if (!allowedReply(reply, agent) || balance === null || (startsTravel && !routeFromTown(movement, agent.town))) {
    openDialog(dialog.id, dialog.page);
    return;
  }
  agent.money = balance;
  for (let index = 0; index < parts.length; index += 2) {
    const command = parts[index].toLowerCase();
    const value = parts[index + 1];
    if (command === 'info_source') townData(agent.town)[3] = value;
    if (command === 'disappear') townData(agent.town)[5] = lingoNumber(value) || 0;
  }
  if (startsTravel) {
    startRoute(agent, movement);
    if (checkCapture() || checkStranded()) return;
    view = 'map'; clearOverlay(); updateSidebar(); save(); return;
  }
  if (checkCapture() || checkStranded()) return;
  if (nextPage === '#town') { openCity(false); return; }
  if (nextPage === '#movement') { view = 'map'; clearOverlay(); return; }
  if (nextPage && Number.isInteger(Number(nextPage))) { openDialog(dialog.id, Number(nextPage)); return; }
  openCity(false);
}

function routeFromTown(routeId, town) {
  const route = routes.get(routeId);
  return route?.from === town && route.points?.length >= 2 ? route : null;
}

function startRoute(agent, routeId, quiet = false) {
  const route = routeFromTown(routeId, agent.town);
  if (!route) return false;
  agent.routeId = routeId;
  agent.waypoint = 1;
  agent.x = route.points[0][0] / 100;
  agent.y = route.points[0][1] / 100 - 10;
  recordRouteStart(state, agent === state.criminal ? 3 : state.detectives.indexOf(agent), routeId, agent, towns);
  if (!quiet) playSound(`move${route.mode}`);
  return true;
}

function moveAgent(agent, isCriminal = false) {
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
      recordRouteEnd(state, isCriminal ? 3 : state.detectives.indexOf(agent), agent, towns);
      if (isCriminal) criminalArrived();
      else playSound(`a${state.detectives.indexOf(agent) + 1}_ready${Math.ceil(Math.random() * 3)}`);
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

function criminalArrived() {
  const clue = townData(state.criminal.town);
  if (clue[3]) {
    pendingMessage = { title: 'Puhelu', text: 'Paikallinen tietolähde ilmoitti havainnosta. Professori on tullut kaupunkiin!', sound: clue[3] };
    clue[3] = 0;
  }
  state.criminalHistory ??= [];
  state.criminalHistory.push(state.criminal.town);
  state.criminalWaitUntil = state.time + waitByLevel[state.level];
}

function chooseCriminalRoute() {
  const from = state.criminal.town;
  const outgoing = town => (game.possible[town - 1] || []).map(id => routes.get(id))
    .filter(route => route && route.from === town && route.mode !== state.blockedMode && route.points.length >= 2);
  const choices = outgoing(from);
  if (!choices.length) { state.criminalWaitUntil = state.time + 10; return; }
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
  const clue = townData(from);
  clue[0] = state.time;
  clue[1] = chosen.to;
  clue[2] = chosen.mode;
  if (!clue[4] && Math.random() < 0.08) { clue[4] = 1; state.crimes++; pendingMessage = { title: 'Uusi rikos', text: `Professorin jäljiltä ilmoitettiin uudesta rikoksesta kaupungissa ${agentTown(state.criminal)}.` }; }
  startRoute(state.criminal, chosen.id, true);
}

function checkCapture() {
  if (state.criminal.routeId) return false;
  const detective = state.detectives.findIndex(agent => !agent.routeId && agent.town === state.criminal.town);
  if (detective < 0) return false;
  state.finished = true;
  finishReplay(state, 'win', towns);
  localStorage.removeItem(STORAGE_KEY);
  showCaptureEnding(detective + 1);
  return true;
}

function waitForEndingAudio(audio, fallbackSeconds, next, silentDelay = 2200) {
  if (!audio) { trackTimeout(next, silentDelay); return; }
  let stopTimeout = null;
  let complete = false;
  const cleanup = () => {
    stopTimeout?.();
    audio.removeEventListener('ended', finish);
    audio.removeEventListener('error', finish);
    audio.removeEventListener('loadedmetadata', updateTimeout);
    animationStops.delete(cleanup);
  };
  const finish = () => {
    if (complete) return;
    complete = true;
    cleanup();
    next();
  };
  const updateTimeout = () => {
    stopTimeout?.();
    const seconds = Number.isFinite(audio.duration) ? audio.duration + 1.5 : fallbackSeconds;
    stopTimeout = trackTimeout(finish, seconds * 1000);
  };
  animationStops.add(cleanup);
  audio.addEventListener('ended', finish);
  audio.addEventListener('error', finish);
  audio.addEventListener('loadedmetadata', updateTimeout);
  updateTimeout();
}

function showCaptureEnding(detective) {
  view = 'capture';
  const town = towns.get(state.criminal.town);
  const firstFrame = `capt${detective}001`;
  showPanel(`<h2>Professori tavoitettu: ${html(town.name)}</h2>
    <div class="capture-scene"><img class="capture-town" src="${html(imagePath('TWN_OBJ', `#${town.sceneMember}`))}" alt="" />
      <img class="capture-actor" src="${html(imagePath('ACTORS', firstFrame))}" style="${actorFrameStyle(firstFrame, 88, 88, 177, 176)}" alt="Etsivä ${detective} taklaa Professorin" />
      <img class="capture-mouth" alt="" hidden /></div>
    <p class="ending-caption" aria-live="polite">Professori huomaa etsivän.</p>
    <div class="panel-actions"><button id="skip-capture">Jatka uutisiin</button></div>`, `capture-panel agent-${detective}`);
  const actor = overlay.querySelector('.capture-actor');
  const mouth = overlay.querySelector('.capture-mouth');
  const caption = overlay.querySelector('.ending-caption');
  const next = () => { activeAudio?.pause(); showNewsEnding(detective); };
  overlay.querySelector('#skip-capture').addEventListener('click', next);
  const actorFrames = Array.from({ length: 7 }, (_, index) => imagePath('ACTORS', `capt${detective}00${index + 1}`));
  const mouthFrames = Array.from({ length: 4 }, (_, index) => imagePath('ACTORS', `capt0001m${index + 1}`));
  const startDetectiveVoice = () => {
    if (view !== 'capture') return;
    caption.textContent = `Professori on kiinni! Etsivä ${detective} kertoo tapahtuneesta.`;
    const voice = playSound(`a${detective}capt0${1 + Math.floor(Math.random() * 4)}`);
    waitForEndingAudio(voice, 6500, next);
  };
  const finishTackle = () => {
    if (view !== 'capture') return;
    actor.hidden = true;
    caption.textContent = 'Professori on kiinni.';
    waitForEndingAudio(playSound('capture'), 1500, startDetectiveVoice, 800);
  };
  const startTackle = () => {
    if (view !== 'capture') return;
    stopAnimations();
    mouth.hidden = true;
    caption.textContent = `Etsivä ${detective} taklaa Professorin.`;
    if (reducedMotion.matches) {
      setActorFrame(actor, `capt${detective}005`, 88, 88, 177, 176);
      trackTimeout(finishTackle, 900);
      return;
    }
    let frame = 1;
    const advance = () => {
      if (view !== 'capture') return;
      frame++;
      setActorFrame(actor, `capt${detective}00${frame}`, 88, 88, 177, 176);
      trackTimeout(frame < 7 ? advance : finishTackle, 150);
    };
    trackTimeout(advance, detective === 1 ? 400 : 250);
  };
  preloadDecodedImages([...actorFrames, ...mouthFrames]).then(() => {
    if (view !== 'capture') return;
    const voice = playSound(`c1out${1 + Math.floor(Math.random() * 3)}`);
    if (voice && !reducedMotion.matches) {
      let mouthFrame = 0;
      trackInterval(() => {
        mouthFrame = (mouthFrame + 1) % 4;
        setActorFrame(mouth, `capt0001m${mouthFrame + 1}`, 88, 88, 177, 176);
        mouth.hidden = false;
      }, 110);
    }
    waitForEndingAudio(voice, 11500, startTackle);
  });
}

function showIntroNews() {
  const crime = state.scenario;
  const segments = [
    { library: 'INTRO', base: 21, mouth: 24, mouthCount: 5, sound: `intro${crime}1`, label: 'TV-uutiset · Rikostapaus' },
    { library: 'INTRO', static: true },
    { library: 'INTRO', base: 21, inset: 30, mouth: 24, mouthCount: 5, sound: `intro${crime}2`, label: 'TV-uutiset · Professorin rikos' },
    { library: 'INTRO', base: 31, mouth: 32, mouthCount: 5, sound: `intro${crime}3`, label: 'Rikospaikalta' },
    { library: 'INTRO', base: 21, inset: 29, mouth: 24, mouthCount: 5, sound: `intro${crime}4`, label: 'TV-uutiset · Etsivät aloittavat jäljityksen' },
  ];
  showBroadcast('intro', segments, () => { view = 'map'; openCity(); });
}

function showNewsEnding(detective) {
  const titleValue = state.crimes * 2 + state.time / 60 + 6 * (3 - state.level);
  const rank = titleValue < 11 ? 1 : titleValue < 20 ? 2 : titleValue < 38 ? 3 : 4;
  const randomSound = stem => `${stem}${1 + Math.floor(Math.random() * 3)}`;
  const segments = [
    { base: 21, mouth: 24, mouthCount: 5, sound: randomSound('sucess1'), label: 'TV-uutiset · Professori on saatu kiinni' },
    { static: true },
    { base: 21, inset: 29, mouth: 24, mouthCount: 5, sound: randomSound('sucess4'), label: 'Seuraavaksi poliisipäällikön kommentit' },
    { base: 31, mouth: 32, mouthCount: 6, sound: randomSound('sucess2'), label: 'Poliisipäällikön kommentit' },
    { base: 21, mouth: 24, mouthCount: 5, sound: `sucess3${rank}`, label: 'TV-uutiset · Kiitos etsiville' },
  ];
  showBroadcast('news', segments, () => showVictoryResult(detective));
}

function showBroadcast(kind, segments, onDone) {
  view = kind;
  showPanel(`<div class="news-heading"><h2>TV-uutiset</h2><button id="skip-news">${kind === 'intro' ? 'Aloita jäljitys' : 'Näytä tulokset'}</button></div>
    <div class="news-stage" role="img" aria-label="TV-uutislähetys">
      <img class="news-base" alt="" /><img class="news-inset" alt="" hidden /><img class="news-mouth" alt="" hidden />
      <div class="news-lower-third"></div></div>
    <p class="ending-caption" aria-live="polite"></p>`, 'news-panel');
  const stage = overlay.querySelector('.news-stage');
  const base = stage.querySelector('.news-base');
  const inset = stage.querySelector('.news-inset');
  const mouth = stage.querySelector('.news-mouth');
  const lowerThird = stage.querySelector('.news-lower-third');
  const caption = overlay.querySelector('.ending-caption');
  const done = () => { activeAudio?.pause(); onDone(); };
  overlay.querySelector('#skip-news').addEventListener('click', done);
  preloadImages(segments.flatMap(segment => {
    const library = segment.library || 'SUCCESS';
    const mouths = segment.mouth ? Array.from({ length: segment.mouthCount }, (_, i) => segment.mouth + i) : [];
    const members = [segment.base, segment.inset, ...mouths, ...(segment.static ? [11, 12, 13, 14] : [])];
    return members.filter(Boolean).map(member => imagePath(library, `#${member}`));
  }));
  let index = 0;
  const playNext = () => {
    if (view !== kind) return;
    stopAnimations();
    const segment = segments[index++];
    if (!segment) { done(); return; }
    const library = segment.library || 'SUCCESS';
    mouth.hidden = true;
    inset.hidden = true;
    if (segment.static) {
      stage.classList.add('news-static');
      base.hidden = true;
      lowerThird.textContent = '';
      caption.textContent = 'Uutislähetys jatkuu.';
      const noiseFrames = [11, 12, 13, 14];
      let noise = 0;
      stage.style.backgroundImage = `url("${imagePath(library, '#11')}")`;
      if (!reducedMotion.matches) trackInterval(() => {
        noise = (noise + 1) % noiseFrames.length;
        stage.style.backgroundImage = `url("${imagePath(library, `#${noiseFrames[noise]}`)}")`;
      }, 110);
      playSound('brus');
      trackTimeout(playNext, reducedMotion.matches ? 300 : 900);
      return;
    }
    stage.classList.remove('news-static');
    stage.style.backgroundImage = '';
    base.hidden = false;
    base.src = imagePath(library, `#${segment.base}`);
    if (segment.inset) {
      inset.src = imagePath(library, `#${segment.inset}`);
      inset.style.cssText = castFrameStyle(library, segment.inset);
      inset.hidden = false;
    }
    lowerThird.textContent = segment.label;
    caption.textContent = segment.label;
    if (!reducedMotion.matches) {
      let mouthFrame = 0;
      trackInterval(() => {
        mouthFrame = (mouthFrame + 1) % segment.mouthCount;
        const member = segment.mouth + mouthFrame;
        mouth.src = imagePath(library, `#${member}`);
        mouth.style.cssText = castFrameStyle(library, member);
        mouth.hidden = false;
      }, 95);
    }
    const voice = playSound(segment.sound);
    waitForEndingAudio(voice, 18000, playNext);
  };
  playNext();
}

function showVictoryResult(detective) {
  activeAudio?.pause();
  view = 'end';
  const points = (10 - state.crimes) * 350 + (4000 - state.time) + 600 * state.level;
  showPanel(`<h1>Professori on kiinni!</h1><p>Etsivä ${detective} tavoitti hänet kaupungissa ${html(agentTown(state.criminal))}.</p>
    <p>Aika: ${Math.floor(state.time / 60)}:${String(state.time % 60).padStart(2, '0')} · Rikoksia: ${state.crimes} · Pisteet: ${points}</p>
    <div class="panel-actions"><button id="watch-replay">Katso takaa-ajo</button><button id="again">Uusi peli</button></div>`);
  overlay.querySelector('#watch-replay').addEventListener('click', () => showChaseReplay(() => showVictoryResult(detective)));
  overlay.querySelector('#again').addEventListener('click', menu);
}

function showLossResult() {
  view = 'end';
  showPanel('<h1>Professori pääsi pakoon</h1><p>Etsivien aika loppui. Voit aloittaa uuden jäljityksen.</p><div class="panel-actions"><button id="watch-replay">Katso takaa-ajo</button><button id="again">Uusi peli</button></div>');
  overlay.querySelector('#watch-replay').addEventListener('click', () => showChaseReplay(showLossResult));
  overlay.querySelector('#again').addEventListener('click', menu);
}

function drawChaseReplay(replay, replayCanvas, time, mapImage) {
  const ctx = replayCanvas.getContext('2d');
  ctx.clearRect(0, 0, replayCanvas.width, replayCanvas.height);
  if (mapImage?.naturalWidth) ctx.drawImage(mapImage, 0, 0, 540, 1365, 0, 0, 540, 1365);
  else { ctx.fillStyle = '#516b41'; ctx.fillRect(0, 0, 540, 1365); }
  replay.actors.forEach((actor, index) => {
    ctx.beginPath();
    for (const points of replayActorTrail(replay, index, time, routes)) {
      if (!points.length) continue;
      ctx.moveTo(points[0].x, points[0].y);
      for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#101813';
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.strokeStyle = replayColors[index];
    ctx.lineWidth = 9;
    ctx.stroke();
  });
  const positions = replay.actors.map((_, index) => replayActorAt(replay, index, time, routes));
  positions.forEach((position, index) => {
    const neighbors = positions.slice(0, index).filter(other => Math.hypot(other.x - position.x, other.y - position.y) < 20).length;
    const x = position.x + neighbors * 24;
    const y = position.y - neighbors * 20;
    if (time >= replay.endTime && replay.outcome === 'win' &&
        Math.hypot(position.x - positions[3].x, position.y - positions[3].y) < 2) {
      ctx.beginPath(); ctx.arc(position.x, position.y, 28, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff6ad'; ctx.lineWidth = 4; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, 19, 0, Math.PI * 2);
    ctx.fillStyle = '#101813'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fillStyle = replayColors[index]; ctx.fill();
    ctx.fillStyle = '#111710';
    ctx.font = 'bold 19px Verdana'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(index === 3 ? 'P' : String(index + 1), x, y + 1);
  });
}

function showChaseReplay(onClose) {
  const replay = ensureReplay(state, towns);
  view = 'replay';
  const staticView = reducedMotion.matches;
  showPanel(`<h2>Takaa-ajo kartalla</h2>
    <div class="replay-layout"><canvas class="replay-map" width="540" height="1365" role="img" aria-label="Professorin ja kolmen etsivän kulkemat reitit Suomen kartalla"></canvas>
      <div class="replay-details"><div class="replay-legend"><span><i style="--replay-color:${replayColors[0]}">1</i>Etsivä 1</span><span><i style="--replay-color:${replayColors[1]}">2</i>Etsivä 2</span><span><i style="--replay-color:${replayColors[2]}">3</i>Etsivä 3</span><span><i style="--replay-color:${replayColors[3]}">P</i>Professori</span></div>
      ${replay.partial ? '<p class="replay-note">Tallennus aloitettiin ennen kertauksen lisäämistä. Tässä näkyvät vain sen jälkeiset liikkeet.</p>' : ''}
      <p class="replay-time" aria-live="off"></p><progress class="replay-progress" max="100" value="0" aria-label="Takaa-ajon eteneminen"></progress>
      <p class="replay-caption" aria-live="polite"></p>
      <div class="panel-actions">${staticView ? '' : '<button id="replay-restart">Alusta kertaus</button><button id="replay-pause">Tauko</button>'}<button id="replay-close">Takaisin tuloksiin</button></div>
      </div></div>`, 'replay-panel');
  const replayCanvas = overlay.querySelector('.replay-map');
  const timeNode = overlay.querySelector('.replay-time');
  const progressNode = overlay.querySelector('.replay-progress');
  const captionNode = overlay.querySelector('.replay-caption');
  const pauseButton = overlay.querySelector('#replay-pause');
  const moments = replayMoments(replay, routes, towns);
  const startTime = replay.startTime;
  const endTime = replay.endTime ?? state.time;
  const span = Math.max(1, endTime - startTime);
  const durationMs = 20000;
  const mapImage = new Image();
  mapImage.src = imagePath('INTFACE', 'map');
  let elapsed = staticView ? durationMs : 0;
  let startedAt = performance.now();
  let frameId = 0;
  let running = false;
  const stop = () => { cancelAnimationFrame(frameId); running = false; animationStops.delete(stop); };
  const render = () => {
    const progress = Math.min(1, elapsed / durationMs);
    const time = startTime + span * progress;
    drawChaseReplay(replay, replayCanvas, time, mapImage);
    timeNode.textContent = `Peliaika ${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
    progressNode.value = progress * 100;
    const moment = moments.findLast(item => item.time <= time && time - item.time < 100);
    const caption = progress >= 1
      ? replay.outcome === 'win' ? 'Professori jäi kiinni. Tässä koko takaa-ajo!' : 'Professori pääsi pakoon. Etsivät tekivät parhaansa!'
      : moment?.text || 'Neljä kulkijaa, yksi Suomen kartta…';
    if (captionNode.textContent !== caption) captionNode.textContent = caption;
  };
  const animate = now => {
    if (view !== 'replay' || !replayCanvas.isConnected) { stop(); return; }
    elapsed = Math.min(durationMs, now - startedAt);
    render();
    if (elapsed < durationMs) frameId = requestAnimationFrame(animate);
    else { stop(); pauseButton.textContent = 'Toista uudelleen'; }
  };
  const play = () => {
    if (staticView) return;
    if (running) stop();
    startedAt = performance.now() - elapsed;
    running = true;
    animationStops.add(stop);
    pauseButton.textContent = 'Tauko';
    frameId = requestAnimationFrame(animate);
  };
  mapImage.onload = () => { if (view === 'replay' && replayCanvas.isConnected) render(); };
  overlay.querySelector('#replay-restart')?.addEventListener('click', () => {
    elapsed = 0; render(); play();
  });
  pauseButton?.addEventListener('click', () => {
    if (elapsed >= durationMs) { elapsed = 0; render(); play(); return; }
    if (running) { elapsed = Math.min(durationMs, performance.now() - startedAt); stop(); render(); pauseButton.textContent = 'Jatka'; }
    else play();
  });
  overlay.querySelector('#replay-close').addEventListener('click', () => { stop(); onClose(); });
  render();
  if (!staticView) play();
}

function showMessage(message) {
  view = 'message';
  showPanel(`<h2>${html(message.title)}</h2><p>${html(message.text)}</p><button id="message-done">Jatka jäljitystä</button>`);
  overlay.querySelector('#message-done').addEventListener('click', () => { view = 'map'; clearOverlay(); });
  if (message.sound) playSound(message.sound);
}

function events() {
  const { time, level } = state;
  if (time === 50) pendingMessage = { title: 'Faksi päämajasta', text: 'Pitäkää kiirettä! Professori jatkaa pakoaan.' };
  if (time === 100 + 75 * level) {
    state.radarUnlocked = true;
    pendingMessage = { title: 'Erikoislähetys', text: 'Päämaja lähetti tutkaimen. Voit paikantaa Professorin hetkeksi kartalta.' };
  }
  if (time === 1250) pendingMessage = { title: 'Faksi päämajasta', text: `Professorista on saatu havainto: ${agentTown(state.criminal)}.` };
  if (time === 1750) {
    const blocked = [3, 5, 2][Math.floor(Math.random() * 3)];
    state.blockedMode = blocked;
    pendingMessage = { title: 'Faksi päämajasta', text: { 2: 'Rautatieasemat ovat nyt tarkkailussa.', 3: 'Lentokentät ovat nyt tarkkailussa.', 5: 'Satamat ovat nyt tarkkailussa.' }[blocked] };
  }
  if (time === 2250 || time === 2500 + 500 * level) pendingMessage = { title: 'Faksi päämajasta', text: 'Aika käy vähiin. Ottakaa Professori kiinni!' };
  if (time > 2750 + 500 * level) {
    state.finished = true;
    finishReplay(state, 'loss', towns);
    localStorage.removeItem(STORAGE_KEY);
    showLossResult();
  }
}

function tick() {
  if (!state || view !== 'map' || state.finished) return;
  state.time++;
  let detectiveArrived = false;
  for (const agent of state.detectives) detectiveArrived = moveAgent(agent) || detectiveArrived;
  moveAgent(state.criminal, true);
  checkCapture();
  if (state.finished) return;
  if (detectiveArrived && checkStranded()) return;
  if (!state.criminal.routeId && state.time >= state.criminalWaitUntil) chooseCriminalRoute();
  events();
  if (pendingMessage && view === 'map') { const message = pendingMessage; pendingMessage = null; showMessage(message); }
  updateSidebar();
  drawMap();
  if (state.time % 20 === 0) save();
}

canvas.addEventListener('click', event => {
  if (!state || view !== 'map' || performance.now() < suppressMapClickUntil) return;
  const bounds = canvas.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * canvas.width / bounds.width;
  const y = (event.clientY - bounds.top) * canvas.height / bounds.height;
  const touch = event.pointerType === 'touch' || window.matchMedia('(pointer: coarse)').matches;
  const hitRadius = Math.max(20, (touch ? 26 : 20) * canvas.width / bounds.width);
  let selected = -1;
  let closest = hitRadius;
  state.detectives.forEach((agent, index) => {
    const point = agentPosition(agent);
    const distance = Math.hypot(point.x - x, point.y - state.scroll * 10 - y);
    if (distance < closest) { selected = index; closest = distance; }
  });
  if (selected >= 0) { state.selected = selected; updateSidebar(); if (!state.detectives[selected].routeId) openCity(); return; }
  const nearTown = game.towns.find(town => Math.hypot(town.x - x, town.y - state.scroll * 10 - y) < 12);
  if (nearTown) statusNode.textContent = nearTown.name;
});
function scrollMap(delta) {
  if (!state || view !== 'map') return;
  state.scroll = Math.max(1, Math.min(87, state.scroll + delta));
  drawMap();
  save();
}
mapNorthButton.addEventListener('click', () => scrollMap(-8));
mapSouthButton.addEventListener('click', () => scrollMap(8));
canvas.addEventListener('wheel', event => {
  if (!state || view !== 'map') return;
  event.preventDefault();
  scrollMap(Math.sign(event.deltaY) * 3);
}, { passive: false });
canvas.addEventListener('pointerdown', event => {
  if (!state || view !== 'map' || event.button !== 0) return;
  mapDrag = { id: event.pointerId, startY: event.clientY, startScroll: state.scroll, moved: false };
  canvas.setPointerCapture(event.pointerId);
});
function moveMapPointer(event) {
  if (!mapDrag || mapDrag.id !== event.pointerId || !state || view !== 'map') return;
  const distance = mapDrag.startY - event.clientY;
  if (Math.abs(distance) > 6) mapDrag.moved = true;
  if (!mapDrag.moved) return;
  const scale = canvas.height / canvas.getBoundingClientRect().height;
  state.scroll = Math.max(1, Math.min(87, Math.round(mapDrag.startScroll + distance * scale / 10)));
  drawMap();
}
canvas.addEventListener('pointermove', moveMapPointer);
canvas.addEventListener('pointerup', event => {
  if (!mapDrag || mapDrag.id !== event.pointerId) return;
  moveMapPointer(event);
  if (mapDrag.moved) { suppressMapClickUntil = performance.now() + 300; save(); }
  mapDrag = null;
});
canvas.addEventListener('pointercancel', () => { mapDrag = null; });
document.querySelector('#new-game').addEventListener('click', menu);
debugShowProfessorInput.addEventListener('change', () => {
  debugShowProfessor = debugShowProfessorInput.checked;
  localStorage.setItem(DEBUG_STORAGE_KEY, String(debugShowProfessor));
  if (debugShowProfessor) centerProfessorOnMap();
  else updateProfessorBeacon();
});
debugCenterProfessorButton.addEventListener('click', centerProfessorOnMap);
document.addEventListener('click', event => {
  if (debugMenu.open && !debugMenu.contains(event.target)) debugMenu.open = false;
});
for (const eventName of ['pointerdown', 'keydown']) document.addEventListener(eventName, () => {
  if (soundEnabled && cityAmbience?.paused) cityAmbience.play().catch(() => {});
});
document.querySelector('#sound-toggle').addEventListener('click', event => {
  soundEnabled = !soundEnabled;
  if (!soundEnabled) activeAudio?.pause();
  syncCityAmbience();
  event.target.textContent = soundEnabled ? 'Äänet päällä' : 'Äänet pois';
});
radarButton.addEventListener('click', () => {
  if (!state?.radarUnlocked || state.radarCooldown > state.time) return;
  state.radarUntil = state.time + 75;
  state.radarCooldown = state.time + 450 + 100 * state.level;
  state.scroll = Math.max(1, Math.min(87, Math.round((agentPosition(state.criminal).y - 240) / 10)));
  playSound('ping'); updateSidebar(); drawMap(); save();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && (view === 'city' || view === 'dialog')) { view = 'map'; clearOverlay(); }
  if (!state || view !== 'map' || event.target !== canvas) return;
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    scrollMap(event.key === 'ArrowUp' ? -5 : 5);
    event.preventDefault();
  }
  if (/^[123]$/.test(event.key)) {
    const index = Number(event.key) - 1;
    selectDetective(index);
    if (!state.detectives[index].routeId) openCity();
    event.preventDefault();
  }
});

setInterval(tick, 100);
menu();
drawMap();
