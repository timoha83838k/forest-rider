// ==========================================
// 1. СЦЕНА
// ==========================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB);
scene.fog = new THREE.Fog(0x87CEEB, 40, 180);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('gameContainer').appendChild(renderer.domElement);

// Свет
scene.add(new THREE.AmbientLight(0xffffff, 0.5));
const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
dirLight.position.set(30, 60, 30);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 1024;
dirLight.shadow.mapSize.height = 1024;
scene.add(dirLight);

// ==========================================
// 2. МИР
// ==========================================
const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1000),
    new THREE.MeshLambertMaterial({ color: 0x4a7c59 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const obstacles = [];
const MAX_OBSTACLES = 150;
const SPAWN_DISTANCE = 100;
const DESPAWN_DISTANCE = 40;

const trunkGeo = new THREE.CylinderGeometry(0.5, 0.7, 4, 6);
const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c4033 });
const treeGeo1 = new THREE.ConeGeometry(2.5, 5, 6);
const treeMat = new THREE.MeshLambertMaterial({ color: 0x2d5a27 });
const rockGeo = new THREE.DodecahedronGeometry(1.5);
const rockMat = new THREE.MeshLambertMaterial({ color: 0x7f8c8d });

function createTree() {
    const group = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 2;
    trunk.castShadow = true; trunk.receiveShadow = true;
    group.add(trunk);
    const tree1 = new THREE.Mesh(treeGeo1, treeMat);
    tree1.position.y = 5.5;
    tree1.castShadow = true; tree1.receiveShadow = true;
    group.add(tree1);
    return group;
}

function createRock() {
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.position.y = 1.5;
    rock.castShadow = true; rock.receiveShadow = true;
    return rock;
}

// Безопасный спавн
for (let i = 0; i < MAX_OBSTACLES; i++) {
    let type = Math.random() < 0.7 ? 'tree' : 'rock';
    let mesh = type === 'tree' ? createTree() : createRock();
    let angle = Math.random() * Math.PI * 2;
    let distance = 15 + Math.random() * 50; 
    let x = Math.cos(angle) * distance;
    let z = Math.sin(angle) * distance;
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    obstacles.push({ mesh: mesh, type: type, radius: type === 'tree' ? 2.5 : 1.5 });
}

// ==========================================
// 3. МОТОЦИКЛ
// ==========================================
const bikeGroup = new THREE.Group();
const bikeBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.8, 2.8),
    new THREE.MeshLambertMaterial({ color: 0xe74c3c })
);
bikeBody.position.y = 1.2;
bikeBody.castShadow = true;
bikeGroup.add(bikeBody);

const wheelGeo = new THREE.CylinderGeometry(0.6, 0.6, 0.3, 16);
const wheelMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
const frontWheelGroup = new THREE.Group();
const wheelFront = new THREE.Mesh(wheelGeo, wheelMat);
wheelFront.rotation.z = Math.PI / 2;
wheelFront.position.set(0, 0.6, -1.2);
frontWheelGroup.add(wheelFront);
bikeGroup.add(frontWheelGroup);
const wheelBack = new THREE.Mesh(wheelGeo, wheelMat);
wheelBack.rotation.z = Math.PI / 2;
wheelBack.position.set(0, 0.6, 1.2);
bikeGroup.add(wheelBack);
scene.add(bikeGroup);

// ==========================================
// 4. ФИЗИКА (на основе CubeGO)
// ==========================================
let player = {
    x: 0, z: 0, angle: 0, speed: 0, maxSpeed: 0.7,
    steerAngle: 0, lean: 0, radius: 1.5
};

// ==========================================
// 5. УПРАВЛЕНИЕ
// ==========================================
const joystickCanvas = document.getElementById('joystick-canvas');
const jCtx = joystickCanvas.getContext('2d');
let joystick = {
    active: false, startX: 0, startY: 0, maxDistance: 70,
    knobX: 0, knobY: 0, touchId: null
};

function resizeUI() {
    joystickCanvas.width = window.innerWidth;
    joystickCanvas.height = window.innerHeight;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    joystick.startX = window.innerWidth / 2;
    joystick.startY = window.innerHeight - 120;
}
window.addEventListener('resize', resizeUI);

// Обработка касаний
document.addEventListener('touchstart', (e) => {
    for (let i = 0; i < e.touches.length; i++) {
        let touch = e.touches[i];
        if (touch.clientY > window.innerHeight / 2) {
            let dist = Math.hypot(touch.clientX - joystick.startX, touch.clientY - joystick.startY);
            if (dist < 150) {
                joystick.active = true;
                joystick.touchId = touch.identifier;
                break;
            }
        }
    }
}, { passive: false });

