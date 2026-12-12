(() => {
  const portrait = document.querySelector(".portrait");
  const image = portrait.querySelector("img");
  const layer = portrait.querySelector(".gaze");
  const ctx = layer.getContext("2d");
  const motion = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  if (!ctx) return;

  // In the original 512 × 750 coordinates. Each iris includes the dark limbus,
  // both reflections, pupil and cyan lower arc. The aperture stays on the face.
  const eyes = [
    {
      x: 181, y: 359,
      iris: new Path2D(`M-15 -31 Q-17 -22 -20 -19
        C-23 -14 -24 -6 -23.5 2 Q-23 9 -20 13
        C-18 18 -13 24 -9 26 Q-4 28 3 26.5
        Q12 26.5 16 23 C22 17 23.5 8 22.8 -2
        Q22.5 -13 17 -18 Q13 -24 10 -31 Z`),
      lid: new Path2D(`M-33 -13.5 Q-27 -18 -20 -20
        Q-4 -25 12 -21 Q17 -19.8 22 -16
        L31 -7 Q34 8 23 22 Q12 33 -13 30
        Q-31 24 -33 2 Z`),
      white: new Path2D(`M-23 -24 L-25 -9 Q-26 14 -17 22
        Q-12 30 4 28 Q24 28 24.5 5 L24 -22 Z`)
    },
    {
      x: 298, y: 357,
      iris: new Path2D(`M-15 -31 Q-18 -22 -20 -17
        Q-24.5 -9 -24 2 Q-24 16 -16 23
        C-13 28 -6 28 4 28 Q12 28 16 23
        C23 17 26 7 25.6 -2 Q25 -13 20 -17 Q15 -24 11 -31 Z`),
      lid: new Path2D(`M-32 -13.5 Q-25 -18.5 -16 -20
        Q1 -24.2 19 -17.5 Q27 -14 32 -9
        Q34 4 27 16 Q20 31 5 31 L-14 31
        Q-33 18 -33 2 Z`),
      white: new Path2D(`M-23 -24 Q-29 6 -22 19
        Q-16 30 -2 29.5 Q19 31 24 15 Q31 1 23 -23 Z`)
    }
  ];

  function prepare(eye) {
    // Draw from the same local image without reading pixels back from file://.
    const tile = document.createElement("canvas");
    tile.width = tile.height = 128;
    const g = tile.getContext("2d");
    g.setTransform(2, 0, 0, 2, 64, 64);
    g.clip(eye.iris);
    g.drawImage(image, -eye.x, -eye.y);
    // Extend the shade above the glints so looking down leaves no light seam.
    g.fillStyle = "#060616";
    g.fillRect(-25, -32, 50, 8);
    eye.tile = tile;
  }

  function draw(eye, dx, dy) {
    ctx.save();
    ctx.translate(eye.x - 128, eye.y - 320);
    ctx.clip(eye.lid);
    // Cover the entire original iris before placing a single moving texture.
    // Match the cool lash shadow and the warm white near the cheek.
    const white = ctx.createLinearGradient(0, -22, 0, 29);
    white.addColorStop(0, "#a29aa9");
    white.addColorStop(.16, "#ded9e0");
    white.addColorStop(.36, "#fffefa");
    white.addColorStop(.82, "#fffaf5");
    white.addColorStop(1, "#fff0e7");
    ctx.fillStyle = white;
    ctx.strokeStyle = white;
    ctx.lineJoin = "round";
    ctx.globalAlpha = .25;
    ctx.lineWidth = 6;
    ctx.stroke(eye.white);
    ctx.globalAlpha = .38;
    ctx.lineWidth = 3;
    ctx.stroke(eye.white);
    ctx.globalAlpha = 1;
    ctx.fill(eye.white);
    ctx.save();
    ctx.translate(dx, dy);
    // A little foreshortening at the far sides keeps the rim inside the lashes.
    ctx.scale(1 - .10 * (dx / 8.5) ** 2, 1 - (dy < 0 ? .12 : .075) * (dy / 3.8) ** 2);
    ctx.drawImage(eye.tile, -32, -32, 64, 64);
    ctx.restore();
    // The shadow cast by the upper lid stays stationary.
    const shadow = ctx.createLinearGradient(0, -22, 0, -16);
    shadow.addColorStop(0, "rgba(6, 7, 24, .52)");
    shadow.addColorStop(1, "rgba(6, 7, 24, 0)");
    ctx.fillStyle = shadow;
    ctx.fillRect(-32, -24, 64, 8);
    ctx.restore();
  }

  let x = 0, y = 0, tx = 0, ty = 0, frame = 0, last = 0;
  function tick(now) {
    frame = 0;
    const dt = Math.max(0, Math.min(40, now - last));
    last = now;
    const gain = 1 - Math.exp(-dt / (tx || ty ? 58 : 95));
    x += (tx - x) * gain;
    y += (ty - y) * gain;
    if (Math.hypot(tx - x, ty - y) < .008) {
      x = tx;
      y = ty;
    } else {
      frame = requestAnimationFrame(tick);
    }
    if (!x && !y) {
      layer.hidden = true;
      return;
    }
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 224, 80);
    for (const eye of eyes) draw(eye, x, y);
    // Smooth the subpixel hand-off to the unmodified portrait at rest.
    const t = Math.min(1, Math.hypot(x, y) / .65);
    layer.style.opacity = t * t * (3 - 2 * t);
    layer.hidden = false;
  }

  function aim(a, b) {
    tx = a;
    ty = b;
    if (!frame && (x !== tx || y !== ty)) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  const center = () => aim(0, 0);
  function stop() {
    cancelAnimationFrame(frame);
    frame = x = y = tx = ty = 0;
    layer.hidden = true;
    portrait.removeAttribute("data-active");
  }
  // WebP dimensions can arrive long before the iris pixels. Never cache a
  // partially loaded portrait, including on an early mousemove or tab restore.
  let ready = false;
  async function onPortraitLoad() {
    if (!image.complete || !image.naturalWidth) return;
    try {
      if (image.decode) await image.decode();
    } catch {
      stop(); // Keep the unmodified picture if decoding fails.
      return;
    }
    ready = true;
    enable();
  }
  function enable() {
    if (!ready || !motion.matches || document.hidden) return;
    for (const eye of eyes) if (!eye.tile) prepare(eye);
    portrait.setAttribute("data-active", "");
  }
  function refresh() {
    stop();
    enable();
  }
  document.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || !motion.matches) return stop();
    if (!portrait.hasAttribute("data-active")) enable();
    if (!portrait.hasAttribute("data-active")) return;
    // Measure the stationary viewport, never the breathing child.
    const rect = portrait.getBoundingClientRect();
    const radius = Math.min(330, rect.width * 1.05);
    if (!radius) return center();
    const dx = event.clientX - rect.left - rect.width * 240 / 512;
    const dy = event.clientY - rect.top - rect.height * 358 / 750;
    const r = Math.hypot(dx, dy) / radius;
    if (!r || r >= 1) return center();
    const t = Math.min(1, (1 - r) / .38);
    const scale = Math.tanh(r / .25) * t * t * (3 - 2 * t) / (radius * r);
    aim(8.5 * dx * scale, 3.8 * dy * scale);
  }, {passive: true});
  document.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") stop(); });
  document.documentElement.addEventListener("pointerleave", center);
  document.addEventListener("pointerout", e => { if (!e.relatedTarget) center(); });
  window.addEventListener("blur", center);
  window.addEventListener("scroll", center, {passive: true});
  window.addEventListener("resize", center);
  document.addEventListener("visibilitychange", refresh);
  motion.addEventListener("change", refresh);
  if (image.complete) onPortraitLoad();
  else image.addEventListener("load", onPortraitLoad, {once: true});
})();


