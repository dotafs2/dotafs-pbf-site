(() => {
  'use strict';

  const get = id => document.getElementById(id);
  const blue = '#7fa7c9';
  const amber = '#d9a55b';
  const gray = '#acada8';
  const white = '#f0ede7';
  const grid = 'rgba(224,230,225,.10)';
  const tau = 2 * Math.PI;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const format = n => Number(n.toFixed(3)).toString();
  const pair = point => '(' + point.map(format).join(', ') + ')';

  // Draw in CSS pixels so hit testing and projection use the same coordinates.
  function surface(canvas) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.font = '12px Consolas, monospace';
    return { ctx, width, height };
  }

  function path(ctx, points, ink, weight = 1, fill) {
    if (!points.length) return;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (ink) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
  }

  function axes(view, scale, horizontal, vertical, increment) {
    const {ctx, width, height} = view;
    const cx = width / 2, cy = height / 2;
    for (let axis = 0; axis < 2; axis++) {
      const half = axis === 0 ? cx : cy;
      const count = Math.floor(half / (scale * increment));
      for (let i = -count; i <= count; i++) {
        const value = i * increment;
        const pixel = axis === 0 ? cx + value * scale : cy - value * scale;
        const line = axis === 0 ? [[pixel, 8], [pixel, height - 8]] : [[8, pixel], [width - 8, pixel]];
        path(ctx, line, i === 0 ? 'rgba(215,223,217,.42)' : grid);
        if (i !== 0 && Math.abs(i) % 2 === 0 && pixel > 20 && pixel < half * 2 - 22) {
          ctx.fillStyle = gray;
          ctx.fillText(value, axis === 0 ? pixel + 3 : cx + 4, axis === 0 ? cy + 15 : pixel - 3);
        }
      }
    }
    ctx.fillStyle = white;
    ctx.fillText(horizontal, width - 18, cy - 7);
    ctx.fillText(vertical, cx + 7, 15);
  }

  function bindDrag(canvas, start, move, finish) {
    let pointer = null;
    // The plot owns this touch gesture, including the synthetic click after a drag.
    canvas.addEventListener('touchstart', event => event.preventDefault(), {passive: false});
    canvas.addEventListener('pointerdown', event => {
      if (pointer !== null || event.button !== 0) return;
      pointer = event.pointerId;
      canvas.setPointerCapture(pointer);
      canvas.focus({preventScroll: true});
      start(event);
    });
    canvas.addEventListener('pointermove', event => {
      if (event.pointerId === pointer) move(event);
    });
    canvas.addEventListener('lostpointercapture', event => {
      if (event.pointerId !== pointer) return;
      pointer = null;
      finish();
    });
  }

  const world = get('cone-world');
  const flat = get('cone-plane');
  const angleInput = get('cone-angle');
  const limit = 3.2;
  const startYaw = -.84;
  const startPitch = .26;
  let yaw = startYaw;
  let pitch = startPitch;
  let sections = [];
  let sinAngle, cosAngle;

  // Intersect each generator (r cos f, r sin f, sign*r) with z cos a - x sin a = 1.
  function intersect() {
    const degrees = Number(angleInput.value);
    sinAngle = Math.sin(degrees * Math.PI / 180);
    cosAngle = Math.cos(degrees * Math.PI / 180);
    sections = [];
    for (const sign of [1, -1]) {
      let part = [];
      for (let i = 0; i <= 960; i++) {
        const phi = tau * i / 960;
        const denominator = sign * cosAngle - sinAngle * Math.cos(phi);
        if (denominator < 1 / limit) {
          if (part.length) sections.push(part);
          part = [];
          continue;
        }
        const r = 1 / denominator;
        part.push([r * Math.cos(phi), r * Math.sin(phi), sign * r]);
      }
      if (part.length) sections.push(part);
    }
  }

  function renderCone() {
    const {ctx, width, height} = surface(world);
    const scale = Math.min(width / 8.8, height / 9.2);
    const project = ([x,y,z]) => {
      const depth = Math.sin(yaw) * x + Math.cos(yaw) * y;
      return [
        width / 2 + scale * (Math.cos(yaw) * x - Math.sin(yaw) * y),
        height / 2 - scale * (Math.cos(pitch) * z - Math.sin(pitch) * depth)
      ];
    };
    const ring = (radius, sign) => Array.from({length: 97}, (_, i) => {
      const phi = i * tau / 96;
      return project([radius * Math.cos(phi), radius * Math.sin(phi), sign * radius]);
    });

    for (const sign of [-1, 1]) {
      // Each face is translucent. Drawing the distant faces first keeps both nappes readable.
      const faces = [];
      for (let i = 0; i < 48; i++) {
        const a = tau * i / 48, b = tau * (i + 1) / 48;
        const depth = Math.sin(yaw + (a + b) / 2);
        const points = [project([0,0,0]), project([limit*Math.cos(a),limit*Math.sin(a),sign*limit]),
          project([limit*Math.cos(b),limit*Math.sin(b),sign*limit])];
        faces.push({depth, points});
      }
      faces.sort((a,b) => a.depth - b.depth);
      for (const face of faces) path(ctx, face.points, null, 0, 'rgba(163,180,170,' + (.08 + .055 * face.depth) + ')');
      for (let i = 1; i <= 4; i++) path(ctx, ring(limit * i / 4, sign), i === 4 ? '#738077' : '#444d48');
      for (let i = 0; i < 12; i++) {
        const phi = tau * i / 12;
        path(ctx, [project([0,0,0]), project([limit*Math.cos(phi),limit*Math.sin(phi),sign*limit])], '#465049');
      }
    }

    // Bound the patch by the displayed cube. Its u range comes from the x and z slabs.
    let lo = -Infinity, hi = Infinity;
    for (const [offset, slope] of [[-sinAngle, cosAngle], [cosAngle, sinAngle]]) {
      if (slope < 1e-9) continue;
      lo = Math.max(lo, (-limit - offset) / slope);
      hi = Math.min(hi, (limit - offset) / slope);
    }
    const onPlane = (u,v) => project([u*cosAngle-sinAngle, v, u*sinAngle+cosAngle]);
    path(ctx, [onPlane(lo,-limit),onPlane(hi,-limit),onPlane(hi,limit),onPlane(lo,limit)], blue, 1, 'rgba(127,167,201,.17)');
    for (const part of sections) path(ctx, part.map(project), amber, 2.8);
    const origin = project([0,0,0]);
    ctx.fillStyle = white;
    ctx.fillRect(origin[0]-2,origin[1]-2,4,4);
  }

  function renderSlice() {
    const view = surface(flat);
    const {ctx,width,height} = view;
    const planar = sections.map(part => part.map(([x,y,z]) => [x*cosAngle+z*sinAngle, y]));
    let maxU = 1.5, maxV = 1.5;
    for (const part of planar) for (const [u,v] of part) {
      maxU = Math.max(maxU,Math.abs(u));
      maxV = Math.max(maxV,Math.abs(v));
    }
    const scale = Math.min((width/2-24)/maxU, (height/2-25)/maxV);
    axes(view, scale, 'u', 'v', 1);
    for (const part of planar) path(ctx, part.map(([u,v]) => [width/2+u*scale,height/2-v*scale]), amber, 2.8);
  }

  function updateSection() {
    intersect();
    renderCone();
    renderSlice();
    const a = Number(angleInput.value);
    const type = a === 0 ? '圆' : a < 45 ? '椭圆' : a === 45 ? '抛物线' : '双曲线';
    const explanation = a === 0 ? 'z = 1，两条直径相等。' : a < 45 ? '平面只穿过上半锥，完整交线闭合。'
      : a === 45 ? '切面平行于母线，平面坐标满足 v² = 2u。' : a === 90 ? 'x = −1，两支交线满足 u² − v² = 1。' : '延长切平面，会分别穿过上下两半锥。';
    get('cone-state').textContent = a + '° · ' + type + '。' + explanation;
    get('cone-degrees').value = a + '°';
    for (const button of document.querySelectorAll('[data-angle]')) {
      button.setAttribute('aria-pressed', Number(button.dataset.angle) === a ? 'true' : 'false');
    }
  }

  angleInput.addEventListener('input',updateSection);
  for (const button of document.querySelectorAll('[data-angle]')) button.addEventListener('click', () => {
    angleInput.value = button.dataset.angle;
    updateSection();
  });
  get('cone-reset').addEventListener('click', () => {
    yaw = startYaw;
    pitch = startPitch;
    angleInput.value = 90;
    updateSection();
  });
  let lastX, lastY;
  function rotate(dx,dy) {
    yaw += dx;
    pitch = clamp(pitch + dy,-1.12,1.12);
    renderCone();
  }
  bindDrag(world, event => { lastX = event.clientX; lastY = event.clientY; }, event => {
    rotate((event.clientX-lastX)*.009,(lastY-event.clientY)*.008);
    lastX=event.clientX;
    lastY=event.clientY;
  }, () => {});
  world.addEventListener('keydown', event => {
    const delta = {ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.1],ArrowDown:[0,-.1]}[event.key];
    if (delta) { event.preventDefault(); rotate(...delta); }
  });

  const real = get('pell-real');
  const ordinate = get('real-y');
  let branch = 1;
  let plotScale = 1;
  let dragging = false;
  function renderReal() {
    const view = surface(real);
    const {ctx,width,height} = view;
    const y = Number(ordinate.value) / 70;
    const x = branch * Math.sqrt(1+2*y*y);
    const p = [x,y], g = [3,2], unit = [1,0];
    const product = [3*x+4*y, 2*x+3*y];
    if (!dragging) {
      plotScale = Math.min((width/2-32)/Math.max(3.6,Math.abs(product[0])+.4),
        (height/2-30)/Math.max(2.45,Math.abs(product[1])+.4));
    }
    const pos = ([u,v]) => [width/2 + u*plotScale, height/2 - v*plotScale];
    axes(view,plotScale,'x','y',plotScale > 16 ? 1 : 5);
    const bound = height / (2*plotScale);
    for (const side of [-1,1]) {
      const points = Array.from({length:361},(_,i) => {
        const v = bound*(i/180-1);
        return pos([side*Math.sqrt(1+2*v*v),v]);
      });
      path(ctx,points,'#a7b5ab',1.7);
    }

    const samePoint = Math.abs(x-3) < 1e-8 && Math.abs(y-2) < 1e-8;
    const direction = samePoint ? [4,3] : [3-x,2-y];
    const length = Math.hypot(...direction);
    const extent = (width+height)/(plotScale * length);
    function drawParallel([u,v],ink) {
      const dx = direction[0]*extent, dy = direction[1]*extent;
      path(ctx,[pos([u-dx,v-dy]),pos([u+dx,v+dy])],ink,1.25);
    }
    ctx.setLineDash([6,4]);
    drawParallel(g,blue);
    ctx.setLineDash([]);
    drawParallel(unit,amber);

    function mark(point, ink, name, above, radius) {
      const [u,v] = pos(point);
      ctx.beginPath();
      ctx.arc(u,v,radius,0,tau);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.fillText(name,u+7,v+(above ? -8 : 16));
    }
    const sameAsUnit = Math.abs(product[0]-1)<1e-8 && Math.abs(product[1])<1e-8;
    const inputUnit = Math.abs(x-1)<1e-8 && Math.abs(y)<1e-8;
    mark(unit,gray,sameAsUnit ? 'E = R' : inputUnit ? 'E = P' : 'E',false,3.5);
    mark(g,blue,samePoint ? 'G = P' : inputUnit ? 'G = R' : 'G',true,5);
    if (!samePoint && !inputUnit) mark(p,white,'P',false,4.5);
    if (!sameAsUnit && !inputUnit) mark(product,amber,'R',true,5);

    const exact = ordinate.value === '-40' && branch === 1;
    const yText = exact ? '−4/7' : format(y);
    get('real-y-value').value = yText;
    ordinate.setAttribute('aria-valuetext', yText);
    get('real-state').textContent = 'P = ' + (exact ? '(9/7, −4/7)' : pair(p)) + '　G = (3, 2)　R = ' +
      (exact ? '(11/7, 6/7)' : pair(product)) + '。' + (samePoint ? '两点重合，蓝线取 G 处的切线。' :
      sameAsUnit ? '两条线都竖直，乘积回到 E。' : inputUnit ? '乘单位点得到 G，两条线重合。' : '过 E 作平行线，黄点是另一处交点。');
  }

  function setPoint(sign, tick) {
    branch = sign;
    ordinate.value = clamp(tick,-140,140);
    renderReal();
  }
  function dragY(event) {
    const box = real.getBoundingClientRect();
    const y = (box.height/2-(event.clientY-box.top))/plotScale;
    setPoint(branch,Math.round(70*y));
  }
  bindDrag(real, event => {
    dragging = true;
    const box = real.getBoundingClientRect();
    branch = event.clientX-box.left >= box.width/2 ? 1 : -1;
    dragY(event);
  }, dragY, () => { dragging = false; renderReal(); });
  ordinate.addEventListener('input',renderReal);
  get('real-branch').addEventListener('click', () => setPoint(-branch,Number(ordinate.value)));
  get('real-square').addEventListener('click', () => setPoint(1,140));
  get('real-inverse').addEventListener('click', () => setPoint(1,-140));
  get('real-reset').addEventListener('click', () => setPoint(1,-40));
  real.addEventListener('keydown', event => {
    const k = event.key;
    if (!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(k)) return;
    event.preventDefault();
    if (k === 'ArrowLeft' || k === 'ArrowRight') setPoint(k === 'ArrowLeft' ? -1 : 1,Number(ordinate.value));
    else setPoint(branch,Number(ordinate.value)+(k === 'ArrowUp' ? 1 : -1));
  });
  updateSection();
  renderReal();
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) {
      if (entry.target === world) renderCone();
      else if (entry.target === flat) renderSlice();
      else renderReal();
    }
  });
  for (const canvas of [world,flat,real]) observer.observe(canvas);
})();
