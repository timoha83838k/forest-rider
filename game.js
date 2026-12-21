(() => {
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const distEl = document.getElementById('dist');
  const fillEl = document.getElementById('progress-fill');
  const campEl = document.getElementById('camp');

  // Внутреннее пиксельное разрешение (маленькое — чтобы был чёткий пиксель)
  const VW = 180;
  let VH = 320;
  function resize() {
    VH = Math.round(VW * (window.innerHeight / window.innerWidth));
    canvas.width = VW;
    canvas.height = VH;
    ctx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);
  resize();

  let distance = 0, speed = 0, steer = 0, tilt = 0, tiltSupported = false;
  const CAMP_LEN = 1000;
  let campStart = 0;

  const keys = { gas: false, brake: false, left: false, right: false };
  function bindHold(el, key) {
    const on = e => { e.preventDefault(); keys[key] = true; };
    const off = e => { e.preventDefault(); keys[key] = false; };
    el.addEventListener('touchstart', on, {passive:false});
    el.addEventListener('touchend', off, {passive:false});
    el.addEventListener('touchcancel', off, {passive:false});
    el.addEventListener('mousedown', on);
    el.addEventListener('mouseup', off);
    el.addEventListener('mouseleave', off);
  }
  bindHold(document.getElementById('btn-gas'), 'gas');
  bindHold(document.getElementById('btn-brake'), 'brake');
  bindHold(document.getElementById('btn-left'), 'left');
  bindHold(document.getElementById('btn-right'), 'right');

  function enableTilt() {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(r => {
        if (r === 'granted') { tiltSupported = true; window.addEventListener('deviceorientation', onTilt); }
      }).catch(()=>{});
    } else {
      tiltSupported = true;
      window.addEventListener('deviceorientation', onTilt);
    }
  }
  function onTilt(e) { tilt = Math.max(-1, Math.min(1, (e.gamma || 0) / 25)); }
  document.addEventListener('touchstart', function once() {
    enableTilt();
    document.removeEventListener('touchstart', once);
  }, { once: true });

  // Препятствия
  const OBST = [
    { type: 'rock',   w: 14, h: 8,  color: '#6b6b6b', dark: '#4a4a4a' },
    { type: 'log',    w: 26, h: 7,  color: '#6b4a2b', dark: '#4a321a' },
    { type: 'puddle', w: 24, h: 8,  color: '#3a5a8a', dark: '#2a4066' }
  ];
  let obstacles = [];
  let spawnTimer = 0;

  function spawnObstacle() {
    const o = OBST[Math.floor(Math.random()*OBST.length)];
    const lane = (Math.random()*2 - 1) * 0.75;
    obstacles.push({ ...o, x: lane, z: 1.0 });
  }

  // Лес по сторонам: список объектов с фиксированным z (глубиной), уходящих вдаль
  let sideObjects = [];
  function initForest() {
    sideObjects = [];
    for (let i = 0; i < 40; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = (i / 40) * 1.0;
      const kind = ['tree','tree','bush','flower','stump'][Math.floor(Math.random()*5)];
      sideObjects.push({
        side,
        z,
        kind,
        offset: 0.35 + Math.random() * 0.65, // насколько далеко от тропы
        variant: Math.floor(Math.random()*3),
        seed: Math.random()
      });
    }
  }
  initForest();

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
    if (keys.gas) speed += 0.6 * dt;
    if (keys.brake) speed -= 1.2 * dt;
    if (!keys.gas && !keys.brake) speed -= 0.25 * dt;
    speed = Math.max(0, Math.min(1, speed));

    let target = tiltSupported ? tilt : 0;
    if (keys.left) target = -1;
    if (keys.right) target = 1;
    steer += (target - steer) * Math.min(1, dt * 8);

    distance += speed * 14 * dt;
    if (distance - campStart >= CAMP_LEN) campStart = distance;

    // Движение леса навстречу
    const move = (0.25 + speed * 0.85) * dt;
    for (const s of sideObjects) {
      s.z -= move;
      if (s.z <= 0) {
        s.z += 1.0;
        s.side = Math.random() < 0.5 ? -1 : 1;
        s.kind = ['tree','tree','bush','flower','stump'][Math.floor(Math.random()*5)];
        s.offset = 0.35 + Math.random() * 0.65;
        s.variant = Math.floor(Math.random()*3);
        s.seed = Math.random();
      }
    }

    spawnTimer += dt;
    if (spawnTimer > Math.max(0.35, 1.1 - speed * 0.7)) {
      spawnTimer = 0;
      spawnObstacle();
    }

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.z -= (0.35 + speed * 0.9) * dt;
      if (o.z <= 0) {
        if (Math.abs(o.x - steer) < 0.35 && speed > 0.2) speed *= 0.35;
        obstacles.splice(i, 1);
      }
    }

    distEl.textContent = distance < 1000 ? Math.floor(distance) + ' м' : (distance/1000).toFixed(2) + ' км';
    const left = Math.max(0, CAMP_LEN - (distance - campStart));
    campEl.textContent = 'До привала: ' + Math.floor(left) + ' м';
    fillEl.style.width = Math.min(100, ((distance - campStart) / CAMP_LEN) * 100) + '%';
  }

  // Помощники рисования
  function px(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }

  function drawPine(x, baseY, h) {
    // Ствол
    px(x - 2, baseY - h*0.25, 4, h*0.25, '#5a3d22');
    // Крона ступенями
    const layers = 4;
    for (let i = 0; i < layers; i++) {
      const t = i / layers;
      const w = (1 - t) * h * 0.55 + 4;
      const y = baseY - h*0.25 - (i * h*0.18);
      px(x - w/2, y - h*0.18, w, h*0.18, i % 2 ? '#2f6b2f' : '#255a25');
    }
    // Блики
    px(x - 2, baseY - h*0.95, 4, 6, '#4a8a4a');
  }

  function drawBirch(x, baseY, h) {
    px(x - 2, baseY - h*0.7, 4, h*0.7, '#e8e4d8');
    // чёрные полоски
    for (let i = 0; i < 5; i++) px(x - 2, baseY - h*0.7 + i*h*0.13, 2, 2, '#3a3a3a');
    // крона
    px(x - h*0.22, baseY - h, h*0.44, h*0.35, '#4a8a3a');
    px(x - h*0.16, baseY - h*1.08, h*0.32, h*0.18, '#5a9a4a');
    px(x + h*0.02, baseY - h*0.98, h*0.14, h*0.1, '#7aba5a');
  }

  function drawBush(x, baseY) {
    px(x - 8, baseY - 6, 16, 6, '#2f6b2f');
    px(x - 6, baseY - 10, 12, 5, '#3a7a3a');
    px(x - 3, baseY - 12, 6, 3, '#4a8a4a');
  }

  function drawStump(x, baseY) {
    px(x - 5, baseY - 5, 10, 5, '#5a3d22');
    px(x - 5, baseY - 6, 10, 2, '#8a6a4a');
  }

  function drawFlower(x, baseY, seed) {
    px(x, baseY - 4, 1, 4, '#3a7a3a');
    px(x - 1, baseY - 6, 3, 2, seed > 0.5 ? '#ffd84a' : '#ff6a6a');
  }

  function render() {
    const horizon = Math.floor(VH * 0.42);

    // Небо
    px(0, 0, VW, horizon, '#8fd0e8');
    px(0, 0, VW, horizon*0.4, '#6ab8d8');
    // Солнце
    px(VW*0.72, horizon*0.22, 18, 18, '#fff2a8');
    px(VW*0.72+3, horizon*0.22+3, 12, 12, '#fff8d0');

    // Дальний лес (силуэт)
    for (let x = 0; x < VW; x += 8) {
      const h = 12 + Math.sin(x*0.3)*4 + ((x*13)%7);
      px(x, horizon - h, 8, h, '#2a4a2a');
    }

    // Земля
    px(0, horizon, VW, VH - horizon, '#4a7a3a');

    // Тропа (сужается к горизонту)
    const pathTopW = 26;
    const pathBotW = VW * 0.85;
    ctx.fillStyle = '#8a6a3a';
    ctx.beginPath();
    ctx.moveTo(VW/2 - pathTopW/2, horizon);
    ctx.lineTo(VW/2 + pathTopW/2, horizon);
    ctx.lineTo(VW/2 + pathBotW/2, VH);
    ctx.lineTo(VW/2 - pathBotW/2, VH);
    ctx.closePath();
    ctx.fill();
    // Края тропы (тёмная линия)
    ctx.strokeStyle = '#6a4a2a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(VW/2 - pathTopW/2, horizon); ctx.lineTo(VW/2 - pathBotW/2, VH);
    ctx.moveTo(VW/2 + pathTopW/2, horizon); ctx.lineTo(VW/2 + pathBotW/2, VH);
    ctx.stroke();

    // Трава и мелкие детали вдоль тропы (полосы)
    for (let i = 0; i < 40; i++) {
      const z = (i / 40);
      const y = horizon + (VH - horizon) * z;
      const pathHalf = (pathTopW/2) + ((pathBotW - pathTopW)/2) * z;
      // кустики у края тропы
      px(VW/2 - pathHalf - 3, y, 3, 2, '#3a7a3a');
      px(VW/2 + pathHalf, y, 3, 2, '#3a7a3a');
    }

    // Сортируем объекты леса по z (дальние раньше)
    const sorted = [...sideObjects].sort((a,b) => b.z - a.z);
    for (const s of sorted) {
      const z = s.z; // 1 далеко, 0 близко
      const depth = 1 - z;
      const y = horizon + (VH - horizon) * depth * 0.95;
      const pathHalf = (pathTopW/2) + ((pathBotW - pathTopW)/2) * depth;
      const xBase = s.side < 0
        ? VW/2 - pathHalf - s.offset * 70 * (0.3 + depth)
        : VW/2 + pathHalf + s.offset * 70 * (0.3 + depth);
      const scale = 0.25 + depth * 0.9;

      if (s.kind === 'tree') {
        if (s.variant === 0) drawPine(xBase, y, 46 * scale);
        else if (s.variant === 1) drawBirch(xBase, y, 52 * scale);
        else drawPine(xBase, y, 38 * scale);
      } else if (s.kind === 'bush') drawBush(xBase, y);
      else if (s.kind === 'stump') drawStump(xBase, y);
      else drawFlower(xBase, y, s.seed);
    }

    // Препятствия на тропе
    for (const o of obstacles) {
      const depth = 1 - o.z;
      const y = horizon + (VH - horizon) * depth * 0.92;
      const pathHalf = (pathTopW/2) + ((pathBotW - pathTopW)/2) * depth;
      const scale = 0.3 + depth * 0.9;
      const cx = VW/2 + o.x * pathHalf;
      if (o.type === 'puddle') {
        px(cx - o.w*scale/2, y - 2, o.w*scale, 4, o.color);
        px(cx - o.w*scale/2 + 2, y - 3, o.w*scale - 4, 1, '#7aa8d8');
      } else {
        px(cx - o.w*scale/2, y - o.h*scale, o.w*scale, o.h*scale, o.color);
        px(cx - o.w*scale/2, y - o.h*scale, o.w*scale, 1.5, o.dark);
      }
    }

    // Бензобак и руль (пиксельно)
    const bikeY = VH - 62;
    // Бензобак
    px(VW/2 - 16, bikeY + 10, 32, 40, '#1a1a2e');
    px(VW/2 - 12, bikeY + 14, 24, 30, '#2a2a4e');
    px(VW/2 - 8, bikeY + 18, 16, 8, '#3a3a6e');
    // Руль
    px(VW/2 - 42, bikeY + 6, 84, 4, '#333');
    px(VW/2 - 44, bikeY + 10, 12, 6, '#444');
    px(VW/2 + 32, bikeY + 10, 12, 6, '#444');
    // Руки
    px(VW/2 - 46, bikeY + 14, 14, 16, '#c98a5a');
    px(VW/2 + 32, bikeY + 14, 14, 16, '#c98a5a');
  }
})();
