import * as THREE from 'three';

// --- Three.js 初期化 ---
const canvas = document.getElementById('app');
const spinBtn = document.getElementById('spinBtn');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f1115);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 1.6, 12);

const ambientLight = new THREE.AmbientLight(0x777777, 0.7);
scene.add(ambientLight);

const pointLight = new THREE.PointLight(0xffffff, 1.0);
pointLight.position.set(6, 6, 8);
scene.add(pointLight);

// --- リール ---
const reelGeometry = new THREE.CylinderGeometry(1, 1, 4, 48, 1, true); // 半径1, 高さ4, radialSegments48, openEnded:true
const reelMaterial = new THREE.MeshStandardMaterial({
    roughness: 0.85,
    metalness: 0.1,
    side: THREE.DoubleSide,
    color: 0x333333 // 無地のリール色
});

const reels = [];
const reelPositionsX = [-3, 0, 3];
reelPositionsX.forEach(posX => {
    const reel = new THREE.Mesh(reelGeometry, reelMaterial);
    reel.position.x = posX;
    reel.userData.isSpinning = false;
    reel.userData.targetRotation = 0;
    reel.userData.startTime = 0;
    reel.userData.duration = 0;
    reels.push(reel);
    scene.add(reel);
});

// --- 床 ---
const floorGeometry = new THREE.PlaneGeometry(30, 20);
const floorMaterial = new THREE.MeshStandardMaterial({ color: 0x1a1f2b });
const floor = new THREE.Mesh(floorGeometry, floorMaterial);
floor.rotation.x = -Math.PI / 2; // x軸に -90°回転
floor.position.y = -2.2;
scene.add(floor);

// --- 背景のクロスフェード ---
const textureLoader = new THREE.TextureLoader();
const saunaRoomTexture = textureLoader.load('public/bg/sauna_room.webp');
const zenForestTexture = textureLoader.load('public/bg/zen_forest.webp');

const bgPlaneGeometry = new THREE.PlaneGeometry(16, 9); // 16:9
const bgMaterialA = new THREE.MeshBasicMaterial({ map: saunaRoomTexture, side: THREE.DoubleSide });
const bgMaterialB = new THREE.MeshBasicMaterial({ map: zenForestTexture, transparent: true, opacity: 0, side: THREE.DoubleSide });

const bgPlaneA = new THREE.Mesh(bgPlaneGeometry, bgMaterialA);
bgPlaneA.position.z = -15; // カメラから遠ざける
scene.add(bgPlaneA);

const bgPlaneB = new THREE.Mesh(bgPlaneGeometry, bgMaterialB);
bgPlaneB.position.z = -14.99; // Aのすぐ手前 (z差は0.01)
scene.add(bgPlaneB);

let fadeAnimation = null;

function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function fadeToZen(duration = 900) {
    if (fadeAnimation) cancelAnimationFrame(fadeAnimation);
    const startOpacity = bgMaterialB.opacity;
    const startTime = performance.now();

    function animateFade(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        bgMaterialB.opacity = startOpacity + (1 - startOpacity) * easeInOutCubic(progress);

        if (progress < 1) {
            fadeAnimation = requestAnimationFrame(animateFade);
        } else {
            fadeAnimation = null;
        }
    }
    fadeAnimation = requestAnimationFrame(animateFade);
}

function fadeToSauna(duration = 700) {
    if (fadeAnimation) cancelAnimationFrame(fadeAnimation);
    const startOpacity = bgMaterialB.opacity;
    const startTime = performance.now();

    function animateFade(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        bgMaterialB.opacity = startOpacity + (0 - startOpacity) * easeInOutCubic(progress);

        if (progress < 1) {
            fadeAnimation = requestAnimationFrame(animateFade);
        } else {
            fadeAnimation = null;
        }
    }
    fadeAnimation = requestAnimationFrame(animateFade);
}

window.enterZenMode = () => fadeToZen();
window.exitZenMode = () => fadeToSauna();

// --- スピン挙動 ---
function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
}

function spin(totalDuration = 2000) {
    spinBtn.disabled = true;
    let reelsStoppedCount = 0;

    reels.forEach((reel, index) => {
        const delay = index * 180; // 180ms の段差
        const randomRotations = 3 + Math.random(); // 3〜4回転
        const randomOffset = Math.random() * Math.PI * 2; // ランダム停止オフセット

        reel.userData.isSpinning = true;
        reel.userData.startTime = performance.now() + delay;
        reel.userData.duration = totalDuration;
        reel.userData.startRotation = reel.rotation.y;
        reel.userData.targetRotation = reel.userData.startRotation + (randomRotations * Math.PI * 2) + randomOffset;

        // スピン開始時にリールを少し加速させるための初期回転速度
        reel.userData.currentSpeed = 0.1;
    });

    // 全てのリールが停止したかチェックするループ
    const checkStopInterval = setInterval(() => {
        reelsStoppedCount = reels.filter(r => !r.userData.isSpinning).length;
        if (reelsStoppedCount === reels.length) {
            clearInterval(checkStopInterval);
            spinBtn.disabled = false;

            // デモとして spin() 完了後に enterZenMode() → 4秒後 exitZenMode() を自動実行
            window.enterZenMode();
            setTimeout(() => {
                window.exitZenMode();
            }, 4000);
        }
    }, 100);
}

window.spin = spin;

// --- ループ＆リサイズ ---
function animate() {
    requestAnimationFrame(animate);

    const currentTime = performance.now();

    reels.forEach(reel => {
        if (reel.userData.isSpinning) {
            const elapsed = currentTime - reel.userData.startTime;
            if (elapsed < 0) return; // まだスピン開始時間になっていない

            const progress = Math.min(elapsed / reel.userData.duration, 1);
            const easedProgress = easeOutCubic(progress);

            reel.rotation.y = reel.userData.startRotation + (reel.userData.targetRotation - reel.userData.startRotation) * easedProgress;

            if (progress >= 1) {
                reel.userData.isSpinning = false;
            }
        }
    });

    renderer.render(scene, camera);
}
animate();

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onWindowResize);

// --- イベントリスナー ---
spinBtn.addEventListener('click', () => spin());