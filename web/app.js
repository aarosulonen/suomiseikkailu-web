const canvas = document.querySelector('#map');
const context = canvas.getContext('2d');
const destinationHighlight = document.querySelector('#destination-highlight');
const overlay = document.querySelector('#overlay');
const detectiveList = document.querySelector('#detectives');
const statusNode = document.querySelector('#status');
const clockNode = document.querySelector('#clock');
const radarButton = document.querySelector('#radar');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const game = await fetch('./game-data.json?v=5').then(response => {
  if (!response.ok) throw new Error('Peliaineistoa ei voitu ladata. Käynnistä paikallinen verkkopalvelin.');
  return response.json();
});
const towns = new Map(game.towns.map(town => [town.id, town]));
const routes = new Map(game.routes.map(route => [route.id, route]));
const imageCache = new Map();
const STORAGE_KEY = 'suomi-seikkailu-prototype-v1';
const levelMoney = { 1: 5000, 2: 1400, 3: 900 };
const waitByLevel = { 1: 54, 2: 35, 3: 20 };
const markerColors = ['#d71b38', '#2686c3', '#1fa25c'];
let state = null;
let view = 'menu';
let dialog = null;
let activeAudio = null;
let soundEnabled = true;
let draggingY = null;
let pendingMessage = null;
let previewScroll = null;
const animationStops = new Set();

function html(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function imagePath(library, name) {
  const path = game.assets[`${library.toLowerCase()}:${String(name).toLowerCase()}`];
  return path ? `${path}?v=5` : undefined;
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

function trackInterval(callback, delay) {
  const timer = setInterval(callback, delay);
  const stop = () => {
    clearInterval(timer);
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
  activeAudio.play().catch(() => {});
  return activeAudio;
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
}

function showPanel(markup, panelClass = '') {
  clearDestinationPreview();
  stopAnimations();
  overlay.innerHTML = `<div class="panel ${panelClass}">${markup}</div>`;
  overlay.classList.toggle('map-overlay', panelClass.includes('city-panel') || panelClass.includes('dialog-panel'));
  overlay.classList.remove('hidden');
}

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
  view = 'map';
  selectDetective(state.selected);
  // The original game opens a detective's first town view after the news intro.
  openCity();
}

function menu() {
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
      view = 'map';
      clearOverlay();
      updateSidebar();
      drawMap();
    } catch {
      localStorage.removeItem(STORAGE_KEY);
      menu();
    }
  });
}

function updateSidebar() {
  if (!state) return;
  clockNode.textContent = `${Math.floor(state.time / 60)}:${String(state.time % 60).padStart(2, '0')}`;
  detectiveList.innerHTML = state.detectives.map((agent, index) => `<button class="detective agent-${index + 1} ${index === state.selected ? 'active' : ''}" data-index="${index}">
    <img class="detective-icon" src="${html(imagePath('INTFACE', `goto${index + 1}_1`))}" alt="" />
    <span class="detective-details"><b>Etsivä ${index + 1}</b><small>${html(agent.routeId ? `Matkalla: ${towns.get(routes.get(agent.routeId)?.to)?.name || '?'}` : agentTown(agent))}</small><small class="money">${agent.money} mk</small></span></button>`).join('');
  detectiveList.querySelectorAll('[data-index]').forEach(button => button.addEventListener('click', () => {
    const index = Number(button.dataset.index);
    selectDetective(index);
    if (!state.detectives[index].routeId && view === 'map') openCity();
  }));
  radarButton.disabled = !state.radarUnlocked || state.radarCooldown > state.time || state.radarUntil > state.time;
  radarButton.textContent = !state.radarUnlocked ? 'Tutkain (odottaa)' : state.radarCooldown > state.time ? 'Tutkain latautuu' : 'Paikanna Professori';
  statusNode.textContent = state.criminal.routeId ? 'Professori on liikkeellä. Etsi vihjeitä kaupungeista.' : 'Professori voi vaihtaa kaupunkia milloin tahansa.';
}

