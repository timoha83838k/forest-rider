import * as THREE from 'three';
import * as CANNON from 'cannon-es';

// ==========================================
// 1. СЦЕНА (Three.js)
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

scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
dirLight.position.set(30, 60, 30);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 1024;
dirLight.shadow.mapSize.height = 1024;
scene.add(dirLight);

// ==========================================
// 2. ФИЗИЧЕСКИЙ МИР (Cannon-es)
// ==========================================
const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -9.82, 0)
});
world.broadphase = new CANNON.SAPBroadphase(world);
world.defaultContactMaterial.friction = 0.3;

// Земля (плоскость, чтобы колёса не проваливались)
const groundBody = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Plane(),
    material: new CANNON.Material('ground')
});
groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
world.addBody(groundBody);

// Визуальная земля (Three.js)
const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1000),
    new THREE.MeshLambertMaterial({ color: 0x4a7c59 })
);
groundMesh.rotation.x = -Math.PI / 2;
groundMesh.receiveShadow = true;
scene.add(groundMesh);

// ==========================================
// 3. МОТОЦИКЛ (Физика RaycastVehicle)
// ==========================================
// Шасси (коробка)
const chassisShape = new CANNON.Box(new CANNON.Vec3(0.6, 0.4, 1.4));
const chassisBody = new CANNON.Body({ mass: 150 });
chassisBody.addShape(chassisShape);
chassisBody.position.set(0, 3, 0);
world.addBody(chassisBody);

// Визуал мотоцикла
const bikeGroup = new THREE.Group();
const bikeBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.8, 2.8),
    new THREE.MeshLambertMaterial({ color: 0xe74c3c })
);
bikeBody.castShadow = true;
bikeGroup.add(bikeBody);

// Визуальные колёса (будут двигаться отдельно)
const wheelMeshes = [];
const wheelGeo = new THREE.CylinderGeometry(0.6, 0.6, 0.3, 16);
const wheelMat = new THREE.MeshLambertMaterial({ color: 0x111111 });

for (let i = 0; i < 4; i++) {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.castShadow = true;
    scene.add(wheel);
    wheelMeshes.push(wheel);
}
scene.add(bikeGroup);

// Создаём RaycastVehicle
const vehicle = new CANNON.RaycastVehicle({
    chassisBody: chassisBody,
    indexRightAxis: 0,
    indexUpAxis: 1,
    indexForwardAxis: 2
});

// Параметры колёс (из проверенного примера)
const wheelOptions = {
    radius: 0.6,
    directionLocal: new CANNON.Vec3(0, -1, 0),
    suspensionStiffness: 30,
    suspensionRestLength: 0.4,
    frictionSlip: 1.4,
    dampingRelaxation: 2.3,
    dampingCompression: 4.4,
    maxSuspensionForce: 100000,
    rollInfluence: 0.01,
    axleLocal: new CANNON.Vec3(0, 0, 1),
    chassisConnectionPointLocal: new CANNON.Vec3(-0.6, 0, 1.4),
    maxSuspensionTravel: 0.3,
    customSlidingRotationalSpeed: -30,
    useCustomSlidingRotationalSpeed: true
};

// Переднее левое
wheelOptions.chassisConnectionPointLocal.set(-0.6, 0, -1.4);
vehicle.addWheel(wheelOptions);
// Переднее правое
wheelOptions.chassisConnectionPointLocal.set(0.6, 0, -1.4);
vehicle.addWheel(wheelOptions);
// Заднее левое
wheelOptions.chassisConnectionPointLocal.set(-0.6, 0, 1.4);
vehicle.addWheel(wheelOptions);
// Заднее правое
wheelOptions.chassisConnectionPointLocal.set(0.6, 0, 1.4);
vehicle.addWheel(wheelOptions);

vehicle.addToWorld(world);

// ==========================================
// 4. УПРАВЛЕНИЕ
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
// 5. ЛЕС (Препятствия)
// ==========================================
const obstacles = [];
const MAX_OBSTACLES = 100;