document.addEventListener('touchmove', (e) => {
    for (let i = 0; i < e.touches.length; i++) {
        let touch = e.touches[i];
        if (joystick.active && touch.identifier === joystick.touchId) {
            let dx = touch.clientX - joystick.startX;
            let dy = touch.clientY - joystick.startY;
            let distance = Math.sqrt(dx * dx + dy * dy);
            if (distance > joystick.maxDistance) {
                dx = (dx / distance) * joystick.maxDistance;
                dy = (dy / distance) * joystick.maxDistance;
            }
            joystick.knobX = dx;
            joystick.knobY = dy;
        }
    }
}, { passive: false });

document.addEventListener('touchend', (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
        let touch = e.changedTouches[i];
        if (touch.identifier === joystick.touchId) {
            joystick.active = false;
            joystick.knobX = 0;
            joystick.knobY = 0;
        }
    }
}, { passive: false });

// ==========================================
// 6. ФИЗИКА И ЛОГИКА
// ==========================================
function updatePhysics() {
    // Руль
    let targetSteer = 0;
    if (joystick.active && Math.abs(joystick.knobX) > 10) {
        targetSteer = (joystick.knobX / joystick.maxDistance) * 0.6;
    }
    player.steerAngle += (targetSteer - player.steerAngle) * 0.15;

    // Газ
    if (joystick.active && joystick.knobY < -10) {
        player.speed += 0.01;
    } else if (joystick.active && joystick.knobY > 10) {
        player.speed -= 0.02;
    } else {
        player.speed *= 0.98;
    }

    if (player.speed > player.maxSpeed) player.speed = player.maxSpeed;
    if (player.speed < 0) player.speed = 0;

    // Поворот (зависит от скорости)
    if (Math.abs(player.speed) > 0.01) {
        player.angle += player.steerAngle * player.speed * 0.8;
    }

    // Наклон
    let targetLean = -player.steerAngle * (player.speed / player.maxSpeed) * 2;
    player.lean += (targetLean - player.lean) * 0.1;

    // Движение
    let moveX = Math.sin(player.angle) * player.speed;
    let moveZ = -Math.cos(player.angle) * player.speed;
    let nextX = player.x + moveX;
    let nextZ = player.z + moveZ;

    // Коллизии
    let collision = false;
    for (let obs of obstacles) {
        let dist = Math.hypot(nextX - obs.mesh.position.x, nextZ - obs.mesh.position.z);
        if (dist < player.radius + obs.radius) {
            collision = true;
            break;
        }
    }

    if (!collision) {
        player.x = nextX;
        player.z = nextZ;
    } else {
        player.speed *= 0.2;
    }

    // 3D-модель
    bikeGroup.position.set(player.x, 0, player.z);
    bikeGroup.rotation.y = player.angle;
    bikeGroup.rotation.z = player.lean;
    frontWheelGroup.rotation.y = player.steerAngle;

    // Мир
    for (let obs of obstacles) {
        let distToPlayer = Math.hypot(obs.mesh.position.x - player.x, obs.mesh.position.z - player.z);
        if (obs.mesh.position.z > player.z + DESPAWN_DISTANCE || distToPlayer > 150) {
            let angle = Math.random() * Math.PI * 2;
            let distance = SPAWN_DISTANCE + Math.random() * 50;
            obs.mesh.position.x = player.x + Math.cos(angle) * distance;
            obs.mesh.position.z = player.z - Math.sin(angle) * distance;
        }
    }

    // Камера
    let camTargetX = player.x;
    let camTargetZ = player.z + 15;
    let camTargetY = 12;
    camera.position.x += (camTargetX - camera.position.x) * 0.1;
    camera.position.y += (camTargetY - camera.position.y) * 0.1;
    camera.position.z += (camTargetZ - camera.position.z) * 0.1;
    camera.lookAt(player.x, 1, player.z - 5);

    document.getElementById('speed-display').innerText = 'Скорость: ' + Math.round(player.speed * 200);
}

// ==========================================
// 7. UI
// ==========================================
function drawUI() {
    jCtx.clearRect(0, 0, joystickCanvas.width, joystickCanvas.height);
    jCtx.beginPath();
    jCtx.arc(joystick.startX, joystick.startY, joystick.maxDistance, 0, Math.PI * 2);
    jCtx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    jCtx.fill();
    jCtx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    jCtx.lineWidth = 3;
    jCtx.stroke();

    let knobX = joystick.startX + joystick.knobX;
    let knobY = joystick.startY + joystick.knobY;
    jCtx.beginPath();
    jCtx.arc(knobX, knobY, 25, 0, Math.PI * 2);
    jCtx.fillStyle = joystick.active ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.4)';
    jCtx.fill();
}

// ==========================================
// 8. ЦИКЛ
// ==========================================
function animate() {
    requestAnimationFrame(animate);
    updatePhysics();
    drawUI();
    renderer.render(scene, camera);
}

resizeUI();
camera.position.set(0, 12, 15);
camera.lookAt(0, 0, 0);
animate();
