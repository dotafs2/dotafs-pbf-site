(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const gold = '#daba84', paper = '#dedfd4', muted = '#a0a79b', grid = '#384038';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const signed = value => (value < 0 ? '−' : '+') + Math.abs(value).toFixed(2);
  const range = (steps, fn) => Array.from({length: steps + 1}, (_, i) => fn(i / steps));

  function surface(canvas) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const pxWidth = Math.round(width * scale), pxHeight = Math.round(height * scale);
    if (canvas.width !== pxWidth || canvas.height !== pxHeight) {
      canvas.width = pxWidth;
      canvas.height = pxHeight;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return {ctx, width, height};
  }
  function line(ctx, points, color, weight = 1, dash = []) {
    ctx.beginPath();
    points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function dot(ctx, p, radius, color) {
    ctx.beginPath();
    ctx.arc(p[0],p[1],radius,0,TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function label(ctx, text, x, y, color = muted, align = 'left') {
    ctx.fillStyle = color;
    ctx.font = '12px Consolas, "Microsoft YaHei", sans-serif';
    ctx.textAlign = align;
    ctx.fillText(text,x,y);
    ctx.textAlign = 'left';
  }
  function polygon(ctx, pts, fill) {
    ctx.beginPath();
    pts.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function camera(width,height,yaw,pitch,span,center=[0,0,0]) {
    const zoom = Math.min(width/span,height/4.7);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return point => {
      const x = point[0]-center[0], y = point[1]-center[1], z = point[2]-center[2];
      const side = cy*x - sy*z, toward = sy*x + cy*z;
      const depth = toward*cp + y*sp;
      const scale = zoom*11/(11-depth);
      return [width*.5+side*scale,height*.51-(y*cp-toward*sp)*scale,depth];
    };
  }
  function makeOrbit(canvas,initial,redraw) {
    const angle = [...initial];
    let drag = null;
    function move(dx,dy) {
      angle[0] += dx;
      angle[1] = clamp(angle[1]+dy,-1.12,1.12);
      redraw();
    }
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary) return;
      canvas.setPointerCapture(e.pointerId);
      drag = [e.clientX,e.clientY];
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag || !e.isPrimary) return;
      move((e.clientX-drag[0])*.009,(e.clientY-drag[1])*.007);
      drag = [e.clientX,e.clientY];
    });
    canvas.addEventListener('lostpointercapture', () => { drag = null; });
    canvas.addEventListener('keydown', e => {
      const steps = {ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.1],ArrowDown:[0,-.1]};
      if (steps[e.key]) { e.preventDefault(); move(...steps[e.key]); }
    });
    return {angle, reset() { angle.splice(0,2,...initial); }};
  }
  function waveDemo(root, ui) {
    const scene=root.querySelector('.scene'), gauge=root.querySelector('.gauge');
    const time=root.querySelector('[name=phase]'), pol=root.querySelector('[name=pol]');
    const front=root.querySelector('[data-action=front]');
    const orbit=makeOrbit(scene,[-.91,.25],ui.redraw);
    let phase=.18, singleRing=false;
    function setView(single) {
      singleRing=single;
      orbit.reset();
      if(single) orbit.angle.splice(0,2,0,0);
      front.setAttribute('aria-pressed',String(single));
      front.textContent=single?'看五圈传播':'正看中间一圈';
    }
    function drawGauge() {
      if (!gauge.clientWidth) return;
      const {ctx,width:w,height:h}=surface(gauge);
      const x=t=>4+t*(w-8), y=v=>h*.5-v*(h*.34);
      line(ctx,[[4,y(0)],[w-4,y(0)]],grid);
      for (const k of [-1,1]) {
        line(ctx,range(80,t=>[x(t),y(k*Math.sin(t*TAU))]),k===1?gold:muted,1.3,k===1?[]:[3,3]);
      }
      line(ctx,[[x(phase),4],[x(phase),h-3]],'#92988a',1,[2,3]);
      dot(ctx,[x(phase),y(Math.sin(phase*TAU))],3,gold);
    }
    function draw() {
      const {ctx,width:w,height:h}=surface(scene);
      const proj=camera(w,h,...orbit.angle,singleRing?4.2:8.1);
      const cross = pol.value === 'cross';
      const axis=cross?Math.PI/4:0;
      const sections=singleRing?[0]:[-2.6,-1.3,0,1.3,2.6];
      const kAt=z=>.23*Math.sin(TAU*(phase-z/5.2));
      function ringPoint(z,a,amplitude) {
        const x=Math.cos(a), y=Math.sin(a);
        return [x+amplitude*(Math.cos(2*axis)*x+Math.sin(2*axis)*y),
          y+amplitude*(Math.sin(2*axis)*x-Math.cos(2*axis)*y), z];
      }
      // Axial guides connect equal undeformed angles in the five transverse planes.
      if (!singleRing) {
        for (let i=0;i<8;i++) {
          const a=i*TAU/8;
          line(ctx,range(66,t=>{const z=-2.6+5.2*t;return proj(ringPoint(z,a,kAt(z)));}),'#40463e',1);
        }
        line(ctx,[proj([0,0,-3.2]),proj([0,0,3.25])],'#778172',1,[5,5]);
        const end=proj([0,0,3.25]);
        label(ctx,'+z',clamp(end[0]+3,8,w-23),clamp(end[1]+2,18,h-10));
      }
      for (const z of sections.sort((a,b)=>proj([0,0,a])[2]-proj([0,0,b])[2])) {
        const selected=z===0;
        const at=(angle,k)=>proj(ringPoint(z,angle,k));
        line(ctx,range(84,t=>at(TAU*t,0)),selected?'#919788':'#565c53',1,[3,4]);
        line(ctx,range(84,t=>at(TAU*t,kAt(z))),selected?gold:'#a6ad9e',selected?2.3:1.25);
        for (let i=0;i<20;i++) dot(ctx,at(i*TAU/20,kAt(z)),selected?2.8:1.9,selected?gold:'#c4c9bd');
        if (selected) {
          for (const [a,name,color] of [[axis,cross?'u':'x',gold],[axis+Math.PI/2,cross?'v':'y',paper]]) {
            const tip=at(a,kAt(z));
            line(ctx,[at(a+Math.PI,kAt(z)),tip],color,1.4);
            label(ctx,name,tip[0]+5,tip[1]-5,color);
          }
          dot(ctx,proj([0,0,0]),2.6,paper);
        }
      }
      label(ctx,'t/T = '+phase.toFixed(2),12,20,paper);
      const strain=Math.sin(phase*TAU), change=2*strain;
      ui.set('axis1',cross?'u 臂':'x 臂'); ui.set('axis2',cross?'v 臂':'y 臂');
      ui.set('length1',signed(change)+' am'); ui.set('length2',signed(-change)+' am');
      const first=cross?'u':'x',second=cross?'v':'y';
      ui.set('explain',Math.abs(strain)<.03?'中间一圈此刻接近原来的圆，两臂的改变量都接近零。':
        '中间一圈的 '+(strain>0?first:second)+' 臂伸长，'+(strain>0?second:first)+' 臂缩短。1 am = 10⁻¹⁸ m。');
      drawGauge();
      time.value=String(Math.round(phase*1000));
    }
    time.addEventListener('input',()=>{phase=Number(time.value)/1000;ui.pause();draw();});
    pol.addEventListener('change',draw);
    front.addEventListener('click',()=>{setView(!singleRing);draw();});
    return {draw, tick(dt){phase=(phase+dt/8)%1;},reset(){phase=.18;pol.value='plus';setView(false);}};
  }
  function volumeDemo(root,ui) {
    const scene=root.querySelector('.scene'), slider=root.querySelector('[name=radius]');
    const orbit=makeOrbit(scene,[-.46,.65],ui.redraw);
    let radius=1.45, direction=1;
    const angle=.60, dr=.4, dz=.5;
    // The renderer uses a vertical second coordinate. Map cylindrical z to that axis.
    function draw() {
      const {ctx,width:w,height:h}=surface(scene);
      const proj=camera(w,h,...orbit.angle,7.3,[.40,0,.12]);
      const polar=(r,a,z=0)=>proj([r*Math.cos(a),z,r*Math.sin(a)]);
      const arc=(r,z,a0,a1)=>range(40,t=>polar(r,a0+(a1-a0)*t,z));
      const a0=-.08, a1=a0+angle;
      for (const r of [1,2,3]) line(ctx,arc(r,0,0,TAU),'#464e44',1);
      for (let i=0;i<12;i++) line(ctx,[polar(0,0),polar(3.2,i*TAU/12)],grid,1);
      const origin=polar(0,0);
      line(ctx,[origin,polar(0,0,1.2)],'#91998b',1);
      label(ctx,'z',polar(0,0,1.2)[0]-10,polar(0,0,1.2)[1],paper);
      dot(ctx,origin,2.7,paper);
      label(ctx,'O',origin[0]-14,origin[1]+12);
      function outline(r,z) {return [...arc(r+dr/2,z,a0,a1),...arc(r-dr/2,z,a1,a0),polar(r+dr/2,a0,z)];}
      line(ctx,outline(1,0),'#b4bbab',1.2,[4,4]);
      const inner=radius-dr/2,outer=radius+dr/2;
      const faces=[];
      function face(points,fill) {faces.push({points,fill,z:points.reduce((s,p)=>s+p[2],0)/points.length});}
      for (let i=0;i<28;i++) {
        const a=a0+i*angle/28,b=a+angle/28;
        for (const r of [inner,outer]) face([polar(r,a,0),polar(r,b,0),polar(r,b,dz),polar(r,a,dz)],r===outer?'#846b49':'#695a43');
      }
      for (const a of [a0,a1]) face([polar(inner,a),polar(outer,a),polar(outer,a,dz),polar(inner,a,dz)],'#786348');
      face(outline(radius,dz),'#a28a62');
      face(outline(radius,0),'#6d5d45');
      for (const f of faces.sort((a,b)=>a.z-b.z)) polygon(ctx,f.points,f.fill);
      for (const z of [0,dz]) line(ctx,outline(radius,z),'#cab286',1.2);
      for (const a of [a0,a1]) for (const r of [inner,outer]) line(ctx,[polar(r,a),polar(r,a,dz)],'#c5ad80',1.1);
      line(ctx,arc(radius,dz+.012,a0,a1),'#ffdc9f',3.2);
      const middle=polar(radius,(a0+a1)/2,dz+.012);
      dot(ctx,middle,2.8,paper);
      const marker=[clamp(middle[0]-12,20,w-110),clamp(middle[1]-42,26,h-40)];
      line(ctx,[middle,marker,[marker[0]+8,marker[1]]],gold,1);
      label(ctx,'r Δθ',marker[0]+10,marker[1]+4,gold);
      line(ctx,[origin,polar(radius,a0,0)],'#b9bfae',1.1,[3,3]);
      label(ctx,'Δθ',polar(.59,a0+angle/2)[0],polar(.59,a0+angle/2)[1]+14,muted);
      ui.set('radius',radius.toFixed(2)+' m');ui.set('arc',(radius*angle).toFixed(2)+' m');
      ui.set('volume',(radius*dr*angle*dz).toFixed(3)+' m³');
      ui.set('explain','相对 1 m 处的参照块，金色弧长和体积都变成了 '+radius.toFixed(2)+' 倍。');
      slider.value=String(Math.round(radius*100));
    }
    slider.addEventListener('input',()=>{radius=Number(slider.value)/100;ui.pause();draw();});
    return {draw,tick(dt){radius+=direction*dt*.42;if(radius>=3 || radius<=1){radius=clamp(radius,1,3);direction*=-1;}},
      reset(){radius=1.45;direction=1;orbit.reset();}};
  }
  function quantumDemo(root,ui) {
    const canvas=root.querySelector('.distribution'),state=root.querySelector('[name=state]');
    const bins=49,limit=3.5,binWidth=2*limit/bins;
    const counts=new Uint32Array(bins);
    let count=0,last=0,sumSquares=0,elapsed=0;
    const normal=()=>Math.sqrt(-2*Math.log(1-Math.random()))*Math.cos(TAU*Math.random());
    function add(n) {
      for(let i=0;i<n;i++){
        const g=normal();
        last=state.value==='vacuum'?g/Math.SQRT2:(Math.random()<.5?-1:1)*Math.hypot(g,normal(),normal())/Math.SQRT2;
        const index=Math.floor((last+limit)/binWidth);
        if(index>=0 && index<bins) counts[index]++;
        count++;sumSquares+=last*last;
      }
    }
    function clear(){counts.fill(0);count=0;last=0;sumSquares=0;elapsed=0;}
    function draw() {
      const {ctx,width:w,height:h}=surface(canvas);
      const left=43,right=w-16,top=32,base=h-32,dx=(right-left)/bins;
      const maxDensity=Math.max(.7,...Array.from(counts,v=>v/(Math.max(1,count)*binWidth)))*1.05;
      const x=q=>left+(q+limit)/(2*limit)*(right-left),y=p=>base-p/maxDensity*(base-top);
      for(const level of [0,.2,.4,.6]) {
        line(ctx,[[left,y(level)],[right,y(level)]],grid,1);
        label(ctx,level.toFixed(1),left-7,y(level)+4,muted,'right');
      }
      for(let q=-3;q<=3;q++) label(ctx,String(q),x(q),base+19,muted,'center');
      line(ctx,[[x(0),top],[x(0),base]],'#737b6c',1,[3,5]);
      counts.forEach((v,i)=>{
        const binTop=y(v/(Math.max(1,count)*binWidth));
        ctx.fillStyle='#858e7f';ctx.fillRect(left+i*dx+.5,binTop,Math.max(1,dx-1),base-binTop);
      });
      const one=state.value==='one';
      line(ctx,range(220,t=>{
        const q=-limit+2*limit*t;
        return [x(q),y(Math.exp(-q*q)/Math.sqrt(Math.PI)*(one?2*q*q:1))];
      }),gold,2.4);
      if(count && Math.abs(last)<=limit) {
        const xx=x(last);
        polygon(ctx,[[xx,base-1],[xx-4,base+6],[xx+4,base+6]],gold);
      }
      label(ctx,'概率密度',11,18,muted);
      label(ctx,'q',right,base+21,paper);
      ui.set('count',count.toLocaleString('zh-CN'));ui.set('last',count?signed(last):'—');
      ui.set('mean',count?(sumSquares/count).toFixed(2):'—');
      ui.set('expected','理论平均 q² = '+(one?'1.50':'0.50'));
      ui.set('explain',one?'|1⟩ 的理论密度在 q = 0 降到零，读数分布在两侧。金色三角标出最新一笔。':
        '|0⟩ 的理论密度在 q = 0 最高，单次读数仍有宽度。金色三角标出最新一笔。');
    }
    state.addEventListener('change',()=>{clear();draw();});
    root.querySelector('[data-action=sample]').addEventListener('click',()=>{add(200);draw();});
    return {draw,tick(dt){elapsed+=dt;if(elapsed>=.17){add(Math.floor(elapsed/.17));elapsed%=.17;}},
      reset(){state.value='vacuum';clear();}};
  }

  const builders={wave:waveDemo,volume:volumeDemo,quantum:quantumDemo};
  for(const root of document.querySelectorAll('[data-demo]')) {
    const playButton=root.querySelector('[data-action=play]');
    const fields=Object.fromEntries([...root.querySelectorAll('[data-field]')].map(el=>[el.dataset.field,el]));
    let playing=!reducedMotion.matches, visible=false, frame=0, previous=0, demo;
    const ui={redraw:()=>demo?.draw(), pause:()=>setPlaying(false),set(name,value){
      if(fields[name].textContent!==value) fields[name].textContent=value;
    }};
    demo=builders[root.dataset.demo](root,ui);
    function tick(now) {
      frame=0;
      if(!playing||!visible||document.hidden) {previous=0;return;}
      const dt=previous?Math.min(.1,(now-previous)/1000):0;
      previous=now;
      demo.tick(dt);
      demo.draw();
      frame=requestAnimationFrame(tick);
    }
    function schedule(){
      if(frame) cancelAnimationFrame(frame);
      frame=0;previous=0;
      if(playing&&visible&&!document.hidden) frame=requestAnimationFrame(tick);
    }
    function setPlaying(value){
      playing=value;
      playButton.textContent=playing?'暂停':'播放';
      playButton.setAttribute('aria-label',(playing?'暂停':'播放')+root.querySelector('.figure-head b').textContent);
      schedule();
    }
    playButton.addEventListener('click',()=>setPlaying(!playing));
    root.querySelector('[data-action=reset]').addEventListener('click',()=>{setPlaying(false);demo.reset();demo.draw();});
    const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;schedule();});
    observer.observe(root);
    new ResizeObserver(()=>demo.draw()).observe(root.querySelector('.instrument'));
    document.addEventListener('visibilitychange',schedule);
    reducedMotion.addEventListener('change',e=>{if(e.matches) setPlaying(false);});
    setPlaying(playing);
    demo.draw();
  }
  const items=[...document.querySelectorAll('.toc a')].map(a=>[a,document.querySelector(a.hash)]);
  function updateToc(){
    let current=items[0][0], nearest=-Infinity;
    for(const [a,target] of items){
      const top=target.getBoundingClientRect().top;
      if(top<=100 && top>nearest){current=a;nearest=top;}
    }
    for(const [a] of items) {
      if(a===current)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');
    }
  }
  let pending=false;
  window.addEventListener('scroll',()=>{if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;updateToc();});}},{passive:true});
  document.querySelectorAll('.mobile-toc a').forEach(a=>a.addEventListener('click',()=>{a.closest('details').open=false;}));
  updateToc();
})();
