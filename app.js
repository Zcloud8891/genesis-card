(() => {
  const card = document.getElementById("card");
  const inner = document.getElementById("cardInner");
  const stage = document.getElementById("stage");
  const shadow = document.getElementById("cardShadow");
  const theme = document.getElementById("theme");
  const muteBtn = document.getElementById("muteBtn");
  const shareBtn = document.getElementById("shareBtn");
  const toastEl = document.getElementById("toast");
  const eggCount = document.getElementById("eggCount");
  const underhood = document.getElementById("underhood");
  const goldStamp = document.getElementById("goldStamp");
  const coinLayer = document.getElementById("coinLayer");
  const hint = document.getElementById("hint");

  const EGGS = ["spin", "coins", "konami", "hold", "shake", "hood"];
  const found = new Set(JSON.parse(localStorage.getItem("genesis-002-eggs") || "[]"));

  const state = {
    rx: 0,
    ry: 0,
    vx: 0,
    vy: 0,
    tiltX: 0,
    tiltY: 0,
    dragging: false,
    moved: false,
    pointerId: null,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    downT: 0,
    holdTimer: 0,
    spinAccum: 0,
    animating: false,
    musicStarted: false,
    muted: false,
    golden: localStorage.getItem("genesis-002-gold") === "1",
    coins: new Set(),
    hoodLatched: false,
    hoodSince: 0,
  };

  let audioCtx = null;
  let analyser = null;
  let freq = null;
  let toastTimer = 0;
  let gyroBase = null;
  let lastShake = 0;

  if (state.golden) {
    card.classList.add("golden");
    goldStamp.hidden = false;
  }
  renderEggs();

  function renderEggs() {
    eggCount.textContent = `eggs found ${found.size}/6`;
  }

  function toast(msg) {
    toastEl.hidden = false;
    toastEl.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2800);
  }

  function saveEggs() {
    localStorage.setItem("genesis-002-eggs", JSON.stringify([...found]));
    renderEggs();
  }

  function findEgg(id, message) {
    if (!EGGS.includes(id) || found.has(id)) return false;
    found.add(id);
    saveEggs();
    toast(message);
    chime(true);
    return true;
  }

  function ensureAudio() {
    if (audioCtx) return audioCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    freq = new Uint8Array(analyser.frequencyBinCount);
    try {
      const src = audioCtx.createMediaElementSource(theme);
      src.connect(analyser);
      analyser.connect(audioCtx.destination);
    } catch (err) {
      analyser.connect(audioCtx.destination);
    }
    return audioCtx;
  }

  async function startMusic() {
    if (state.musicStarted) return;
    state.musicStarted = true;
    const ctx = ensureAudio();
    if (ctx && ctx.state === "suspended") {
      try { await ctx.resume(); } catch (err) {}
    }
    theme.muted = state.muted;
    try { await theme.play(); } catch (err) { state.musicStarted = false; }
  }

  function tone(freqHz, dur, gainValue, type) {
    if (state.muted) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freqHz, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(gainValue, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  function chime(bright) {
    tone(bright ? 987 : 784, 0.42, 0.05, "sine");
    setTimeout(() => tone(bright ? 1318 : 1174, 0.5, 0.035, "triangle"), 80);
  }

  function whoosh() {
    if (state.muted) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const dur = 0.28;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      data[i] = (Math.random() * 2 - 1) * (1 - t) * 0.35;
    }
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(420, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(1400, ctx.currentTime + dur);
    filter.Q.value = 0.7;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
  }

  function coinShower() {
    coinLayer.innerHTML = "";
    for (let i = 0; i < 28; i++) {
      const coin = document.createElement("span");
      coin.className = "falling-coin";
      coin.style.left = `${Math.random() * 100}%`;
      coin.style.animationDuration = `${1.4 + Math.random() * 1.2}s`;
      coin.style.animationDelay = `${Math.random() * 0.25}s`;
      coinLayer.appendChild(coin);
    }
    setTimeout(() => { coinLayer.innerHTML = ""; }, 2800);
  }

  function nearestFace(ry) {
    return Math.round(ry / 180) * 180;
  }


  function fitCardToViewport() {
    if (window.innerWidth > 899) {
      card.style.width = "";
      return;
    }
    const top = card.getBoundingClientRect().top + window.scrollY;
    const reserve = 62;
    const availH = Math.max(180, window.innerHeight - top - reserve);
    const byHeight = availH * (750 / 1120);
    const byWidth = Math.min(window.innerWidth * 0.86, 330);
    const width = Math.max(176, Math.min(byWidth, byHeight));
    card.style.width = width.toFixed(1) + "px";
    syncCardSize();
  }

  function syncCardSize() {
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--card-w", `${rect.width}px`);
    card.style.setProperty("--card-h", `${rect.height}px`);
  }


  const frontFace = document.getElementById("frontFace");
  const backFace = document.getElementById("backFace");

  // WebKit can ignore backface-visibility and paint the reverse of the back
  // on top of the front. Hide whichever face is turned away.
  function syncFaces(ry) {
    const norm = ((ry % 360) + 360) % 360;
    const frontFacing = norm < 90 || norm > 270;
    frontFace.style.visibility = frontFacing ? "visible" : "hidden";
    backFace.style.visibility = frontFacing ? "hidden" : "visible";
    frontFace.style.pointerEvents = frontFacing ? "auto" : "none";
    backFace.style.pointerEvents = frontFacing ? "none" : "auto";
  }

  function applyTransform() {
    const rx = state.rx + state.tiltX;
    const ry = state.ry + state.tiltY;
    inner.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
    inner.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
    syncFaces(ry);
    const px = 0.5 + Math.sin(ry * Math.PI / 180) * 0.45;
    const py = 0.5 + Math.sin(rx * Math.PI / 180) * 0.35;
    document.documentElement.style.setProperty("--px", px.toFixed(3));
    document.documentElement.style.setProperty("--py", py.toFixed(3));
    document.documentElement.style.setProperty("--gx", `${(px * 100).toFixed(1)}%`);
    document.documentElement.style.setProperty("--gy", `${(py * 100).toFixed(1)}%`);
    const edge = Math.abs(Math.sin(ry * Math.PI / 180));
    document.documentElement.style.setProperty("--foil", (0.28 + edge * 0.5).toFixed(3));
    shadow.style.setProperty("--shadow-x", `${(Math.sin(ry * Math.PI / 180) * 18).toFixed(1)}px`);
    shadow.style.setProperty("--shadow-s", `${(0.85 + Math.abs(Math.cos(ry * Math.PI / 180)) * 0.25).toFixed(3)}`);

    const face = ((ry % 180) + 180) % 180;
    const fromFace = Math.min(face, 180 - face);
    const showHood = fromFace > 52 && fromFace < 82 && !state.animating;
    underhood.hidden = !showHood;
    if (showHood && state.dragging) {
      if (!state.hoodSince) state.hoodSince = performance.now();
      if (!state.hoodLatched && performance.now() - state.hoodSince > 280) {
        state.hoodLatched = true;
        findEgg("hood", "Under the hood: the hours you kept are the ones that counted.");
      }
    } else {
      state.hoodSince = 0;
      if (!showHood) state.hoodLatched = false;
    }
  }

  function tick() {
    if (!state.dragging && !state.animating) {
      state.ry += state.vy;
      state.rx += state.vx;
      state.vy *= 0.945;
      state.vx *= 0.9;
      state.rx = Math.max(-72, Math.min(72, state.rx));

      const speed = Math.hypot(state.vx, state.vy);
      if (speed < 1.6) {
        const target = nearestFace(state.ry);
        state.vy += (target - state.ry) * 0.08;
        state.vx += (0 - state.rx) * 0.1;
        state.vy *= 0.82;
        state.vx *= 0.82;
      }

      if (Math.abs(state.vy) > 0.4) {
        state.spinAccum += Math.abs(state.vy);
        if (state.spinAccum >= 1080) unlockGolden();
      }
    }
    applyTransform();
    pulseAudio();
    requestAnimationFrame(tick);
  }

  function unlockGolden() {
    if (state.golden) return;
    state.golden = true;
    state.spinAccum = 0;
    card.classList.add("golden");
    goldStamp.hidden = false;
    localStorage.setItem("genesis-002-gold", "1");
    findEgg("spin", "Three full turns. The golden proof is yours.");
    whoosh();
  }

  function pulseAudio() {
    if (!analyser || !freq || theme.paused || state.muted) {
      const idle = 0.04 + Math.sin(performance.now() / 700) * 0.02;
      document.documentElement.style.setProperty("--beat", idle.toFixed(3));
      return;
    }
    analyser.getByteFrequencyData(freq);
    let sum = 0;
    for (let i = 0; i < freq.length; i++) sum += freq[i];
    const level = Math.min(1, (sum / freq.length) / 180);
    document.documentElement.style.setProperty("--beat", level.toFixed(3));
  }

  function flip() {
    const target = nearestFace(state.ry) + 180;
    state.vy = 0;
    state.vx = 0;
    state.animating = true;
    const start = state.ry;
    const delta = target - start;
    const t0 = performance.now();
    whoosh();
    function step(now) {
      const t = Math.min(1, (now - t0) / 520);
      const eased = 1 - Math.pow(1 - t, 3);
      state.ry = start + delta * eased;
      state.rx *= 0.8;
      if (t < 1) requestAnimationFrame(step);
      else {
        state.ry = target;
        state.animating = false;
      }
    }
    requestAnimationFrame(step);
  }

  function isControl(target) {
    return !!(target.closest && target.closest("a, .icon-btn, .claim"));
  }

  function onPointerDown(e) {
    if (isControl(e.target)) return;
    startMusic();
    requestMotion();
    state.dragging = true;
    state.moved = false;
    state.pointerId = e.pointerId;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.lastT = performance.now();
    state.downT = state.lastT;
    state.downTarget = e.target;
    state.vx = 0;
    state.vy = 0;
    clearTimeout(state.holdTimer);
    state.holdTimer = setTimeout(() => {
      if (state.dragging && !state.moved) {
        findEgg("hold", "Held still. Two cents: the pause is where the hour comes back.");
        hint.textContent = "You found a quiet one.";
      }
    }, 700);
  }

  function onPointerMove(e) {
    if (!state.dragging || e.pointerId !== state.pointerId) {
      if (e.pointerType === "mouse" && !state.dragging) {
        const rect = stage.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        state.tiltY = nx * 16;
        state.tiltX = -ny * 12;
      }
      return;
    }
    const now = performance.now();
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    if (Math.hypot(e.clientX - state.lastX, e.clientY - state.lastY) > 0) {
      if (Math.hypot(dx, dy) > 7) {
        state.moved = true;
        clearTimeout(state.holdTimer);
        try { card.setPointerCapture(e.pointerId); } catch (err) {}
      }
    }
    const dt = Math.max(16, now - state.lastT);
    state.ry += dx * 0.42;
    state.rx -= dy * 0.32;
    state.rx = Math.max(-72, Math.min(72, state.rx));
    state.vy = (dx * 0.42) / (dt / 16);
    state.vx = (-dy * 0.32) / (dt / 16);
    state.spinAccum += Math.abs(dx * 0.42);
    if (state.spinAccum >= 1080) unlockGolden();
    if (Math.abs(dx) > 10 && Math.random() < 0.08) tone(640 + Math.abs(dx) * 8, 0.08, 0.012, "sine");
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.lastT = now;
  }

  function onPointerUp(e) {
    if (!state.dragging || (e.pointerId !== state.pointerId && state.pointerId !== null)) return;
    state.dragging = false;
    state.pointerId = null;
    clearTimeout(state.holdTimer);
    const held = performance.now() - state.downT;
    const coin = state.downTarget && state.downTarget.closest && state.downTarget.closest(".coin-hit");
    if (!state.moved && held < 700 && coin) {
      tapCoin(coin.id === "coinA" ? "a" : "b");
    } else if (!state.moved && held < 700) {
      flip();
    } else if (state.moved && Math.hypot(state.vx, state.vy) > 8) {
      whoosh();
    }
  }

  let motionAsked = false;
  const tiltBtn = document.getElementById("tiltBtn");


  function isIOS() {
    const ua = navigator.userAgent || "";
    return /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function needsMotionPermission() {
    const DOE = window.DeviceOrientationEvent;
    const DME = window.DeviceMotionEvent;
    return !!((DOE && typeof DOE.requestPermission === "function") || (DME && typeof DME.requestPermission === "function"));
  }

  function showTiltPrompt(show) {
    if (!tiltBtn) return;
    tiltBtn.hidden = !show;
  }

  async function requestMotion() {
    if (motionAsked) return;
    const DOE = window.DeviceOrientationEvent;
    const DME = window.DeviceMotionEvent;
    let granted = true;
    if (DOE && typeof DOE.requestPermission === "function") {
      motionAsked = true;
      try {
        const res = await DOE.requestPermission();
        granted = res === "granted";
        if (granted) hint.textContent = "Tilt the phone. The foil follows.";
      } catch (err) {
        granted = false;
        motionAsked = false;
      }
    }
    if (DME && typeof DME.requestPermission === "function") {
      motionAsked = true;
      try {
        const res = await DME.requestPermission();
        if (res !== "granted") granted = false;
      } catch (err) {
        granted = false;
      }
    }
    if (isIOS() && needsMotionPermission()) showTiltPrompt(!granted);
  }

  if (isIOS() && needsMotionPermission()) showTiltPrompt(true);
  if (tiltBtn) {
    tiltBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      motionAsked = false;
      startMusic();
      requestMotion();
    });
  }

  function onOrient(e) {
    if (e.beta == null || e.gamma == null) return;
    if (!gyroBase) gyroBase = { beta: e.beta, gamma: e.gamma };
    const tiltY = Math.max(-18, Math.min(18, (e.gamma - gyroBase.gamma) * 0.7));
    const tiltX = Math.max(-14, Math.min(14, (e.beta - gyroBase.beta) * 0.55));
    if (!state.dragging) {
      state.tiltY = tiltY;
      state.tiltX = tiltX;
    }
  }

  function onShake(e) {
    const a = e.accelerationIncludingGravity || e.acceleration;
    if (!a || a.x == null) return;
    const mag = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
    const now = performance.now();
    if (mag > 24 && now - lastShake > 1200) {
      lastShake = now;
      findEgg("shake", "Shaken loose: a spare hour is still an hour.");
      coinShower();
    }
  }

  const konami = ["ArrowUp","ArrowUp","ArrowDown","ArrowDown","ArrowLeft","ArrowRight","ArrowLeft","ArrowRight","b","a"];
  let konamiAt = 0;
  function onKey(e) {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === konami[konamiAt]) konamiAt += 1;
    else konamiAt = key === konami[0] ? 1 : 0;
    if (konamiAt === konami.length) {
      konamiAt = 0;
      findEgg("konami", "Old code, new card. The secret was patience.");
    }
    if (e.key === " " || e.key === "Enter") {
      if (document.activeElement === card) {
        e.preventDefault();
        startMusic();
        flip();
      }
    }
  }

  function tapCoin(which) {
    startMusic();
    state.coins.add(which);
    chime(false);
    if (state.coins.size >= 2) {
      coinShower();
      findEgg("coins", "Both coins rang. Two cents, paid in gold.");
    }
  }

  muteBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    state.muted = !state.muted;
    theme.muted = state.muted;
    muteBtn.setAttribute("aria-pressed", state.muted ? "true" : "false");
    muteBtn.textContent = state.muted ? "Unmute" : "Mute";
    muteBtn.setAttribute("aria-label", state.muted ? "Unmute music" : "Mute music");
    if (!state.muted) startMusic();
  });

  shareBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    const payload = {
      title: "GENESIS No. 002 · Two Cent Philosophy",
      text: "Turn the card. The hours are the point.",
      url: location.href,
    };
    try {
      if (navigator.share) await navigator.share(payload);
      else {
        await navigator.clipboard.writeText(location.href);
        toast("Link copied.");
      }
    } catch (err) {
      try {
        await navigator.clipboard.writeText(location.href);
        toast("Link copied.");
      } catch (err2) {
        toast(location.href);
      }
    }
  });

  document.getElementById("coinA").addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  document.getElementById("coinB").addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  const REF = "https://grok.com/refer/bot?code=H3K54K4WV6T6";
  const claimInCard = document.getElementById("claimBtn");
  if (claimInCard) {
    claimInCard.addEventListener("pointerdown", (e) => { e.stopPropagation(); });
    claimInCard.addEventListener("pointerup", (e) => {
      e.stopPropagation();
      e.preventDefault();
      window.open(REF, "_blank", "noopener");
    });
    claimInCard.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); });
  }
  card.addEventListener("pointerdown", onPointerDown);
  card.addEventListener("pointermove", onPointerMove);
  card.addEventListener("pointerup", onPointerUp);
  card.addEventListener("pointercancel", onPointerUp);
  stage.addEventListener("pointermove", onPointerMove);
  window.addEventListener("deviceorientation", onOrient);
  window.addEventListener("devicemotion", onShake);
  window.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) theme.pause();
    else if (state.musicStarted && !state.muted) theme.play().catch(() => {});
  });

  function drawStars() {
    const canvas = document.getElementById("stars");
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    function resize() {
      canvas.width = Math.floor(innerWidth * dpr);
      canvas.height = Math.floor(innerHeight * dpr);
    }
    resize();
    window.addEventListener("resize", resize);
    const stars = Array.from({ length: 90 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 1.4 + 0.2,
      a: Math.random(),
      s: 0.002 + Math.random() * 0.006,
    }));
    function frame(t) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const star of stars) {
        const tw = 0.35 + Math.abs(Math.sin(t * star.s + star.a * 6)) * 0.65;
        ctx.fillStyle = `rgba(244, 247, 251, ${tw})`;
        ctx.beginPath();
        ctx.arc(star.x * canvas.width, star.y * canvas.height, star.r * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  window.__genesis = {
    state,
    found,
    flip,
    findEgg,
    unlockGolden,
    startMusic,
    tapCoin,
    shake() { findEgg("shake", "Shaken loose: a spare hour is still an hour."); coinShower(); },
    audioPlaying() { return !theme.paused && !theme.ended; },
    muted() { return state.muted; },
  };

  drawStars();
  fitCardToViewport();
  window.addEventListener("resize", fitCardToViewport);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", fitCardToViewport);
  applyTransform();
  requestAnimationFrame(tick);
})();
