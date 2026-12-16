import { replayActorAt, replayActorTrail, replayMoments } from './replay.mjs';

const replayColors = ['#ff5168', '#5ac7ff', '#60e292', '#ffe06f'];

function drawChaseReplay(replay, replayCanvas, time, mapImage, routes) {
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

export function renderReplay({
  replay, towns, routes, overlay, showPanel, animationStops, onClose, staticView, mapPath, endTime,
}) {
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
  const span = Math.max(1, endTime - startTime);
  const durationMs = 20000;
  const mapImage = new Image();
  mapImage.src = mapPath;
  let elapsed = staticView ? durationMs : 0;
  let startedAt = performance.now();
  let frameId = 0;
  let running = false;
  const stop = () => { cancelAnimationFrame(frameId); running = false; animationStops.delete(stop); };
  const render = () => {
    const progress = Math.min(1, elapsed / durationMs);
    const time = startTime + span * progress;
    drawChaseReplay(replay, replayCanvas, time, mapImage, routes);
    timeNode.textContent = `Peliaika ${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
    progressNode.value = progress * 100;
    const moment = moments.findLast(item => item.time <= time && time - item.time < 100);
    const caption = progress >= 1
      ? replay.outcome === 'win' ? 'Professori jäi kiinni. Tässä koko takaa-ajo!' : 'Professori pääsi pakoon. Etsivät tekivät parhaansa!'
      : moment?.text || 'Neljä kulkijaa, yksi Suomen kartta…';
    if (captionNode.textContent !== caption) captionNode.textContent = caption;
  };
  const animate = now => {
    if (!replayCanvas.isConnected) { stop(); return; }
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
  mapImage.onload = () => { if (replayCanvas.isConnected) render(); };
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
