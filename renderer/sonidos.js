// Sonidos sintetizados (sin archivos externos).
(function () {
  let ctx;
  function nota(freq, inicio, dur, tipo = 'sine', vol = 0.18) {
    ctx = ctx || new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = tipo; o.frequency.value = freq;
    const t = ctx.currentTime + inicio;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  window.Sonidos = {
    acierto() { nota(660, 0, 0.15); nota(880, 0.12, 0.25); },
    fallo() { nota(220, 0, 0.25, 'square', 0.08); nota(180, 0.2, 0.35, 'square', 0.08); },
    bloqueBien() { [523, 659, 784, 1047].forEach((f, i) => nota(f, i * 0.13, 0.3, 'triangle', 0.2)); nota(1047, 0.6, 0.6, 'triangle', 0.2); },
    bloqueMal() { [392, 349, 311, 262].forEach((f, i) => nota(f, i * 0.22, 0.35, 'sawtooth', 0.07)); },
    campana() { nota(988, 0, 0.8, 'sine', 0.2); nota(1319, 0.05, 0.9, 'sine', 0.1); },
  };
})();
