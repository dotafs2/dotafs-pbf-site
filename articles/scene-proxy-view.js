(() => {
  "use strict";

  const TAU = Math.PI * 2;
  const ACCENT = "#d4b27a";
  const INITIAL_YAW = -1.14;
  const INITIAL_ELEVATION = 0.36;
  const BODY = [
    [-2.12, 0.62], [-1.98, 0.78], [-1.56, 0.85],
    [1.57, 0.85], [1.96, 0.76], [2.14, 0.62],
  ];
  const ROOF = [
    [-1.24, -0.67, 0.93], [0.98, -0.67, 0.93],
    [0.98, 0.67, 0.93], [-1.24, 0.67, 0.93],
    [-0.81, -0.53, 1.49], [0.41, -0.53, 1.49],
    [0.41, 0.53, 1.49], [-0.81, 0.53, 1.49],
  ];
  const wheels = [[1.37, -0.83], [-1.37, -0.83], [1.37, 0.83], [-1.37, 0.83]];
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const step = v => Number.isFinite(v) ? clamp(Math.trunc(v), 0, 12) : 0;
  const blend = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

  window.createProxyView = canvas => {
    const ink = canvas.getContext("2d");
    let yaw = INITIAL_YAW;
    let elevation = INITIAL_ELEVATION;
    let drag;
    let state = {mode: "drive", part: "body", gtFrame: 0, rtFrame: 0, gpuFrame: 0};
    canvas.tabIndex = Math.max(0, canvas.tabIndex);
    canvas.style.touchAction = "none";

    function draw() {
      const size = canvas.getBoundingClientRect();
      const w = size.width;
      const h = size.height;
      if (!ink || w < 1 || h < 1) return;
      const dpr = clamp(window.devicePixelRatio || 1, 1, 3);
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      ink.setTransform(dpr, 0, 0, dpr, 0, 0);
      ink.fillStyle = "#1b1d1c";
      ink.fillRect(0, 0, w, h);
      ink.lineJoin = "round";
      ink.lineCap = "round";

      const driving = state.mode === "drive";
      const bodySelected = state.part !== "wheel";
      const gpu = step(state.gpuFrame);
      const game = step(state.gtFrame);
      const renderedX = driving ? gpu * 0.2 : 0;
      const gameX = driving ? game * 0.2 : 0;
      const centre = driving ? 1.14 : 0;
      const scale = Math.max(1, Math.min((w - 12) / (driving ? 7.15 : 5.3), h / 3.55));
      const ca = Math.cos(yaw);
      const sa = Math.sin(yaw);
      const ce = Math.cos(elevation);
      const se = Math.sin(elevation);
      const faces = [];

      function project([x, y, z]) {
        const depth = ca * (x - centre) + sa * y;
        return [w / 2 + scale * (-sa * (x - centre) + ca * y),
          h * 0.63 + scale * (se * depth - ce * z), ce * depth + se * z];
      }
      function path(vertices, closed = false) {
        const points = vertices.map(project);
        ink.beginPath();
        points.forEach(([x, y], i) => i ? ink.lineTo(x, y) : ink.moveTo(x, y));
        if (closed) ink.closePath();
      }
      function line(vertices, color, width = 1) {
        path(vertices);
        ink.strokeStyle = color;
        ink.lineWidth = width;
        ink.stroke();
      }
      function fill(vertices, color, edge, width = 0.7) {
        path(vertices, true);
        ink.fillStyle = color;
        ink.fill();
        if (edge) {
          ink.strokeStyle = edge;
          ink.lineWidth = width;
          ink.stroke();
        }
      }
      function face(vertices, color, edge, width = 0.7, bias = 0) {
        const depth = vertices.reduce((sum, p) => sum + project(p)[2], 0) / vertices.length;
        faces.push({vertices, color, edge, width, depth: depth + bias});
      }
      function at(x, shape) {
        return shape.map(([a, b, c]) => [a + x, b, c]);
      }

      for (let i = -4; i <= 7; i++) {
        const x = i * 0.58;
        line([[x, -1.62, 0], [x, 1.62, 0]], "rgba(173,175,169,.12)");
      }
      for (const y of [-1.62, -1.12, -0.55, 0, 0.55, 1.12, 1.62])
        line([[-2.32, y, 0], [4.06, y, 0]], "rgba(173,175,169,.12)");

      fill(at(renderedX, [[-2.1,-0.66,0.01],[-1.87,-1.03,0.01],[1.91,-1.03,0.01],
        [2.1,-0.61,0.01],[2.1,0.65,0.01],[1.85,1.01,0.01],[-1.88,1.01,0.01],[-2.1,0.62,0.01]]),
      "rgba(7,8,7,.62)");

      if (driving) {
        const trackY = -1.57;
        line([[-0.16, trackY, 0.025], [2.58, trackY, 0.025]], "#696b63");
        for (let i = 0; i <= 12; i++) {
          const x = i * 0.2;
          const half = i % 5 === 0 ? 0.085 : 0.044;
          line([[x, trackY - half, 0.025], [x, trackY + half, 0.025]], "#74766c");
        }
        line([[renderedX, trackY - 0.11, 0.025], [renderedX, trackY + 0.11, 0.025]], "#ece9e2", 2.1);
        if (game !== gpu) {
          ink.setLineDash([3, 3]);
          line([[renderedX, trackY, 0.035], [gameX, trackY, 0.035]], ACCENT, 1.2);
          ink.setLineDash([]);
          const marker = project([gameX, trackY, 0.025]);
          ink.beginPath();
          ink.arc(marker[0], marker[1], 4, 0, TAU);
          ink.strokeStyle = ACCENT;
          ink.lineWidth = 1.3;
          ink.stroke();
        }
      }

      const bodyEdge = bodySelected ? "#b49766" : "#96988f";
      // Four deck levels make a bevelled metal shell and leave the visible sidewalls exposed.
      const deck = (i, side, z, factor) => [BODY[i][0], side * BODY[i][1] * factor, z];
      for (const side of [-1, 1]) {
        for (let i = 0; i < BODY.length - 1; i++) {
          face(at(renderedX, [deck(i, side, .49, .91), deck(i+1, side, .49, .91),
            deck(i+1, side, .76, 1), deck(i, side, .76, 1)]),
          side < 0 ? "#6e7168" : "#575b54", bodyEdge);
          face(at(renderedX, [deck(i, side, .76, 1), deck(i+1, side, .76, 1),
            deck(i+1, side, .94, .91), deck(i, side, .94, .91)]),
          side < 0 ? "#aaa99d" : "#919388", bodyEdge);
        }
      }
      face(at(renderedX, BODY.map((_,i) => deck(i,-1,.94,.91))
        .concat(BODY.map((_,i) => deck(i,1,.94,.91)).reverse())), "#d1cec0", bodyEdge, 1);
      for (const i of [0, BODY.length - 1]) {
        face(at(renderedX, [deck(i,-1,.49,.91), deck(i,1,.49,.91),
          deck(i,1,.94,.91), deck(i,-1,.94,.91)]), "#76786e", bodyEdge);
        const end = BODY[i][0] + (i === 0 ? -0.004 : 0.004);
        for (const side of [-1,1]) {
          face(at(renderedX, [[end,.34*side,.76],[end,.57*side,.76],
            [end,.56*side,.86],[end,.33*side,.86]]), i === 0 ? "#a99379" : "#ede9d8", "#55594f", .55, .006);
        }
        face(at(renderedX, [[end,-.31,.60],[end,.31,.60],[end,.31,.69],[end,-.31,.69]]),
          "#343830", "#77786a", .5, .007);
      }

      const glass = (ids, tint) => {
        const shell = ids.map(i => ROOF[i]);
        const centre = shell.reduce((sum, p) => sum.map((v, i) => v + p[i] / shell.length), [0,0,0]);
        const window = shell.map(p => blend(p, centre, 0.15));
        const depthBias = 0.075;
        face(at(renderedX, shell), "#a09f91", bodyEdge, .7, depthBias);
        face(at(renderedX, window), tint, "#7b8075", .65, depthBias + .003);
      };
      glass([0, 1, 5, 4], "#333b39");
      glass([3, 2, 6, 7], "#3a4340");
      glass([1, 2, 6, 5], "#56605a");
      glass([0, 3, 7, 4], "#49534d");
      face(at(renderedX, [4,5,6,7].map(i => ROOF[i])), "#dfdbcb", bodyEdge, 1);
      for (const side of [-1,1]) {
        const y = side * .607;
        face(at(renderedX, [[-.19,y,1.01],[-.12,y,1.01],[-.12,side*.549,1.41],[-.19,side*.549,1.41]]),
          "#828477", null, 0, side < 0 ? .12 : -.07);
        face(at(renderedX, [[.64,side*.76,.86],[.83,side*.75,.87],
          [.87,side*.9,.89],[.70,side*.91,.91],[.64,side*.81,.94]]), "#8e9085", "#474b45", .7);
      }

      wheels.forEach(([axle, y], index) => {
        const side = Math.sign(y);
        const tracked = index === 0;
        const angle = (driving || tracked ? gpu : 0) * Math.PI / 6;
        const center = axle + renderedX;
        const plane = y + side * .13;
        const hubZ = .395;
        const ring = (radius, location, index, length = 24) => {
          const theta = TAU * index / length;
          return [center + radius * Math.cos(theta), location, hubZ + radius * Math.sin(theta)];
        };
        const outline = (radius, location) => Array.from({length:24}, (_,i) => ring(radius, location, i));
        const edges = [y-side*.08, y+side*.11];
        face(outline(.395, edges[0]), "#262925", "#4f544b");
        for (let i = 0; i < 24; i++) {
          face([ring(.395,edges[0],i), ring(.395,edges[0],i+1), ring(.395,edges[1],i+1), ring(.395,edges[1],i)],
            i % 3 === 0 ? "#373b33" : "#2e322d", "#353a32", .55);
        }
        face(outline(.393, plane), "#242823", tracked && !bodySelected ? ACCENT : "#606458",
          tracked && !bodySelected ? 1.6 : .7, .018);
        face(outline(.271, plane), "#454b41", "#85887a", .8, .023);
        face(outline(.218, plane), "#272c27", "#53594e", .6, .028);
        const spoke = (theta, radius, depth = plane) => [
          center + radius * Math.cos(theta), depth, hubZ + radius * Math.sin(theta)
        ];
        for (let i = 0; i < 5; i++) {
          const phase = (i * TAU / 5) - angle;
          face([spoke(phase-.22,.056), spoke(phase+.35,.065),
            spoke(phase+.14,.232), spoke(phase-.10,.231)],
          i === 0 && tracked ? ACCENT : "#aaa99b", "#55584e", .5, .041);
        }
        face(outline(.065, plane), tracked && !bodySelected ? ACCENT : "#c7c5b7", "#676b61", .6, .047);
      });

      faces.sort((a, b) => a.depth - b.depth);
      for (const face of faces) fill(face.vertices, face.color, face.edge, face.width);

      // Paint the left front rim markings after the shell so their phase is legible.
      const [frontAxle, leftSide] = wheels[0];
      const rimX = frontAxle + renderedX;
      const rimY = leftSide - .13;
      const rimPoint = (radius, theta) =>
        [rimX + radius * Math.cos(theta), rimY, .395 + radius * Math.sin(theta)];
      for (let i = 0; i < 5; i++) {
        const theta = i * TAU / 5 - gpu * Math.PI / 6;
        line([rimPoint(.070, theta), rimPoint(.224, theta)],
          i === 0 ? ACCENT : "#c1bfb2", i === 0 ? 2.4 : 1.30);
      }

      if (driving && game !== gpu) {
        // Mark the leading front bumper in world units on the same foreground plane.
        const front = gameX + BODY[BODY.length - 1][0];
        ink.setLineDash([5, 4]);
        line([[front, -.77, .08], [front, -.77, .76], [front, -.23, .76]], ACCENT, 1.7);
        ink.setLineDash([]);
        ink.font = "12px IBM Plex Mono, Microsoft YaHei, monospace";
        ink.textBaseline = "top";
        ink.fillStyle = "#ece9e2";
        ink.fillText("画面 " + (gpu * 20) + " cm", 14, 12);
        ink.fillStyle = ACCENT;
        ink.fillText("待画 " + (game * 20) + " cm", 14, 31);
      }

      if (!driving && game !== gpu) {
        const [x, y] = wheels[0];
        const theta = -(game * Math.PI / 6);
        const rim = [x + .53 * Math.cos(theta), y - 0.15, .395 + .53 * Math.sin(theta)];
        const start = [x + .27 * Math.cos(theta), y - 0.15, .395 + .27 * Math.sin(theta)];
        ink.setLineDash([3, 3]);
        line([start, rim], ACCENT, 1.8);
        ink.setLineDash([]);
        const tip = project(rim);
        ink.beginPath();
        ink.arc(tip[0], tip[1], 3, 0, TAU);
        ink.strokeStyle = ACCENT;
        ink.lineWidth = 1.3;
        ink.stroke();
      }

      canvas.setAttribute("aria-label",
        (driving ? "车辆移动" : "仅左前轮旋转") + "。游戏线程第 " + game +
        " 帧，渲染线程第 " + step(state.rtFrame) + " 帧，GPU 已绘制第 " + gpu +
        " 帧。方向键旋转视角，Home 恢复。");
    }

    function resetView() {
      yaw = INITIAL_YAW;
      elevation = INITIAL_ELEVATION;
      draw();
    }
    function orbit(dx, dy) {
      // Stay on the left side so the wheel being tracked always remains visible.
      yaw = clamp(yaw + dx, -2.66, -.47);
      elevation = clamp(elevation + dy, .20, .81);
      draw();
    }
    canvas.addEventListener("pointerdown", event => {
      if (drag || event.button !== 0) return;
      canvas.focus({preventScroll: true});
      canvas.setPointerCapture(event.pointerId);
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
      canvas.style.cursor = "grabbing";
    });
    canvas.addEventListener("pointermove", event => {
      if (!drag || drag.id !== event.pointerId) return;
      orbit((event.clientX - drag.x) * .009, (drag.y - event.clientY) * .007);
      drag.x = event.clientX;
      drag.y = event.clientY;
    });
    const resetDrag = event => {
      if (!drag || drag.id !== event.pointerId) return;
      drag = null;
      canvas.style.cursor = "grab";
    };
    canvas.addEventListener("pointerup", resetDrag);
    canvas.addEventListener("pointercancel", resetDrag);
    canvas.addEventListener("lostpointercapture", resetDrag);
    canvas.addEventListener("keydown", event => {
      const offsets = {ArrowLeft: [-.13,0], ArrowRight:[.13,0], ArrowUp:[0,.08], ArrowDown:[0,-.08]};
      if (event.key === "Home") {
        event.preventDefault();
        resetView();
      } else if (Object.hasOwn(offsets, event.key)) {
        event.preventDefault();
        orbit(...offsets[event.key]);
      }
    });
    window.addEventListener("resize", draw);
    if (window.ResizeObserver) new ResizeObserver(draw).observe(canvas);
    canvas.style.cursor = "grab";
    return {
      render(next) {
        state = next;
        draw();
      },
      resetView,
    };
  };
})();
