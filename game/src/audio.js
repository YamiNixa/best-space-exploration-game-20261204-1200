// Starfall Survey — tiny synthesized sound effects (WebAudio, no audio files).
// Every sound is generated in code, so the game needs no network and no assets.
(function () {
  var ctx = null;
  var muted = false;

  function ensureCtx() {
    if (ctx) return ctx;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    var ac = ensureCtx();
    if (!ac) return;
    try {
      if (ac.state === 'suspended') ac.resume();
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      var t = ac.currentTime;
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      gain.gain.setValueAtTime(vol || 0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch (e) { /* sound is optional; never break the game */ }
  }

  window.Sfx = {
    unlock: function () { ensureCtx(); },
    toggleMute: function () { muted = !muted; return muted; },
    isMuted: function () { return muted; },
    thrust: function () { tone(90, 0.09, 'sawtooth', 0.025, 70); },
    scanTick: function () { tone(1180, 0.05, 'square', 0.03); },
    scanDone: function () {
      tone(523, 0.12, 'sine', 0.09);
      setTimeout(function () { tone(784, 0.16, 'sine', 0.09); }, 110);
      setTimeout(function () { tone(1046, 0.22, 'sine', 0.08); }, 230);
    },
    hit: function () { tone(160, 0.18, 'sawtooth', 0.1, 55); },
    dock: function () { tone(392, 0.1, 'sine', 0.07); setTimeout(function () { tone(587, 0.14, 'sine', 0.07); }, 100); },
    click: function () { tone(660, 0.05, 'sine', 0.05); },
    win: function () {
      var notes = [523, 659, 784, 1046, 1318];
      notes.forEach(function (n, i) {
        setTimeout(function () { tone(n, 0.28, 'triangle', 0.09); }, i * 140);
      });
    },
    lose: function () {
      tone(330, 0.3, 'sawtooth', 0.07, 110);
      setTimeout(function () { tone(220, 0.45, 'sawtooth', 0.07, 70); }, 220);
    }
  };
})();
