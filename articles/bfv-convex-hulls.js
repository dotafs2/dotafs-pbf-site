(() => {
  'use strict';

  const points2D = [
    { name: 'P', x: 0, y: 0 }, { name: 'Q', x: 1, y: 1 },
    { name: 'R', x: 2, y: 0 }, { name: 'S', x: 2, y: 3 },
    { name: 'T', x: 3, y: 1 }, { name: 'U', x: 4, y: 0 }
  ];
  const points3D = [
    [-2, -1, -1], [2, -1, -1], [0, -1, 2],
    [0, 2, 0], [3, 1, -2], [0, 0, 0]
  ].map(([x, y, z], index) => ({ name: 'ABCDEF'[index], x, y, z }));

  function build2DFrames() {
    const ordered = points2D.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const frames = [{ chain: [], text: '先按 x 从小到大排。同一个 x 按 y 排，得到 P、Q、R、S、T、U。' }];

    function scan(order, phase, lower) {
      const chain = [];
      for (const point of order) {
        while (chain.length >= 2) {
          const [a, b] = chain.slice(-2);
          const turn = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
          if (turn > 0) break;
          chain.pop();
          const direction = turn < 0 ? '右拐' : '走直线';
          frames.push({
            chain: chain.slice(), lower, trial: [a, b, point], removed: b,
            text: phase + ' · ' + a.name + ' → ' + b.name + ' → ' + point.name +
              ' ' + direction + '，叉积 = ' + turn + '。弹掉 ' + b.name + '，再用剩下的点检查。'
          });
        }
        chain.push(point);
        frames.push({ chain: chain.slice(), lower, text: phase + ' · 接上 ' + point.name + '。' });
      }
      return chain;
    }

    const lower = scan(ordered, '下沿', []);
    const upper = scan(ordered.slice().reverse(), '上沿', lower);
    frames.push({
      chain: lower.slice(0, -1).concat(upper), closed: true,
      text: '把下沿和上沿接起来，得到凸包 P → U → S → P。边上的 R 已经被线段 P → U 覆盖。'
    });
    return frames;
  }

  // The sign tells which side of an oriented face contains the point.
  function side([a, b, c], p) {
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    return (uy * vz - uz * vy) * (p.x - a.x) +
      (uz * vx - ux * vz) * (p.y - a.y) +
      (ux * vy - uy * vx) * (p.z - a.z);
  }

  function build3DFrames() {
    const [a, b, c, d] = points3D;
    const interior = { x: (a.x + b.x + c.x + d.x) / 4, y: (a.y + b.y + c.y + d.y) / 4,
      z: (a.z + b.z + c.z + d.z) / 4 };
    const outward = (p, q, r) => side([p, q, r], interior) < 0 ? [p, q, r] : [p, r, q];
    let faces = [outward(a, b, c), outward(a, b, d), outward(a, c, d), outward(b, c, d)];
    const frames = [{
      faces, shown: [a, b, c, d],
      text: '先用四个不在同一平面上的点 A、B、C、D 搭一个四面体。接下来按给定顺序看 E、F。'
    }];
    const shown = [a, b, c, d];
    const epsilon = 1e-9;

    for (const point of points3D.slice(4)) {
      shown.push(point);
      const visible = faces.filter(face => side(face, point) > epsilon);
      if (!visible.length) {
        frames.push({
          faces, shown: shown.slice(), candidate: point, skipped: true,
          text: point.name + ' 没有落在任何面的外侧，可以跳过。外壳保持原样。'
        });
        continue;
      }
      frames.push({
        faces, shown: shown.slice(), candidate: point, visible,
        text: point.name + ' 落在 ' + visible.length + ' 个面的外侧。标红这些面，它们就是从新点看过去可见的面。'
      });

      const border = new Map();
      for (const [p, q, r] of visible) {
        for (const [u, v] of [[p, q], [q, r], [r, p]]) {
          const key = u.name < v.name ? u.name + v.name : v.name + u.name;
          if (border.has(key)) border.delete(key);
          else border.set(key, [u, v]);
        }
      }
      const horizon = Array.from(border.values());
      const kept = faces.filter(face => !visible.includes(face));
      frames.push({
        faces: kept, shown: shown.slice(), candidate: point, horizon,
        text: '拆掉刚才标红的面。橙色的 ' + horizon.length + ' 条边围住洞口，也叫地平线。'
      });
      const added = horizon.map(([u, v]) => outward(u, v, point));
      faces = kept.concat(added);
      frames.push({
        faces, shown: shown.slice(), candidate: point, added,
        text: '把洞口的每条边连到 ' + point.name + '，补上 ' + added.length + ' 个绿色三角面，外壳重新封闭。'
      });
    }
    frames.push({
      faces, shown: shown.slice(),
      text: '所有点已经检查完。现在的凸包有 ' + faces.length + ' 个三角面，F 留在壳内。'
    });
    return frames;
  }

  function path(ctx, points, closed = false) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
    if (closed) ctx.closePath();
  }

  function line(ctx, points, color, width = 1) {
    if (points.length < 2) return;
    path(ctx, points);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function drawPoint(ctx, point, label, fill, ink, rail, hollow = false) {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 4.5, 0, 2 * Math.PI);
    ctx.fillStyle = hollow ? rail : fill;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = hollow ? fill : rail;
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = rail;
    ctx.strokeText(label, point.x + 9, point.y - 8);
    ctx.fillStyle = ink;
    ctx.fillText(label, point.x + 9, point.y - 8);
  }

  function draw2D(ctx, frame, width, height, color) {
    const unit = Math.min((width - 78) / 4, (height - 76) / 3);
    const left = (width - 4 * unit) / 2, bottom = height - 40;
    const project = point => ({ x: left + point.x * unit, y: bottom - point.y * unit });
    for (let x = 0; x <= 4; x++) {
      line(ctx, [project({ x, y: 0 }), project({ x, y: 3 })], color.line);
    }
    for (let y = 0; y <= 3; y++) {
      line(ctx, [project({ x: 0, y }), project({ x: 4, y })], color.line);
    }
    ctx.fillStyle = color.muted;
    for (let x = 0; x <= 4; x++) ctx.fillText(x, left + x * unit - 4, bottom + 23);
    for (let y = 1; y <= 3; y++) ctx.fillText(y, left - 19, bottom - y * unit + 4);
    ctx.fillText('x', left + 4 * unit + 18, bottom + 4);
    ctx.fillText('y', left - 3, bottom - 3 * unit - 12);
    if (frame.closed) {
      path(ctx, frame.chain.map(project), true);
      ctx.save();
      ctx.globalAlpha = 0.13;
      ctx.fillStyle = color.a;
      ctx.fill();
      ctx.restore();
    }
    line(ctx, (frame.lower ?? []).map(project), color.muted, 1.5);
    ctx.setLineDash([5, 4]);
    line(ctx, (frame.trial ?? []).map(project), color.bad, 2);
    ctx.setLineDash([]);
    line(ctx, frame.chain.map(project), color.a, 2.5);
    for (const point of points2D) {
      const removed = point === frame.removed;
      const next = frame.trial?.[2] === point;
      const fill = removed ? color.bad : next ? color.b : frame.chain.includes(point) ? color.a : color.muted;
      drawPoint(ctx, project(point), point.name, fill, color.heading, color.rail, removed);
    }
  }

  function draw3D(ctx, frame, width, height, color, angle) {
    const scale = Math.min((width - 54) / 7, (height - 54) / 5.2);
    const cy = Math.cos(angle.yaw), sy = Math.sin(angle.yaw);
    const cp = Math.cos(angle.pitch), sp = Math.sin(angle.pitch);
    function project(point) {
      const x = point.x - 0.45;
      const u = x * cy - point.z * sy, z = x * sy + point.z * cy;
      return { x: width / 2 + u * scale, y: height / 2 - (point.y * cp - z * sp) * scale,
        depth: point.y * sp + z * cp };
    }

    const projected = new Map(frame.shown.map(point => [point, project(point)]));
    const ordered = frame.faces.map(face => {
      const points = face.map(point => projected.get(point));
      return { face, points, depth: points.reduce((sum, point) => sum + point.depth, 0) / 3 };
    }).sort((a, b) => a.depth - b.depth);
    for (const { face, points } of ordered) {
      const visible = frame.visible?.includes(face);
      const added = frame.added?.includes(face);
      const ink = visible ? color.bad : added ? color.ok : color.a;
      path(ctx, points, true);
      ctx.save();
      ctx.globalAlpha = visible || added ? 0.27 : 0.10;
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.globalAlpha = visible || added ? 0.95 : 0.52;
      ctx.lineWidth = visible || added ? 2 : 1.3;
      ctx.strokeStyle = ink;
      if (visible) ctx.setLineDash([5, 3]);
      ctx.stroke();
      ctx.restore();
    }
    for (const edge of frame.horizon ?? []) line(ctx, edge.map(point => projected.get(point)), color.b, 3);
    const vertices = new Set(frame.faces.flat());
    for (const point of frame.shown) {
      const isCandidate = point === frame.candidate;
      const fill = isCandidate && !frame.skipped ? color.b : vertices.has(point) ? color.a : color.muted;
      drawPoint(ctx, projected.get(point), point.name, fill, color.heading, color.rail, !vertices.has(point));
    }
  }

  function mount(figure) {
    const canvas = figure.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const previous = figure.querySelector('[data-hull-prev]');
    const next = figure.querySelector('[data-hull-next]');
    const reset = figure.querySelector('[data-hull-reset]');
    const counter = figure.querySelector('[data-hull-count]');
    const readout = figure.querySelector('[data-hull-status]');
    const spatial = figure.dataset.hullDemo === '3d';
    const frames = spatial ? build3DFrames() : build2DFrames();
    const initialAngle = { yaw: 1.84, pitch: 0.68 };
    const angle = { ...initialAngle };
    const height = Number(canvas.getAttribute('height'));
    canvas.style.height = height + 'px';
    let step = 0;

    function render() {
      const width = canvas.clientWidth;
      if (!width) return;
      const dpr = window.devicePixelRatio || 1;
      const ratioWidth = Math.round(width * dpr), ratioHeight = Math.round(height * dpr);
      if (canvas.width !== ratioWidth || canvas.height !== ratioHeight) {
        canvas.width = ratioWidth;
        canvas.height = ratioHeight;
      }
      const style = getComputedStyle(figure);
      const keys = ['a', 'b', 'ok', 'bad', 'rail', 'line', 'muted', 'heading'];
      const color = Object.fromEntries(keys.map(key => [key, style.getPropertyValue('--' + key).trim()]));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.font = '13px ' + style.getPropertyValue('--mono').trim();
      ctx.lineJoin = 'round';
      const draw = spatial ? draw3D : draw2D;
      draw(ctx, frames[step], width, height, color, angle);
    }

    function show(index) {
      step = index;
      previous.disabled = step === 0;
      next.disabled = step === frames.length - 1;
      counter.textContent = (step + 1) + ' / ' + frames.length;
      readout.textContent = frames[step].text;
      render();
    }

    previous.addEventListener('click', () => show(step - 1));
    next.addEventListener('click', () => show(step + 1));
    reset.addEventListener('click', () => {
      Object.assign(angle, initialAngle);
      show(0);
    });
    if (spatial) {
      function rotate(dx, dy) {
        angle.yaw += dx;
        angle.pitch = Math.max(-1.3, Math.min(1.3, angle.pitch + dy));
        render();
      }
      let pointer = null;
      canvas.addEventListener('pointerdown', event => {
        if (pointer || event.button !== 0) return;
        pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
        canvas.classList.add('drag');
      });
      canvas.addEventListener('pointermove', event => {
        if (pointer?.id !== event.pointerId) return;
        rotate((event.clientX - pointer.x) * 0.012, (event.clientY - pointer.y) * 0.012);
        pointer.x = event.clientX;
        pointer.y = event.clientY;
      });
      canvas.addEventListener('lostpointercapture', () => {
        pointer = null;
        canvas.classList.remove('drag');
      });
      canvas.addEventListener('keydown', event => {
        const keys = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0],
          ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] };
        if (!Object.hasOwn(keys, event.key)) return;
        event.preventDefault();
        rotate(...keys[event.key]);
      });
    }
    new ResizeObserver(render).observe(canvas);
    show(0);
    document.fonts.ready.then(render);
  }

  document.querySelectorAll('[data-hull-demo]').forEach(mount);
})();
