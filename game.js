(() => {
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const distEl = document.getElementById('dist');
  const fillEl = document.getElementById('progress-fill');
  const campEl = document.getElementById('camp');

  let W = 0, H = 0, DPR = Math.min(window.devicePixelRatio || 1, 2);
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * DPR; canvas.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);
  resize();

  // Состояние
  let distance = 0;        // метры
  let speed = 0;           // 0..1
  let steer = 0;           // -1..1 (наклон телефона)
  let tilt = 0;            // целевой наклон
  let tiltSupported = false;
  let gameOver = false;

  const CAMP_LEN = 1000;
  let campStart = 0;

  // Управление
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

  // Гироскоп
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
  function onTilt(e) {
    // gamma: наклон влево-вправо (в портрете), диапазон ~ -30..30
    const g = e.gamma || 0;
    tilt = Math.max(-1, Math.min(1, g / 25));
  }
  document.addEventListener('touchstart', function once() {
    enableTilt();
    document.removeEventListener('touchstart', once);
  }, { once: true });

  // Препятствия
  const OBST = [
    { type: 'rock', w: 0.35, h: 0.18, color: '#6b6b6b' },
    { type: 'log',  w: 0.55, h: 0.14, color: '#6b4a2b' },
    { type: 'puddle', w: 0.5, h: 0.22, color: '#3a5a8a' }
  ];
  let obstacles = [];
  let spawnTimer = 0;

  function spawnObstacle() {
    const o = OBST[Math.floor(Math.random()*OBST.length)];
    const lane = (Math.random()*2 - 1) * 0.75; // -0.75..0.75 по ширине тропы
    obstacles.push({
      ...o,
      x: lane,
      z: 1.0,             // 1.0 = далеко, 0 = у нас
      speed: 0.004 + Math.random()*0.003
    });
  }

  // Игровой цикл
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
    if (gameOver) return;

    // Газ/тормоз
    if (keys.gas) speed += 0.6 * dt;
    if (keys.brake) speed -= 1.2 * dt;
    if (!keys.gas && !keys.brake) speed -= 0.25 * dt;
    speed = Math.max(0, Math.min(1, speed));

    // Поворот
    let targetSteer = tiltSupported ? tilt : 0;
    if (keys.left) targetSteer = -1;
    if (keys.right) targetSteer = 1;
    steer += (targetSteer - steer) * Math.min(1, dt * 8);

    // Дистанция
    const metersPerSec = 14; // при полном газе
    distance += speed * metersPerSec * dt;

    // Привал
    if (distance - campStart >= CAMP_LEN) {
      campStart = distance;
    }

    // Спавн
    spawnTimer += dt;
    const spawnInterval = Math.max(0.35, 1.1 - speed * 0.7);
    if (spawnTimer > spawnInterval) {
      spawnTimer = 0;
      spawnObstacle();
    }

    // Движение препятствий
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.z -= (0.35 + speed * 0.9) * dt;
      if (o.z <= 0) {
        // проверка столкновения
        const dx = Math.abs(o.x - steer);
        if (dx < (o.w * 0.5 + 0.18) && speed > 0.2) {
          speed *= 0.35;
        }
        obstacles.splice(i, 1);
      }
    }

    // HUD
    distEl.textContent = distance < 1000
      ? Math.floor(distance) + ' м'
      : (distance/1000).toFixed(2) + ' км';
    const left = Math.max(0, CAMP_LEN - (distance - campStart));
    campEl.textContent = 'До привала: ' + Math.floor(left) + ' м';
    fillEl.style.width = Math.min(100, ((distance - campStart) / CAMP_LEN) * 100) + '%';
  }

  function render() {
    // Фон: летний лес
    const horizon = H * 0.45;
    // Небо
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#7ec8e3');
    sky.addColorStop(1, '#c8e6b0');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizon);
    // Солнце
    ctx.fillStyle = '#fff2a8';
    ctx.beginPath();
    ctx.arc(W*0.75, horizon*0.35, W*0.07, 0, Math.PI*2);
    ctx.fill();
    // Лес (пиксельные треугольники)
    const treeColor = '#2e5d2e';
    for (let i = 0; i < 18; i++) {
      const tx = (i / 18) * W;
      const th = 40 + ((i * 37) % 30);
      ctx.fillStyle = treeColor;
      ctx.beginPath();
      ctx.moveTo(tx, horizon - th);
      ctx.lineTo(tx - 18, horizon);
      ctx.lineTo(tx + 18, horizon);
      ctx.closePath();
      ctx.fill();
    }
    // Земля/тропа
    ctx.fillStyle = '#4a7a3a';
    ctx.fillRect(0, horizon, W, H - horizon);
    // Тропа (перспектива)
    ctx.fillStyle = '#8a6a3a';
    ctx.beginPath();
    ctx.moveTo(W*0.5 - 40, horizon);
    ctx.lineTo(W*0.5 + 40, horizon);
    ctx.lineTo(W*1.1, H);
    ctx.lineTo(-W*0.1, H);
    ctx.closePath();
    ctx.fill();

    // Препятствия
    for (const o of obstacles) {
      const scale = 1 - o.z; // 0..1
      const y = horizon + (H - horizon) * (1 - o.z) * 0.9;
      const w = W * o.w * (0.3 + scale * 0.7);
      const h = H * o.h * (0.3 + scale * 0.7);
      const x = W*0.5 + o.x * W * 0.5 * (0.3 + scale * 0.7);
      ctx.fillStyle = o.color;
      ctx.fillRect(x - w/2, y - h, w, h);
    }

    // Бензобак + руль (вид от первого лица)
    const bikeY = H * 0.78;
    // Бензобак
    ctx.fillStyle = '#1a1a2e';
    ctx.beginPath();
    ctx.moveTo(W*0.5 - 70, H);
    ctx.lineTo(W*0.5 - 50, bikeY);
    ctx.lineTo(W*0.5 + 50, bikeY);
    ctx.lineTo(W*0.5 + 70, H);
    ctx.closePath();
    ctx.fill();
    // Руль
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(W*0.5 - 90, bikeY + 20);
    ctx.lineTo(W*0.5, bikeY - 10);
    ctx.lineTo(W*0.5 + 90, bikeY + 20);
    ctx.stroke();
    // Руки
    ctx.fillStyle = '#c98a5a';
    ctx.fillRect(W*0.5 - 110, bikeY + 10, 30, 40);
    ctx.fillRect(W*0.5 + 80, bikeY + 10, 30, 40);
  }
})();