function drawMap() {
  context.clearRect(0, 0, canvas.width, canvas.height);
  const map = loadImage(imagePath('INTFACE', 'map'));
  if (map) context.drawImage(map, 0, -state?.scroll * 10 || 0);
  if (!state) return;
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
    const radius = index === state.selected ? 11 : 9;
    context.fillStyle = '#10140e'; context.fillRect(position.x - radius - 2, y - radius - 2, radius * 2 + 4, radius * 2 + 4);
    context.fillStyle = markerColors[index]; context.fillRect(position.x - radius, y - radius, radius * 2, radius * 2);
    context.fillStyle = '#122018'; context.fillRect(position.x - radius + 3, y - radius + 3, radius * 2 - 6, radius * 2 - 6);
    context.font = 'bold 13px Verdana'; context.fillStyle = '#fff1ba'; context.textAlign = 'center';
    context.textBaseline = 'middle'; context.fillText(String(index + 1), position.x, y + 1);
  });
  if (state.radarUntil > state.time) {
    const position = agentPosition(state.criminal);
    const y = position.y - state.scroll * 10;
    context.beginPath(); context.arc(position.x, y, 16, 0, Math.PI * 2);
    context.strokeStyle = '#ff3648'; context.lineWidth = 4; context.stroke();
    context.font = 'bold 21px Verdana'; context.fillStyle = '#ff3648'; context.fillText('!', position.x, y);
  }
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

function lingoNumber(value) {
  const match = String(value ?? '').match(/^\s*([+-]?)\s*(\d+)/);
  return match ? Number(`${match[1]}${match[2]}`) : null;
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
    scene.querySelectorAll('.person').forEach(button => { button.inert = false; });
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
    return `<button class="person" data-dialog="${actor.dialog}" data-sprite="${actor.sprite}" data-x="${actor.x}" data-y="${actor.y}" data-scene="${town.sceneMember}" aria-label="Puhu henkilölle ${index + 1}" ${announce ? 'inert' : ''} style="${townPersonStyle(actor.x, actor.y, town.sceneMember, member)}">
      <img src="${html(sprite)}" alt="" /></button>`;
  };
  showPanel(`<div class="city-head"><div><h2>${html(town.name)}</h2><p>Etsivä ${state.selected + 1} · ${agent.money} mk</p></div><button id="back-map">Takaisin kartalle</button></div>
    <div class="scene"><img src="${html(scene)}" alt="Kaupunkinäkymä: ${html(town.name)}" />${people.map(personButton).join('')}
      ${announce ? '<div class="arrival" role="button" tabindex="0" aria-label="Ohita saapumisanimaatio"><img class="arrival-base" alt="" /><img class="arrival-mouth" alt="" hidden /></div>' : ''}</div>`, `city-panel agent-${state.selected + 1}`);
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