// Создаём деревья (только визуал, физику можно добавить позже)
for (let i = 0; i < MAX_OBSTACLES; i++) {
    let type = Math.random() < 0.7 ? 'tree' : 'rock';
    let mesh;
    
    if (type === 'tree') {
        const group = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 4, 6), new THREE.MeshLambertMaterial({ color: 0x5c4033 }));
        trunk.position.y = 2;
        trunk.castShadow = true;
        group.add(trunk);
        const tree1 = new THREE.Mesh(new THREE.ConeGeometry(2.5, 5, 6), new THREE.MeshLambertMaterial({ color: 0x2d5a27 }));
        tree1.position.y = 5.5;
        tree1.castShadow = true;
        group.add(tree1);
        mesh = group;
    } else {
        mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5), new THREE.MeshLambertMaterial({ color: 0x7f8c8d }));
        mesh.position.y = 1.5;
        mesh.castShadow = true;
    }
    
    let angle = Math.random() * Math.PI * 2;
    let distance = 15 + Math.random() * 50;
    mesh.position.x = Math.cos(angle) * distance;
    mesh.position.z = Math.sin(angle) * distance;
    scene.add(mesh);
    obstacles.push({ mesh: mesh, type: type });
}

// ==========================================
// 6. ИГРОВОЙ ЦИКЛ
// ==========================================
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);
    
    const delta = Math.min(clock.getDelta(), 0.1);
    
    // --- УПРАВЛЕНИЕ ФИЗИКОЙ ---
    let engineForce = 0;
    let steering = 0;
    
    if (joystick.active) {
        // Газ (вверх)
        if (joystick.knobY < -10) {
            engineForce = -1500; // Сила двигателя
        } else if (joystick.knobY > 10) {
            engineForce = 800; // Тормоз/назад
        }
        
        // Руль
        if (Math.abs(joystick.knobX) > 10) {
            steering = -(joystick.knobX / joystick.maxDistance) * 0.6;
        }
    }
    
    // Применяем силу к задним колёсам (индексы 2 и 3)
    vehicle.applyEngineForce(engineForce, 2);
    vehicle.applyEngineForce(engineForce, 3);
    
    // Поворачиваем передние колёса (индексы 0 и 1)
    vehicle.setSteeringValue(steering, 0);
    vehicle.setSteeringValue(steering, 1);
    
    // --- ШАГ ФИЗИКИ ---
    world.step(1 / 60, delta, 3);
    
    // --- СИНХРОНИЗАЦИЯ ВИЗУАЛА ---
    // Шасси
    bikeGroup.position.copy(chassisBody.position);
    bikeGroup.quaternion.copy(chassisBody.quaternion);
    
    // Колёса
    for (let i = 0; i < 4; i++) {
        vehicle.updateWheelTransform(i);
        const transform = vehicle.getWheelTransformWorld(i);
        wheelMeshes[i].position.copy(transform.position);
        wheelMeshes[i].quaternion.copy(transform.quaternion);
    }
    
    // --- КАМЕРА (плавно следует) ---
    const camTarget = new THREE.Vector3(0, 8, 18);
    camTarget.applyQuaternion(chassisBody.quaternion);
    camTarget.add(chassisBody.position);
    
    camera.position.lerp(camTarget, 0.1);
    camera.lookAt(chassisBody.position);
    
    // --- UI ---
    const speed = chassisBody.velocity.length();
    document.getElementById('speed-display').innerText = 'Скорость: ' + Math.round(speed * 10);
    
    // --- ОТРИСОВКА ДЖОЙСТИКА ---
    jCtx.clearRect(0, 0, joystickCanvas.width, joystickCanvas.height);
    jCtx.beginPath();
    jCtx.arc(joystick.startX, joystick.startY, joystick.maxDistance, 0, Math.PI * 2);
    jCtx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    jCtx.fill();
    jCtx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    jCtx.lineWidth = 3;
    jCtx.stroke();

    jCtx.beginPath();
    jCtx.arc(joystick.startX + joystick.knobX, joystick.startY + joystick.knobY, 25, 0, Math.PI * 2);
    jCtx.fillStyle = joystick.active ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.4)';
    jCtx.fill();
    
    renderer.render(scene, camera);
}

// Запуск
resizeUI();
animate();
