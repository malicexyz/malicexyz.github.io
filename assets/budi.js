// DJ Budi: a little jungle house track, played live by the browser. No audio files.
const Budi = (() => {
  const TEMPO = 112, STEP = 60 / TEMPO / 4;
  const TRACKS = ["drums", "bass", "chords", "marimba"];
  const muted = new Set();
  let audio, master, buses, noise, start, next, timer;

  const hz = (note) => 440 * 2 ** ((note - 69) / 12);

  // Am7, Fmaj7, C, G: one bar each
  const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 60, 64, 67], [55, 59, 62, 67]];
  const ROOTS = [33, 29, 36, 31];
  const BASS = [0, null, null, 0, null, null, 12, null, 0, null, null, 7, null, 12, null, null];
  const _ = null;
  const TUNES = [
    [69, _, 72, _, _, 76, _, 74, _, _, 72, _, 69, _, 67, _],
    [69, _, 72, _, _, 74, _, 72, _, _, 69, _, 65, _, _, _],
    [67, _, 72, _, _, 76, _, 79, _, _, 76, _, 74, _, 72, _],
    [74, _, 71, _, _, 74, _, 76, _, 74, _, 71, _, 67, _, _],
    [81, _, 79, _, _, 76, _, 72, _, _, 76, _, 74, _, 72, _],
    [77, _, 76, _, _, 72, _, 69, _, _, 72, _, 74, _, 72, _],
    [76, _, 79, _, _, 84, _, 79, _, _, 76, _, 72, _, 76, _],
    [74, _, 79, _, _, 74, _, 71, _, 74, 76, 74, 71, _, _, _],
  ];

  // One note: an oscillator with a quick attack and a fade out
  const tone = (bus, type, from, at, length, level, to = from) => {
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + length * 0.5);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(bus);
    osc.start(at);
    osc.stop(at + length + 0.02);
  };

  const hiss = (bus, type, frequency, at, length, level) => {
    const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
    source.buffer = noise;
    filter.type = type;
    filter.frequency.value = frequency;
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(gain).connect(bus);
    source.start(at, Math.random() * 0.5, length + 0.02);
  };

  const step = (n, at) => {
    const s = n % 16, bar = Math.floor(n / 16), { drums, bass, chords, marimba } = buses;
    if (s % 4 === 0) tone(drums, "sine", 150, at, 0.28, 0.9, 45);
    if (s % 8 === 4) hiss(drums, "bandpass", 1700, at, 0.16, 1.1);
    if (s % 4 === 2) hiss(drums, "highpass", 8000, at, 0.09, 0.5);
    else if (s % 2 === 1) hiss(drums, "highpass", 9500, at, 0.03, 0.22);
    // bongos
    if (s === 3 || s === 10) tone(drums, "sine", 330, at, 0.12, 0.22, 240);
    if (s === 6 || s === 15) tone(drums, "sine", 220, at, 0.16, 0.25, 165);

    if (BASS[s] !== null) {
      const note = ROOTS[bar % 4] + 12 + BASS[s];
      tone(bass, "triangle", hz(note), at, 0.26, 0.26);
      tone(bass, "sine", hz(note), at, 0.3, 0.14);
    }
    if (s === 2 || s === 5 || s === 10 || s === 13) {
      for (const note of CHORDS[bar % 4]) tone(chords, "sawtooth", hz(note), at, 0.2, 0.12);
    }
    // the tune comes in after four bars
    const note = bar < 4 ? null : TUNES[bar % 8][s];
    if (note) {
      tone(marimba, "sine", hz(note), at, 0.42, 0.42);
      tone(marimba, "sine", hz(note + 24), at, 0.07, 0.2);
    }
  };

  const schedule = () => {
    // a long look ahead, so the beat holds when the tab is in the background
    while (start + next * STEP < audio.currentTime + 1.5) {
      step(next, Math.max(start + next * STEP, audio.currentTime));
      next++;
    }
  };

  const mute = (track, on) => {
    if (on) muted.add(track); else muted.delete(track);
    if (audio) buses[track].gain.setTargetAtTime(on ? 0 : 1, audio.currentTime, 0.02);
  };

  const play = () => {
    if (audio) return;
    audio = new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    const glue = audio.createDynamicsCompressor();
    master = audio.createGain();
    master.gain.value = 0.55;
    master.connect(glue).connect(audio.destination);
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    buses = {};
    for (const track of TRACKS) {
      buses[track] = audio.createGain();
      buses[track].gain.value = muted.has(track) ? 0 : 1;
      if (track === "chords") {
        const soft = audio.createBiquadFilter();
        soft.type = "lowpass";
        soft.frequency.value = 2400;
        buses[track].connect(soft).connect(master);
      } else buses[track].connect(master);
    }
    start = audio.currentTime + 0.1;
    next = 0;
    schedule();
    timer = setInterval(schedule, 200);
  };

  const stop = () => {
    if (!audio) return;
    clearInterval(timer);
    master.gain.setTargetAtTime(0, audio.currentTime, 0.04);
    setTimeout((old) => old.close(), 250, audio);
    audio = null;
  };

  const scratch = () => {
    if (!audio) return;
    const at = audio.currentTime;
    [[0, 500, 2600], [0.09, 2400, 600], [0.2, 500, 3000], [0.27, 2800, 400]].forEach(([wait, from, to]) => {
      const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
      source.buffer = noise;
      filter.type = "bandpass";
      filter.Q.value = 5;
      filter.frequency.setValueAtTime(from, at + wait);
      filter.frequency.exponentialRampToValueAtTime(to, at + wait + 0.08);
      gain.gain.setValueAtTime(0.9, at + wait);
      gain.gain.exponentialRampToValueAtTime(0.001, at + wait + 0.09);
      source.connect(filter).connect(gain).connect(master);
      source.start(at + wait, 0, 0.1);
    });
  };

  return {
    play, stop, mute, scratch,
    isMuted: (track) => muted.has(track),
    get playing() { return Boolean(audio); },
    // how many beats since the start, or -1 when it's quiet
    get beat() { return audio ? Math.max(0, (audio.currentTime - start) / (STEP * 4)) : -1; },
  };
})();
