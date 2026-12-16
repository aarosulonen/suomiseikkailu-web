export function createAudio(imagePath) {
  let activeAudio = null;
  let cityAmbience = null;
  let ambientTownId = 0;
  let soundEnabled = true;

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

  function setTown(town) {
    const townId = soundEnabled ? town : 0;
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

  function pause() {
    activeAudio?.pause();
  }

  function toggle() {
    soundEnabled = !soundEnabled;
    if (!soundEnabled) pause();
    return soundEnabled;
  }

  function resumeAmbience() {
    if (soundEnabled && cityAmbience?.paused) cityAmbience.play().catch(() => {});
  }

  return { playSound, setTown, pause, toggle, resumeAmbience };
}
