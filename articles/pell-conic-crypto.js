(() => {
  'use strict';

  // The controls operate on the fixed example in the article.
  const modulus = 17;
  const coefficient = 2;
  const root = 6;
  const generator = [13, 4];
  const identity = [1, 0];
  const defaultExponent = 7;
  const mod = value => ((value % modulus) + modulus) % modulus;
  const residue = ([x, y]) => mod(x + root * y);
  const formatPoint = ([x, y]) => '(' + x + ', ' + y + ')';

  function multiply([x1, y1], [x2, y2]) {
    return [mod(x1 * x2 + coefficient * y1 * y2), mod(x1 * y2 + y1 * x2)];
  }

  const orbit = [{ point: identity, value: 1 }];
  for (let k = 1; k < modulus - 1; k++) {
    const point = multiply(orbit[k - 1].point, generator);
    orbit.push({ point, value: residue(point) });
  }

  const targets = orbit.slice(1).sort((a, b) => a.point[0] - b.point[0] || a.point[1] - b.point[1]);
  const startTargetIndex = targets.indexOf(orbit[defaultExponent]);
  const peer = orbit[5];
  const base = residue(generator);
  const stepTitles = ['先看公开点', '把坐标换成余数', '倒回指数', '用同一个指数算共享值'];

  const byId = id => document.getElementById('conic-' + id);
  const demo = byId('demo');
  const canvas = byId('plot');
  const slider = byId('target');
  const prev = byId('prev');
  const next = byId('next');
  const powerGrid = byId('powers');
  const powerNote = byId('power-note');
  const legend = byId('points');
  const context = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  const theme = getComputedStyle(document.documentElement);
  const color = token => theme.getPropertyValue(token).trim();
  const blue = color('--point-g');
  const amber = color('--point-q');
  const muted = color('--muted');

  const cells = orbit.map(({ value }, k) => {
    const cell = document.createElement('li');
    const index = document.createElement('span');
    const number = document.createElement('b');
    index.textContent = 'k=' + k;
    number.textContent = value;
    cell.append(index, number);
    return cell;
  });
  powerGrid.append(...cells);

  const gLabel = document.createElement('span');
  const qLabel = document.createElement('span');
  gLabel.className = 'point-g';
  qLabel.className = 'point-q';
  gLabel.textContent = 'G ' + formatPoint(generator);
  legend.append(gLabel, qLabel);

  if (context) {
    canvas.width = width * pixelRatio;
    canvas.height = height * pixelRatio;
    context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  }

  function drawPlot(target) {
    if (!context) return;
    const left = 34;
    const bottom = 279;
    const spacing = 16;
    const axisEnd = modulus - 1;
    const right = left + axisEnd * spacing;
    const top = bottom - axisEnd * spacing;
    context.clearRect(0, 0, width, height);

    context.lineWidth = 1;
    context.strokeStyle = color('--line');
    context.beginPath();
    for (let i = 0; i < modulus; i++) {
      const x = left + i * spacing + .5;
      const y = bottom - i * spacing + .5;
      context.moveTo(x, top);
      context.lineTo(x, bottom);
      context.moveTo(left, y);
      context.lineTo(right, y);
    }
    context.stroke();

    context.fillStyle = muted;
    context.font = '12px ' + color('--mono');
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (const tick of [0, 4, 8, 12, 16]) {
      context.fillText(tick, left + tick * spacing, bottom + 14);
      context.fillText(tick, left - 14, bottom - tick * spacing);
    }
    context.fillText('x', right + 19, bottom);
    context.fillText('y', left, top - 13);

    function mark([x, y], radius, ink, outline = false) {
      context.beginPath();
      context.arc(left + x * spacing, bottom - y * spacing, radius, 0, Math.PI * 2);
      if (outline) {
        context.strokeStyle = ink;
        context.lineWidth = 2;
        context.stroke();
      } else {
        context.fillStyle = ink;
        context.fill();
      }
    }

    for (const { point } of orbit) mark(point, 2.25, muted);
    mark(generator, 5, blue);
    mark(target, 7, amber, true);
  }

  function stepContent(step, target, exponent) {
    const name = formatPoint(target.point);
    if (step === 0) {
      return [
        'G = ' + formatPoint(generator) + '\nQ = ' + name,
        '灰点都是满足方程的格点。蓝点 G 是起点，黄圈 Q 是公开结果。从单位点起数，乘 G 的次数就是指数。'
      ];
    }
    if (step === 1) {
      const [x, y] = target.point;
      return [
        't(G) = 13 + 6 × 4 ≡ ' + base + '\nt(Q) = ' + x + ' + 6 × ' + y + ' ≡ ' + target.value,
        '这两行都取模 17。下一步沿着底数 ' + base + ' 的各次幂，找出余数 ' + target.value + ' 所在的格子。'
      ];
    }
    if (step === 2) {
      return [
        base + '^' + exponent + ' ≡ ' + target.value + ' (mod 17)',
        '从 1 开始，每格把上一格乘 3 再取余。黄色那格撞上了 Q。每 16 格又回到 1，所以 k ≡ ' + exponent + ' (mod 16)。'
      ];
    }

    let shared = identity;
    for (let i = 0; i < exponent; i++) shared = multiply(shared, peer.point);
    return [
      'B = ' + formatPoint(peer.point) + ' → t(B) = ' + peer.value +
        '\n' + peer.value + '^' + exponent + ' ≡ ' + residue(shared) + ' (mod 17)' +
        '\n共享点 = ' + formatPoint(shared),
      '对方只公开了 B。有了刚才倒出来的 k，就能把 B 乘 k 次，得到双方原来留着派生密钥的值。'
    ];
  }

  const title = byId('step-title');
  const equation = byId('equation');
  const counter = byId('counter');
  const readout = byId('readout');
  let step = 0;

  function render() {
    const target = targets[Number(slider.value)];
    const exponent = orbit.findIndex(({ value }) => value === target.value);
    const [math, note] = stepContent(step, target, exponent);
    qLabel.textContent = 'Q ' + formatPoint(target.point);
    slider.setAttribute('aria-valuetext', qLabel.textContent);
    drawPlot(target.point);

    title.textContent = stepTitles[step];
    equation.textContent = math;
    counter.textContent = (step + 1) + ' / ' + stepTitles.length;
    readout.textContent = note;
    powerGrid.hidden = powerNote.hidden = step !== 2;
    cells.forEach((cell, k) => {
      cell.classList.toggle('match', k === exponent);
      if (k === exponent) {
        cell.setAttribute('aria-label', '匹配 Q，指数 ' + k + '，余数 ' + target.value);
      } else {
        cell.removeAttribute('aria-label');
      }
    });

    prev.disabled = step === 0;
    next.disabled = step === stepTitles.length - 1;
  }

  function reset() {
    slider.value = startTargetIndex;
    step = 0;
    render();
  }

  slider.addEventListener('input', () => { step = 0; render(); });
  prev.addEventListener('click', () => { step--; render(); });
  next.addEventListener('click', () => { step++; render(); });
  byId('reset').addEventListener('click', reset);
  reset();
  demo.hidden = false;

  const toc = Array.from(document.querySelectorAll('.toc a'), link => ({
    link,
    section: document.querySelector(link.hash)
  }));
  let current;
  let scheduled = false;

  function updateToc() {
    scheduled = false;
    let active = toc[0].link;
    for (const { link, section } of toc) {
      if (section.getBoundingClientRect().top > 110) break;
      active = link;
    }
    if (active === current) return;
    current?.removeAttribute('aria-current');
    active.setAttribute('aria-current', 'location');
    current = active;
  }

  function scheduleToc() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(updateToc);
  }

  window.addEventListener('scroll', scheduleToc, { passive: true });
  window.addEventListener('resize', scheduleToc);
  updateToc();
})();