// Tap the mascot to hear a pair of bubbles and see a line from the fish.
(() => {
  const card = document.querySelector(".mascot-frame");
  const talk = card.querySelector(".fish-talk");
  const sound = card.querySelector(".fish-sound");
  const bubble = card.querySelector(".fish-line");
  const quiet = matchMedia("(prefers-reduced-motion: reduce)");
  const lines = [
    "咕噜！你也来摸鱼啦？",
    "我就偷吃了一口曝光量。",
    "嘘，John 以为我在写代码。",
    "今天的 Bug 是虾味的。",
    "谁把我的鱼缸接上了 Wi-Fi？",
    "你往左游，我替你望风。",
    "围裙上那只鲸鱼？我带的实习生。",
    "先存个档，我要翻面晒太阳了。",
    "你一来，我的信号就满格啦！",
    "别戳啦，呆毛是天线！",
    "这段代码泡发了，捞一下！",
    "我数到第三个泡泡就下班。",
    "今天也给你留了个靠窗的贝壳。",
    "小声点，隔壁的 AI 刚睡着。",
    "海底没有周一，我查过了。"
  ];
  let deck = [], previous = -1, timer, entrance;
  function nextLine() {
    if (!deck.length) {
      deck = lines.map((_, i) => i);
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      if (previous < 0) {
        deck.splice(deck.indexOf(0), 1);
        deck.push(0);
      } else if (deck.at(-1) === previous) deck.reverse();
    }
    previous = deck.pop();
    return lines[previous];
  }

  const Audio = window.AudioContext || window.webkitAudioContext;
  let audio, master, lastPop = -Infinity, muted = false;
  try { muted = localStorage.getItem("john.fish.muted") === "1"; } catch {}
  function syncSound() {
    sound.setAttribute("aria-pressed", String(!muted));
    sound.title = muted ? "打开水泡音" : "关闭水泡音";
    if (master) master.gain.setTargetAtTime(muted ? 0 : 1, audio.currentTime, .008);
  }
  async function pop() {
    if (muted || !Audio) return;
    try {
      if (!audio) {
        audio = new Audio();
        master = audio.createGain();
        master.connect(audio.destination);
      }
      if (audio.state !== "running") await audio.resume();
      const now = audio.currentTime;
      if (muted || now - lastPop < .18) return;
      lastPop = now;
      for (const [delay, base, peak] of [[0, 380, .11], [.102, 565, .066]]) {
        const t = now + delay;
        const wave = audio.createOscillator();
        const amp = audio.createGain();
        wave.frequency.setValueAtTime(base, t);
        wave.frequency.exponentialRampToValueAtTime(base * 1.86, t + .063);
        wave.frequency.exponentialRampToValueAtTime(base * 1.71, t + .125);
        amp.gain.setValueAtTime(0, t);
        amp.gain.linearRampToValueAtTime(peak, t + .009);
        amp.gain.exponentialRampToValueAtTime(.0001, t + .131);
        wave.connect(amp).connect(master);
        wave.start(t);
        wave.stop(t + .14);
      }
    } catch { sound.hidden = true; }
  }
  sound.hidden = !Audio;
  syncSound();
  sound.addEventListener("click", () => {
    muted = !muted;
    syncSound();
    try { localStorage.setItem("john.fish.muted", muted ? "1" : "0"); } catch {}
  });
  function dismiss() {
    clearTimeout(timer);
    entrance?.cancel();
    bubble.textContent = "";
  }
  talk.hidden = false;
  talk.addEventListener("click", () => {
    clearTimeout(timer);
    entrance?.cancel();
    bubble.textContent = nextLine();
    if (!quiet.matches && bubble.animate) {
      entrance = bubble.animate([
        { opacity: 0, transform: "translateY(8px) scale(.93)" },
        { opacity: 1, transform: "translateY(-1px) scale(1.025)", offset: .72 },
        { opacity: 1, transform: "none" }
      ], { duration: 260, easing: "ease-out" });
    }
    timer = setTimeout(dismiss, 3400);
    pop();
  });
  card.addEventListener("keydown", e => { if (e.key === "Escape") dismiss(); });
  quiet.addEventListener("change", () => entrance?.cancel());
})();
