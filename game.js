(() => {
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const distEl = document.getElementById('dist');
  const speedEl = document.getElementById('speed');
  const fillEl = document.getElementById('progress-fill');
  const campEl = document.getElementById('camp');
  const markerEl = document.getElementById('camp-marker');

  const VW = 240;
  let VH = 426;
  function resize() {
    VH = Math.round(VW * (window.innerHeight / window.innerWidth));
    canvas.width = VW;
    canvas.height = VH;
    ctx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- Состояние ----------
  const state = {
    distance: 0,
    speed: 0,          // 0..1
    steer: 0,          // -1..1 сглаженный
    steerTarget: 0,
    tilt: 0,
    tiltSupported: false,
    shake: 0,
    time: 0,
    campStart: 0,
    campLen: 1000
  };

  // ---------- Управление ----------
  const keys = { gas:false, brake:false, left:false, right:false };
  function bindHold(id, key) {
    const el = document.getElementById(id);
    const on = e => { e.preventDefault(); keys[key] = true; el.classList.add('pressed'); };
    const off = e => { e.preventDefault(); keys[key] = false; el.classList.remove('pressed'); };
    el.addEventListener('touchstart', on, {passive:false});
    el.addEventListener('touchend', off, {passive:false});
    el.addEventListener('touchcancel', off, {passive:false});
    el.addEventListener('mousedown', on);
    el.addEventListener('mouseup', off);
    el.addEventListener('mouseleave', off);
  }
  bindHold('btn-gas','gas');
  bindHold('btn-brake','brake');
  bindHold('btn-left','left');
  bindHold('btn-right','right');

  function enableTilt() {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(r => {
        if (r === 'granted') { state.tiltSupported = true; window.addEventListener('deviceorientation', onTilt); }
      }).catch(()=>{});
    } else {
      state.tiltSupported = true;
      window.addEventListener('deviceorientation', onTilt);
    }
  }
  function onTilt(e) {
    state.tilt = Math.max(-1, Math.min(1, (e.gamma || 0) / 22));
  }
  document.addEventListener('touchstart', function once() {
    enableTilt();
    document.removeEventListener('touchstart', once);
  }, { once:true });

  // ---------- Мир: объекты вдоль дороги ----------
  const WORLD_LEN = 200; // условная длина сегмента мира
  const objects = [];
  function spawnWorldObject(z) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const r = Math.random();
    let kind, offset;
    if (r < 0.55) { kind = 'tree'; offset = 0.55 + Math.random()*1.4; }
    else if (r < 0.72) { kind = 'bush'; offset = 0.35 + Math.random()*0.5; }
    else if (r < 0.82) { kind = 'stump'; offset = 0.35 + Math.random()*0.4; }
    else if (r < 0.92) { kind = 'flower'; offset = 0.28 + Math.random()*0.35; }
    else { kind = 'rock_side'; offset = 0.4 + Math.random()*0.5; }
    objects.push({
      z, side, kind, offset,
      variant: Math.floor(Math.random()*4),
      seed: Math.random()
    });
  }
  for (let i = 0; i < 120; i++) spawnWorldObject(i * (WORLD_LEN/60));

  // Препятствия на дороге
  const OBST = [
    { type:'rock',   w:0.55, h:0.30, color:'#7a7a7a', dark:'#4a4a4a' },
    { type:'log',    w:0.85, h:0.25, color:'#6b4a2b', dark:'#3f2a15' },
    { type:'puddle', w:0.75, h:0.35, color:'#3a6a9a', dark:'#244a70' }
  ];
  const obstacles = [];
  let spawnTimer = 0;

  function spawnObstacle() {
    const o = OBST[Math.floor(Math.random()*OBST.length)];
    const lane = (Math.random()*2 - 1) * 0.62;
    obstacles.push({ ...o, x: lane, z: WORLD_LEN, hit:false });
  }

  // ---------- Игровой цикл ----------
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  function update(dt) {
    state.time += dt;

    // Газ / тормоз
    if (keys.gas) state.speed += 0.55 * dt;
    if (keys.brake) state.speed -= 1.1 * dt;
    if (!keys.gas && !keys.brake) state.speed -= 0.20 * dt;
    state.speed = Math.max(0, Math.min(1, state.speed));

    // Поворот
    let target = state.tiltSupported ? state.tilt : 0;
    if (keys.left) target = -1;
    if (keys.right) target = 1;
    state.steerTarget = target;
    state.steer += (target - state.steer) * Math.min(1, dt * 7);

    // Дистанция
    const metersPerSec = 18;
    state.distance += state.speed * metersPerSec * dt;

    // Привал
    if (state.distance - state.campStart >= state.campLen) {
      state.campStart = state.distance;
      state.shake = 0.15;
    }

    // Движение мира к нам
    const worldMove = (2 + state.speed * 22) * dt;
    for (const o of objects) o.z -= worldMove;
    for (let i = objects.length - 1; i >= 0; i--) {
      if (objects[i].z <= 0) { objects.splice(i, 1); spawnWorldObject(WORLD_LEN); }
    }

    // Спавн препятствий
    spawnTimer += dt;
    if (spawnTimer > Math.max(0.45, 1.3 - state.speed * 0.9)) {
      spawnTimer = 0;
      spawnObstacle();
    }
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.z -= worldMove;
      if (!o.hit && o.z < 8) {
        if (Math.abs(o.x - state.steer) < 0.35 && state.speed > 0.25) {
          o.hit = true;
          state.speed *= 0.35;
          state.shake = 0.25;
          if (navigator.vibrate) navigator.vibrate(40);
        }
      }
      if (o.z <= 0) obstacles.splice(i, 1);
    }

    // HUD
    distEl.textContent = state.distance < 1000
      ? Math.floor(state.distance) + ' м'
      : (state.distance/1000).toFixed(2) + ' км';
    speedEl.textContent = Math.floor(state.speed * 90) + ' км/ч';
    const left = Math.max(0, state.campLen - (state.distance - state.campStart));
    campEl.textContent = 'До привала: ' + Math.floor(left) + ' м';
    const p = Math.min(100, ((state.distance - state.campStart) / state.campLen) * 100);
    fillEl.style.width = p + '%';
    markerEl.style.left = p + '%';

    state.shake = Math.max(0, state.shake - dt);
  }

  // ---------- Рендер ----------
  const HORIZON_Y = () => Math.floor(VH * 0.40);
  const FOV = 0.9;

  function project(z, xOffset) {
    // z: 1..WORLD_LEN, где 1 — прямо перед нами
    const depth = Math.max(1, z);
    const scale = 1 / depth;
    const horizon = HORIZON_Y();
    const roadBottom = VH * 0.86;
    const y = horizon + (roadBottom - horizon) * scale;
    const cx = VW/2 + (xOffset * VW * 0.55) * scale - state.steer * 25 * scale;
    return { x: cx, y, scale };
  }

  function px(x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h));
  }

  function drawSky() {
    const horizon = HORIZON_Y();
    // Слои неба
    px(0, 0, VW, horizon, '#7ec8e8');
    px(0, 0, VW, horizon*0.35, '#5fb0d8');
    px(0, 0, VW, horizon*0.15, '#4a98c8');
    // Солнце
    const sx = VW*0.74, sy = horizon*0.28;
    px(sx-10, sy-2, 22, 22, '#fff3b0');
    px(sx-7, sy-4, 16, 26, '#fff3b0');
    px(sx-2, sy-5, 6, 28, '#fff3b0');
    px(sx-5, sy, 12, 10, '#fffbe0');
    // Облака
    const t = state.time * 4;
    for (let i = 0; i < 4; i++) {
      const cx = ((i*90 - t) % (VW+120) + (VW+120)) % (VW+120) - 60;
      const cy = horizon*0.18 + (i%2)*22;
      px(cx, cy, 34, 8, '#e8f4ff');
      px(cx+6, cy-5, 20, 6, '#f4fbff');
      px(cx+10, cy+6, 28, 5, '#c8e0f4');
    }
    // Дальний лес (силуэт с вариациями)
    for (let x = 0; x < VW; x += 6) {
      const h = 14 + Math.sin(x*0.25 + 1.3)*5 + ((x*17)%9);
      px(x, horizon - h, 6, h, '#2c5a2c');
      if ((x/6)%3 === 0) px(x+1, horizon-h-4, 4, 5, '#357035');
    }
    px(0, horizon-2, VW, 3, '#1f4220');
  }

  function drawGroundAndRoad() {
    const horizon = HORIZON_Y();
    const roadBottom = VH * 0.86;
    // Земля
    px(0, horizon, VW, VH - horizon, '#4a7a3a');
    px(0, horizon, VW, 8, '#5a8a45');
    // Тропа — трапеция с псевдо-3D изгибом
    ctx.fillStyle = '#8a6a3a';
    ctx.beginPath();
    const topW = 14, botW = VW * 0.95;
    ctx.moveTo(VW/2 - topW/2 - state.steer*10, horizon);
    ctx.lineTo(VW/2 + topW/2 - state.steer*10, horizon);
    ctx.lineTo(VW/2 + botW/2 - state.steer*30, roadBottom);
    ctx.lineTo(VW/2 - botW/2 - state.steer*30, roadBottom);
    ctx.closePath();
    ctx.fill();
    // Более тёмные колеи
    ctx.fillStyle = '#7a5a2a';
    ctx.beginPath();
    ctx.moveTo(VW/2 - 4 - state.steer*10, horizon);
    ctx.lineTo(VW/2 + 4 - state.steer*10, horizon);
    ctx.lineTo(VW/2 + botW*0.18 - state.steer*30, roadBottom);
    ctx.lineTo(VW/2 - botW*0.18 - state.steer*30, roadBottom);
    ctx.closePath();
    ctx.fill();
    // Края
    ctx.strokeStyle = '#5a3a1a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(VW/2 - topW/2 - state.steer*10, horizon); ctx.lineTo(VW/2 - botW/2 - state.steer*30, roadBottom);
    ctx.moveTo(VW/2 + topW/2 - state.steer*10, horizon); ctx.lineTo(VW/2 + botW/2 - state.steer*30, roadBottom);
    ctx.stroke();
  }

  function drawPine(x, baseY, h) {
    px(x-2, baseY-h*0.28, 4, h*0.28, '#5a3d22');
    const layers = 4;
    for (let i=0;i<layers;i++) {
      const t=i/layers;
      const w=(1-t)*h*0.55+4;
      const y=baseY-h*0.28-(i*h*0.18);
      px(x-w/2, y-h*0.18, w, h*0.18, i%2?'#2f6b2f':'#255a25');
    }
    px(x-2, baseY-h*0.92, 4, 6, '#4a8a4a');
  }
  function drawBirch(x, baseY, h) {
    px(x-2, baseY-h*0.72, 4, h*0.72, '#e8e4d8');
    for(let i=0;i<5;i++) px(x-2, baseY-h*0.72+i*h*0.13, 2, 2, '#3a3a3a');
    px(x-h*0.22, baseY-h, h*0.44, h*0.34, '#4a8a3a');
    px(x-h*0.16, baseY-h*1.07, h*0.32, h*0.18, '#5a9a4a');
    px(x+h*0.02, baseY-h*0.97, h*0.14, h*0.1, '#7aba5a');
  }
  function drawOak(x, baseY, h) {
    px(x-3, baseY-h*0.45, 6, h*0.45, '#4a321a');
    px(x-h*0.26, baseY-h*0.95, h*0.52, h*0.42, '#3a7a2a');
    px(x-h*0.18, baseY-h*1.05, h*0.36, h*0.22, '#4a8a35');
    px(x-h*0.06, baseY-h*0.92, h*0.28, h*0.12, '#6aaa4a');
  }
  function drawBush(x, baseY, s=1) {
    px(x-8*s, baseY-6*s, 16*s, 6*s, '#2f6b2f');
    px(x-6*s, baseY-10*s, 12*s, 5*s, '#3a7a3a');
    px(x-3*s, baseY-12*s, 6*s, 3*s, '#4a8a4a');
  }
  function drawStump(x, baseY) {
    px(x-5, baseY-5, 10, 5, '#5a3d22');
    px(x-5, baseY-6, 10, 2, '#8a6a4a');
  }
  function drawFlower(x, baseY, seed) {
    px(x, baseY-4, 1, 4, '#3a7a3a');
    px(x-1, baseY-6, 3, 2, seed>0.5 ? '#ffd84a' : '#ff6a6a');
  }
  function drawSideRock(x, baseY) {
    px(x-6, baseY-5, 12, 5, '#6b6b6b');
    px(x-4, baseY-8, 8, 3, '#8a8a8a');
  }

  function drawWorld() {
    const horizon = HORIZON_Y();
    const roadBottom = VH * 0.86;
    const FOCAL = 1.0;

    const renderList = [];
    for (const o of objects) renderList.push({ ...o, _type:'obj' });
    for (const o of obstacles) renderList.push({ ...o, _type:'obst' });

    renderList.sort((a,b) => b.z - a.z);

    for (const o of renderList) {
      if (o.z <= 1) continue;
      const depth = o.z;
      const scale = 1 / depth;
      const y = horizon + (roadBottom - horizon) * scale * 6;
      if (y > VH * 1.05) continue;

      if (o._type === 'obst') {
        // препятствие на дороге
        const scale2 = 1 / Math.max(1, o.z/6);
        const oy = horizon + (roadBottom - horizon) * scale2;
        const ox = VW/2 + (o.x * VW * 0.55) * scale2 - state.steer * 25 * scale2;
        const w = (o.w * VW * 0.55) * scale2;
        const h = (o.h * VW * 0.55) * scale2;
        if (o.type === 'puddle') {
          px(ox - w/2, oy - h*0.3, w, h*0.3, o.color);
          px(ox - w/2 + 3*scale2, oy - h*0.3, w*0.4, 2, '#7ab0e0');
        } else {
          px(ox - w/2, oy - h, w, h, o.color);
          px(ox - w/2, oy - h, w, 2, o.dark);
          if (o.type === 'log') {
            px(ox - w/2, oy - h, w, 2, '#8a6a4a');
            px(ox - w/2, oy - 2, w, 2, '#3f2a15');
          }
        }
        continue;
      }

      // Объект леса/придорожный
      const worldX = (VW * 0.55) * o.side * o.offset;
      const sx = VW/2 + worldX * scale - state.steer * 25 * scale;
      const baseY = y;
      const objScale = Math.min(1.6, 0.2 + scale * 1.6);

      if (o.kind === 'tree') {
        // тень
        px(sx - 6*objScale, baseY, 12*objScale, 2*objScale, 'rgba(20,40,20,0.35)');
        if (o.variant === 0) drawPine(sx, baseY, 70*objScale);
        else if (o.variant === 1) drawBirch(sx, baseY, 74*objScale);
        else if (o.variant === 2) drawOak(sx, baseY, 66*objScale);
        else drawPine(sx, baseY, 60*objScale);
      } else if (o.kind === 'bush') drawBush(sx, baseY, objScale);
      else if (o.kind === 'stump') drawStump(sx, baseY);
      else if (o.kind === 'flower') drawFlower(sx, baseY, o.seed);
      else if (o.kind === 'rock_side') drawSideRock(sx, baseY);
    }
  }

  function drawBike() {
    const bikeY = VH - 66;
    // Бензобак
    px(VW/2-18, bikeY+12, 36, 46, '#161626');
    px(VW/2-14, bikeY+16, 28, 34, '#242444');
    px(VW/2-10, bikeY+20, 20, 10, '#34346a');
    px(VW/2-4, bikeY+24, 8, 4, '#8a9ae0');
    // Руль
    px(VW/2-48, bikeY+8, 96, 4, '#2a2a2a');
    px(VW/2-50, bikeY+12, 14, 8, '#3a3a3a');
    px(VW/2+36, bikeY+12, 14, 8, '#3a3a3a');
    // Руки (с небольшим наклоном в сторону поворота)
    const handShift = state.steer * 4;
    px(VW/2-52+handShift, bikeY+16, 16, 18, '#c98a5a');
    px(VW/2+36+handShift, bikeY+16, 16, 18, '#c98a5a');
    // Перчатки
    px(VW/2-50+handShift, bikeY+18, 12, 6, '#222');
    px(VW/2+38+handShift, bikeY+18, 12, 6, '#222');
  }

  function render() {
    // Тряска
    let shX = 0, shY = 0;
    if (state.shake > 0) {
      shX = (Math.random()-0.5) * state.shake * 12;
      shY = (Math.random()-0.5) * state.shake * 8;
    }
    ctx.save();
    ctx.translate(Math.round(shX), Math.round(shY));

    drawSky();
    drawGroundAndRoad();
    drawWorld();
    drawBike();

    ctx.restore();
  }
})();
