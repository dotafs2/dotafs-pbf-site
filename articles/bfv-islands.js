(() => {
  'use strict';

  const figure = document.querySelector('[data-island-demo]');
  if (!figure) return;
  const canvas = figure.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const radius = 0.35;
  const diameter = 2 * radius;
  const skin = 0.014;
  const columns = 12, rows = 10;
  const focusA = 4 * columns + 5, focusB = focusA + 1;
  const dt = 1 / 30;
  const initialYaw = -0.12;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const play = figure.querySelector('[data-play]');
  const counter = figure.querySelector('[data-tick]');
  const membership = figure.querySelector('[data-membership]');
  const explanation = figure.querySelector('[data-explanation]');
  const sceneBar = figure.querySelector('[data-scene-controls]');
  const traceBar = figure.querySelector('[data-trace-controls]');
  const tracePlay = figure.querySelector('[data-trace-play]');
  const traceStep = figure.querySelector('[data-trace-step]');
  const scrub = figure.querySelector('[data-trace-range]');
  let yaw = initialYaw;
  let playing = !motion.matches;
  let visible = false, frame = 0, lastTime = 0, remainder = 0;
  let tick = 0, balls = [], joints = [], state;
  let trace = null, traceTimer = 0;
  const sprites = new Map();

  // Deterministic initial layout so stepping and resetting replay the same experiment.
  function resetWorld() {
    let seed = 345312;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    tick = -12;
    balls = [];
    joints = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const x = (col - 5.5) * 1.07 + 0.44 * (random() - 0.5);
        const z = (row - 4.5) * 1.02 + 0.44 * (random() - 0.5);
        balls.push({ x, z, homeX: x, homeZ: z, vx: 0, vz: 0,
          phase: random() * Math.PI * 2, rate: 0.78 + random() * 0.65,
          drive: row === 4 && col >= 3 && col <= 8 ? (col <= 5 ? 1 : -1) : 0 });
      }
    }
    function joint(a, b) {
      joints.push({ a, b, length: Math.hypot(balls[a].x - balls[b].x, balls[a].z - balls[b].z) });
    }
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns - 1; col++) {
        const a = row * columns + col;
        const linked = row === 4 ? [1, 3, 4, 6, 7, 10].includes(col) : random() < 0.48;
        if (linked) joint(a, a + 1);
        if (row < rows - 1 && row !== 3 && row !== 4 && random() < 0.14) joint(a, a + columns);
      }
    }
    // Begin at tick zero with the crowd already in motion.
    while (tick < 0) advance();
  }

  // Sweep on X to find nearby sphere pairs; all centres lie on the same floor.
  function nearbyPairs(visit) {
    const order = balls.map((_, i) => i).sort((a, b) => balls[a].x - balls[b].x);
    const reach = diameter + skin;
    for (let i = 0; i < order.length; i++) {
      const a = order[i], p = balls[a];
      for (let j = i + 1; j < order.length; j++) {
        const b = order[j], q = balls[b];
        const dx = q.x - p.x, dz = q.z - p.z;
        if (dx > reach) break;
        const d2 = dx * dx + dz * dz;
        if (d2 <= reach * reach) visit(a, b, dx, dz, Math.sqrt(d2));
      }
    }
  }

  // Each wave visits the as-yet unassigned neighbors of the previous wave.
  // During playback we also keep the exact edge that discovered each ball.
  function visitIsland(neighbors, owner, root, onWave) {
    let wave = [root], size = 1;
    owner[root] = root;
    if (onWave) onWave(wave, []);
    while (wave.length) {
      const next = [];
      const parents = onWave ? [] : null;
      for (const a of wave) {
        for (const b of neighbors[a]) {
          if (owner[b] !== -1) continue;
          owner[b] = root;
          next.push(b);
          if (parents) parents.push(a);
        }
      }
      if (onWave && next.length) onWave(next, parents);
      size += next.length;
      wave = next;
    }
    return size;
  }

  function findIslands() {
    const neighbors = balls.map(() => []);
    function link(a, b) { neighbors[a].push(b); neighbors[b].push(a); }
    for (const {a, b} of joints) link(a, b);
    const contacts = [];
    nearbyPairs((a, b) => { link(a, b); contacts.push([a, b]); });
    const owner = new Int16Array(balls.length).fill(-1);
    const sizes = new Uint16Array(balls.length);
    let count = 0;
    for (let root = 0; root < balls.length; root++) {
      if (owner[root] !== -1) continue;
      count++;
      sizes[root] = visitIsland(neighbors, owner, root);
    }
    const together = owner[focusA] === owner[focusB];
    const touching = contacts.some(([a,b]) => (a === focusA && b === focusB) || (a === focusB && b === focusA));
    return { neighbors, contacts, owner, sizes, count, together, touching };
  }

  function tracePose() {
    const n = balls.length;
    const owner = new Int16Array(n).fill(-1);
    const foundAt = new Int16Array(n), parent = new Int16Array(n).fill(-1);
    const viaJoint = new Uint8Array(n);
    const edgeKey = (a, b) => Math.min(a, b) * n + Math.max(a, b);
    const jointKeys = new Set(joints.map(({a, b}) => edgeKey(a, b)));
    const steps = [];
    let assigned = 0, complete = 0;
    // Start with the two tracked balls, then visit the rest in storage order.
    for (const root of [focusA, focusB, ...balls.keys()]) {
      if (owner[root] !== -1) continue;
      const size = visitIsland(state.neighbors, owner, root, (wave, parents) => {
        let jointCount = 0;
        for (let i = 0; i < wave.length; i++) {
          const b = wave[i];
          foundAt[b] = steps.length;
          if (parents.length) {
            parent[b] = parents[i];
            viaJoint[b] = Number(jointKeys.has(edgeKey(parents[i], b)));
            jointCount += viaJoint[b];
          }
        }
        assigned += wave.length;
        steps.push({kind: parents.length ? 'expand' : 'seed', root, wave, assigned, complete, jointCount});
      });
      complete++;
      steps.push({kind: 'close', root, wave: [], assigned, complete, size});
    }
    return {steps, foundAt, parent, viaJoint, owner, index: 0, running: !motion.matches};
  }

  function correctDistance(a, b, dx, dz, distance, rest) {
    if (distance < 1e-8) return;
    const k = 0.5 * (distance - rest) / distance;
    a.x += k * dx;
    a.z += k * dz;
    b.x -= k * dx;
    b.z -= k * dz;
  }

  function advance() {
    const time = ++tick * dt;
    for (const p of balls) {
      p.oldX = p.x;
      p.oldZ = p.z;
      const phase = time * p.rate + p.phase;
      const targetX = p.homeX + (p.drive ? p.drive * (0.61 - 0.83 * Math.cos(time * 1.22)) : 0.83 * Math.sin(phase));
      const targetZ = p.homeZ + (p.drive ? 0.12 * Math.sin(time * 1.4) : 0.7 * Math.cos(phase * 0.83));
      p.vx += dt * (11 * (targetX - p.x) - 4 * p.vx);
      p.vz += dt * (11 * (targetZ - p.z) - 4 * p.vz);
      p.x += p.vx * dt;
      p.z += p.vz * dt;
    }
    for (let it = 0; it < 4; it++) {
      for (const {a, b, length} of joints) {
        const p = balls[a], q = balls[b];
        const dx = q.x - p.x, dz = q.z - p.z;
        correctDistance(p, q, dx, dz, Math.hypot(dx, dz), length);
      }
      const overlaps = [];
      nearbyPairs((a, b, dx, dz, distance) => {
        if (distance < diameter) overlaps.push([a, b]);
      });
      for (const [a, b] of overlaps) {
        const p = balls[a], q = balls[b];
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
        if (d < diameter) correctDistance(p, q, dx, dz, d, diameter);
      }
    }
    for (const p of balls) {
      p.vx = (p.x - p.oldX) / dt;
      p.vz = (p.z - p.oldZ) / dt;
    }
    state = findIslands();
  }

  function ballSprite(root) {
    const primary = root === state.owner[focusA], secondary = root === state.owner[focusB];
    const key = primary ? 'A' : secondary ? 'B' : root;
    if (sprites.has(key)) return sprites.get(key);
    const tile = document.createElement('canvas');
    tile.width = tile.height = 64;
    const brush = tile.getContext('2d');
    const hue = Math.round((root * 137.508 + 115) % 360);
    const colors = root < 0 ? ['#5e6460', '#454b47', '#303532']
      : primary ? ['#e5f5f8', '#8fcee0', '#34647a']
      : secondary ? ['#fff1d3', '#e2b77d', '#775537']
      : [ 'hsl(' + hue + ' 15% 71%)', 'hsl(' + hue + ' 15% 51%)', 'hsl(' + hue + ' 13% 29%)' ];
    const light = brush.createRadialGradient(21, 18, 0, 32, 32, 31);
    light.addColorStop(0, colors[0]);
    light.addColorStop(0.65, colors[1]);
    light.addColorStop(1, colors[2]);
    brush.fillStyle = light;
    brush.beginPath();
    brush.arc(32, 32, 31, 0, 2 * Math.PI);
    brush.fill();
    sprites.set(key, tile);
    return tile;
  }

  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!state || !w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const pitch = w > 640 ? 0.65 : 0.82, halfX = 7.6, halfZ = 5.9;
    const across = Math.abs(cos) * halfX + Math.abs(sin) * halfZ;
    const along = Math.abs(sin) * halfX + Math.abs(cos) * halfZ;
    const scale = Math.min((w - 12) / (2 * across), (h - 28) / (2 * along * Math.sin(pitch) + 1));
    function project(x, y, z) {
      const depth = -x * sin + z * cos;
      return { x: w / 2 + scale * (x * cos + z * sin),
        y: h / 2 + scale * (0.42 + depth * Math.sin(pitch) - y * Math.cos(pitch)),
        depth };
    }
    function line(p, q, ink, width) {
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
      ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.stroke();
    }
    for (let x = -7; x <= 7; x++) line(project(x,0,-5.5), project(x,0,5.5), '#323735', 0.7);
    for (let z = -5; z <= 5; z++) line(project(-7.4,0,z), project(7.4,0,z), '#323735', 0.7);
    const r = radius * scale;
    const points = balls.map(p => project(p.x, radius, p.z));
    const order = points.map((_, i) => i).sort((a, b) => points[a].depth - points[b].depth);
    ctx.fillStyle = 'rgba(0, 0, 0, .36)';
    ctx.beginPath();
    for (const p of balls) {
      const q = project(p.x, 0, p.z);
      ctx.moveTo(q.x + r, q.y);
      ctx.ellipse(q.x, q.y, r, r * 0.48, 0, 0, 2 * Math.PI);
    }
    ctx.fill();
    for (const {a, b} of joints) line(points[a], points[b], trace ? '#5b625c' : '#a3a69c', Math.max(1.2, r * 0.2));
    for (const i of order) {
      const p = points[i];
      const root = trace && trace.foundAt[i] > trace.index ? -1 : state.owner[i];
      ctx.drawImage(ballSprite(root), p.x - r, p.y - r, 2*r, 2*r);
    }
    if (trace) {
      const step = trace.steps[trace.index];
      for (const i of order) {
        const a = trace.parent[i];
        if (a < 0 || trace.owner[i] !== step.root || trace.foundAt[i] > trace.index) continue;
        const fresh = trace.foundAt[i] === trace.index;
        ctx.setLineDash(trace.viaJoint[i] ? [] : [3, 3]);
        line(points[a], points[i], fresh ? '#fff3c5' : '#899d98', fresh ? 2.8 : 1.4);
      }
      ctx.setLineDash([]);
      for (const i of step.wave) {
        ctx.beginPath();
        ctx.arc(points[i].x, points[i].y, r + 2, 0, 2 * Math.PI);
        ctx.strokeStyle = '#fff3c5';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    for (const [i, name, side] of [[focusA,'A',-1],[focusB,'B',1]]) {
      const p = points[i];
      const color = trace && trace.foundAt[i] > trace.index ? '#9caaa3'
        : i === focusA || state.together ? '#b7e4ed' : '#f1cf97';
      const x = p.x + side * (r + 6), y = p.y - r - (side < 0 ? 15 : 28);
      line(p, {x,y}, color, 1.3);
      ctx.fillStyle = '#1b211f';
      ctx.fillRect(x - 9, y - 9, 18, 18);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 9, y - 9, 18, 18);
      ctx.fillStyle = color;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(name, x, y);
    }
  }

  function present() {
    counter.textContent = 'Tick ' + String(tick).padStart(3, '0');
    if (trace) {
      const {steps, index} = trace;
      const step = steps[index], last = index === steps.length - 1;
      membership.textContent = '已归岛 ' + step.assigned + ' / ' + balls.length + ' 球　已完成 ' + step.complete + ' 个岛';
      scrub.value = index;
      scrub.setAttribute('aria-valuetext', '第 ' + (index + 1) + ' 步，共 ' + steps.length + ' 步');
      figure.querySelector('[data-trace-progress]').textContent = (index + 1) + ' / ' + steps.length;
      tracePlay.textContent = last ? '重播分岛' : trace.running ? '暂停分岛' : '播放分岛';
      traceStep.disabled = last;
      const number = step.complete + (step.kind === 'close' ? 0 : 1);
      let text;
      if (step.kind === 'seed') {
        const seed = step.root === focusA ? '球 A' : step.root === focusB ? '球 B' : '亮圈里的球';
        text = '选中尚未归岛的' + seed + '，作为第 ' + number + ' 个岛的起点。';
      } else if (step.kind === 'expand') {
        const routes = [];
        if (step.jointCount) routes.push(step.jointCount + ' 条关节边');
        const contactCount = step.wave.length - step.jointCount;
        if (contactCount) routes.push(contactCount + ' 条接触边');
        text = '沿' + routes.join('和') + '找到 ' + step.wave.length + ' 个新邻居，一起归入第 ' + number + ' 个岛。';
        if (step.wave.includes(focusB) && step.root === focusA) text += ' 这一步从 A 走到了 B。';
      } else {
        text = '这座岛已找不到新邻居，第 ' + number + ' 个岛共 ' + step.size + ' 个球。';
        if (last) text += ' 全场 ' + balls.length + ' 个球都已归岛。';
      }
      explanation.textContent = text;
      draw();
      return;
    }
    membership.textContent = balls.length + ' 个球　' + state.count + ' 个岛';
    const a = state.sizes[state.owner[focusA]], b = state.sizes[state.owner[focusB]];
    const text = state.together
      ? (state.touching ? 'A 和 B 正在接触' : 'A 和 B 通过其他球间接相连') + '，同一个岛里共有 ' + a + ' 个球。'
      : 'A、B 分属两个岛。沿约束从 A 能走到的这一组有 ' + a + ' 个球，从 B 出发的那组有 ' + b + ' 个球。';
    if (explanation.textContent !== text) explanation.textContent = text;
    draw();
  }


  function animate(time) {
    frame = 0;
    if (lastTime) remainder += Math.min(time - lastTime, 100);
    lastTime = time;
    const changed = remainder >= 1000 / 30;
    while (remainder >= 1000 / 30) {
      advance();
      remainder -= 1000 / 30;
    }
    if (changed) present();
    frame = requestAnimationFrame(animate);
  }
  function syncPlayback() {
    cancelAnimationFrame(frame);
    clearTimeout(traceTimer);
    lastTime = 0;
    remainder = 0;
    play.textContent = playing ? '暂停' : '播放';
    explanation.setAttribute('aria-live', (trace ? trace.running : playing) ? 'off' : 'polite');
    if (trace) {
      if (trace.running && visible && !document.hidden) {
        traceTimer = setTimeout(() => setTraceStep(trace.index + 1, true), 700);
      }
      return;
    }
    if (playing && visible && !document.hidden) frame = requestAnimationFrame(animate);
  }
  play.addEventListener('click', () => { playing = !playing; syncPlayback(); });
  function pause() {
    playing = false;
    syncPlayback();
  }
  function setTraceStep(index, running) {
    const last = trace.steps.length - 1;
    trace.index = Math.min(index, last);
    trace.running = running && trace.index < last;
    syncPlayback();
    present();
  }
  if (traceBar) {
    const start = figure.querySelector('[data-trace-start]');
    const legend = figure.querySelector('[data-trace-legend]');
    start.addEventListener('click', () => {
      trace = tracePose();
      sceneBar.hidden = true;
      traceBar.hidden = false;
      legend.hidden = false;
      scrub.max = trace.steps.length - 1;
      setTraceStep(0, trace.running);
      tracePlay.focus({preventScroll: true});
    });
    tracePlay.addEventListener('click', () => {
      const atEnd = trace.index === trace.steps.length - 1;
      setTraceStep(atEnd ? 0 : trace.index, !trace.running);
    });
    traceStep.addEventListener('click', () => setTraceStep(trace.index + 1, false));
    scrub.addEventListener('input', () => setTraceStep(Number(scrub.value), false));
    figure.querySelector('[data-trace-exit]').addEventListener('click', () => {
      trace = null;
      traceBar.hidden = true;
      legend.hidden = true;
      sceneBar.hidden = false;
      syncPlayback();
      present();
      start.focus({preventScroll: true});
    });
  }
  figure.querySelector('[data-step]').addEventListener('click', () => {
    pause();
    advance();
    present();
  });
  figure.querySelector('[data-event]').addEventListener('click', () => {
    pause();
    const previous = state.together, limit = tick + 450;
    function seek() {
      const start = performance.now();
      do { advance(); }
      while (state.together === previous && tick < limit && performance.now() - start < 10);
      present();
      if (state.together !== previous) return;
      if (tick < limit) frame = requestAnimationFrame(seek);
      else explanation.textContent += ' 已推进 450 个 Tick，两球的同岛关系保持不变。';
    }
    seek();
  });
  figure.querySelector('[data-reset]').addEventListener('click', () => {
    pause();
    yaw = initialYaw;
    resetWorld();
    present();
  });
  let pointer = null;
  let startX = 0;
  let startYaw = yaw;
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = event.pointerId;
    startX = event.clientX;
    startYaw = yaw;
    canvas.setPointerCapture(pointer);
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer) return;
    yaw = startYaw + (event.clientX - startX) * 0.009;
    draw();
  });
  canvas.addEventListener('lostpointercapture', () => { pointer = null; });
  canvas.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    yaw += event.key === 'ArrowLeft' ? -0.12 : 0.12;
    draw();
  });
  new ResizeObserver(draw).observe(canvas);
  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    syncPlayback();
  }).observe(canvas);
  motion.addEventListener('change', () => {
    playing = !motion.matches;
    if (trace && motion.matches) { trace.running = false; present(); }
    syncPlayback();
  });
  document.addEventListener('visibilitychange', syncPlayback);
  resetWorld();
  present();
  syncPlayback();
})();