function allowedReply(reply) {
  const parts = reply.condition.split(',').map(part => part.trim().toLowerCase());
  const agent = state.detectives[state.selected];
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
  const replies = current.replies.filter(allowedReply);
  const portrait = imagePath('ACTORS', current.actor);
  const mouth = imagePath('ACTORS', `${current.actor}m1`);
  showPanel(`<div class="dialog-head"><h2>${html(agentTown(state.detectives[state.selected]))}</h2><button id="end-dialog">Lopeta keskustelu</button></div>
    <div class="dialog-layout">${portrait ? `<div class="portrait-stage"><img class="dialog-portrait" src="${html(portrait)}" alt="Keskustelukumppani" />${mouth ? `<img class="portrait-mouth" src="${html(mouth)}" style="${actorFrameStyle(`${current.actor}m1`)}" alt="" hidden />` : ''}</div>` : ''}
      <div class="dialog-body"><div class="dialog-text">${html(current.text)}</div>
        <div class="reply-list">${replies.map((reply, index) => {
          const destination = replyDestination(reply, pages);
          return `<button data-reply="${index}" ${destination ? `data-destination="${destination}"` : ''}>${html(reply.text)}</button>`;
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
    if (command === 'money') agent.money += lingoNumber(value) || 0;
    if (command === 'movement') movement = lingoNumber(value) || 0;
    if (command === 'info_source') townData(agent.town)[3] = value;
    if (command === 'disappear') townData(agent.town)[5] = lingoNumber(value) || 0;
    if (command === 'link') nextPage = value;
  }
  if (movement && (nextPage === '#movement' || !nextPage)) {
    if (!startRoute(agent, movement)) {
      openDialog(dialog.id, dialog.page);
      return;
    }
    view = 'map'; clearOverlay(); updateSidebar(); save(); return;
  }
  if (nextPage === '#town') { openCity(false); return; }
  if (nextPage === '#movement') { view = 'map'; clearOverlay(); return; }
  if (nextPage && Number.isInteger(Number(nextPage))) { openDialog(dialog.id, Number(nextPage)); return; }
  openCity(false);
}

function startRoute(agent, routeId, quiet = false) {
  const route = routes.get(routeId);
  if (!route || route.from !== agent.town || route.points.length < 2) return false;
  agent.routeId = routeId;
  agent.waypoint = 1;
  agent.x = route.points[0][0] / 100;
  agent.y = route.points[0][1] / 100 - 10;
  if (!quiet) playSound(`move${route.mode}`);
  return true;
}

function moveAgent(agent, isCriminal = false) {
  if (!agent.routeId) return;
  const route = routes.get(agent.routeId);
  if (!route) { agent.routeId = 0; return; }
  let allowance = route.speed / 100;
  while (allowance > 0 && agent.routeId) {
    const point = route.points[agent.waypoint];
    if (!point) {
      agent.routeId = 0;
      agent.town = route.to;
      agent.waypoint = 0;
      const destination = towns.get(route.to);
      agent.x = destination.x; agent.y = destination.y;
      if (isCriminal) criminalArrived();
      else playSound(`a${state.detectives.indexOf(agent) + 1}_ready${Math.ceil(Math.random() * 3)}`);
      break;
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
}

function criminalArrived() {
  const clue = townData(state.criminal.town);
  if (clue[3]) {
    pendingMessage = { title: 'Puhelu', text: 'Paikallinen tietolähde ilmoitti havainnosta. Professori on tullut kaupunkiin!', sound: clue[3] };
    clue[3] = 0;
  }
  state.criminalHistory ??= [];
  state.criminalHistory.push(state.criminal.town);
  if (state.criminalHistory.length > 7) state.criminalHistory.shift();
  state.criminalWaitUntil = state.time + waitByLevel[state.level];
}

function chooseCriminalRoute() {
  const from = state.criminal.town;
  const choices = (game.possible[from - 1] || []).map(id => routes.get(id))
    .filter(route => route && route.from === from && route.mode !== state.blockedMode && route.points.length >= 2);
  if (!choices.length) { state.criminalWaitUntil = state.time + 10; return; }
  const byDestination = new Map();
  const modePenalty = movement => movement.mode === 3 || movement.mode === 5 ? 10 : 0;
  for (const route of choices) {
    const current = byDestination.get(route.to);
    if (!current || modePenalty(route) < modePenalty(current)) byDestination.set(route.to, route);
  }
  const history = state.criminalHistory || [];
  const score = route => {
    const occupied = state.detectives.filter(agent => !agent.routeId && agent.town === route.to).length;
    const incoming = state.detectives.filter(agent => agent.routeId && routes.get(agent.routeId)?.to === route.to).length;
    const neighboringTowns = new Set((game.possible[route.to - 1] || []).map(id => routes.get(id)?.to));
    const nearby = state.detectives.filter(agent => !agent.routeId && neighboringTowns.has(agent.town)).length;
    const lastVisit = history.lastIndexOf(route.to);
    const visitsAgo = lastVisit < 0 ? Infinity : history.length - 1 - lastVisit;
    const recentPenalty = visitsAgo > 0 && visitsAgo <= 6 ? (7 - visitsAgo) * 4 : 0;
    return -neighboringTowns.size * 0.5 - occupied * 200 - incoming * 200
      - nearby * 10 - modePenalty(route) - recentPenalty;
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
  if (state.criminal.routeId) return;
  const detective = state.detectives.findIndex(agent => !agent.routeId && agent.town === state.criminal.town);
  if (detective < 0) return;
  state.finished = true;
  localStorage.removeItem(STORAGE_KEY);
  view = 'end';
  const points = (10 - state.crimes) * 350 + (4000 - state.time) + 600 * state.level;
  showPanel(`<h1>Professori on kiinni!</h1><p>Etsivä ${detective + 1} tavoitti hänet kaupungissa ${html(agentTown(state.criminal))}.</p>
    <p>Aika: ${Math.floor(state.time / 60)}:${String(state.time % 60).padStart(2, '0')} · Rikoksia: ${state.crimes} · Pisteet: ${points}</p>
    <button id="again">Uusi peli</button>`);
  overlay.querySelector('#again').addEventListener('click', menu);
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
    localStorage.removeItem(STORAGE_KEY);
    view = 'end';
    showPanel('<h1>Professori pääsi pakoon</h1><p>Etsivien aika loppui. Voit aloittaa uuden jäljityksen.</p><button id="again">Uusi peli</button>');
    overlay.querySelector('#again').addEventListener('click', menu);
  }
}

function tick() {
  if (!state || view !== 'map' || state.finished) return;
  state.time++;
  for (const agent of state.detectives) moveAgent(agent);
  moveAgent(state.criminal, true);
  checkCapture();
  if (state.finished) return;
  if (!state.criminal.routeId && state.time >= state.criminalWaitUntil) chooseCriminalRoute();
  events();
  if (pendingMessage && view === 'map') { const message = pendingMessage; pendingMessage = null; showMessage(message); }
  updateSidebar();
  drawMap();
  if (state.time % 20 === 0) save();
}

canvas.addEventListener('click', event => {
  if (!state || view !== 'map' || draggingY !== null) return;
  const bounds = canvas.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * canvas.width / bounds.width;
  const y = (event.clientY - bounds.top) * canvas.height / bounds.height;
  const selected = state.detectives.findIndex(agent => { const point = agentPosition(agent); return Math.hypot(point.x - x, point.y - state.scroll * 10 - y) < 20; });
  if (selected >= 0) { state.selected = selected; updateSidebar(); if (!state.detectives[selected].routeId) openCity(); return; }
  const nearTown = game.towns.find(town => Math.hypot(town.x - x, town.y - state.scroll * 10 - y) < 12);
  if (nearTown) statusNode.textContent = nearTown.name;
});
canvas.addEventListener('wheel', event => {
  if (!state || view !== 'map') return;
  event.preventDefault();
  state.scroll = Math.max(1, Math.min(87, state.scroll + Math.sign(event.deltaY) * 3));
  drawMap();
}, { passive: false });
canvas.addEventListener('pointerdown', event => { draggingY = event.clientY; });
canvas.addEventListener('pointerup', event => {
  if (!state || draggingY === null || view !== 'map') { draggingY = null; return; }
  const difference = draggingY - event.clientY;
  if (Math.abs(difference) > 8) { state.scroll = Math.max(1, Math.min(87, state.scroll + Math.round(difference / 10))); drawMap(); }
  draggingY = null;
});
document.querySelector('#new-game').addEventListener('click', menu);
document.querySelector('#sound-toggle').addEventListener('click', event => {
  soundEnabled = !soundEnabled;
  if (!soundEnabled) activeAudio?.pause();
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
  if (!state || view !== 'map') return;
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    state.scroll = Math.max(1, Math.min(87, state.scroll + (event.key === 'ArrowUp' ? -3 : 3)));
    drawMap(); event.preventDefault();
  }
});

setInterval(tick, 100);
menu();
drawMap();
