// ===== Three.js loader（CDN 2段フェイルオーバー）=====
async function loadThree(){
  const urls=[
    'https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js',
    'https://unpkg.com/three@0.165.0/build/three.module.js'
  ];
  let lastErr;
  for(const u of urls){
    try { return await import(u); } catch(e){ lastErr = e; }
  }
  throw new Error('Three.jsを読み込めません: '+(lastErr?.message||'unknown'));
}

// Main async function to initialize Three.js and game logic
(async () => {
    const THREE = await loadThree(); // Load Three.js here

    // Function to attach the sauna background (no longer used for 3D background)
    function attachYourSaunaBackground(scene) {
        // This function is now a placeholder as background is handled by CSS
    }

    // ===== 個別画像を読み込み、THREE.Textureとして返す =====
    async function loadSymbolTextures(fileList, renderer){
      const textureLoader = new THREE.TextureLoader();
      const textures = await Promise.all(fileList.map(file => textureLoader.loadAsync(file)));
      return textures;
    }

    function baseName(path){
      const s = path.split('/').pop() || path;
      return s.replace(/\.[^.]+$/, '');
    }

    function shuffle(arr){ return arr.map(a=>[Math.random(),a]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]); }

    // ===== ここをあなたの実ファイル名に合わせて編集してください =====
    const SYMBOL_FILES = [
      'public/saunahat.png',
      'public/bihita.png',
      'public/rouryusetto.png'
    ];
    // ===========================================================

    // ===== 定数（セル計算） =====
    const CELLS = SYMBOL_FILES.length; // Number of unique symbols
    // For cube, each face is a symbol, so we need to map symbols to faces
    // We have 3 symbols, so we'll map them to 3 faces and repeat/use default for others

    // ===== リール作成（各リールでシャッフル順を使用） =====
    const reels = [];

    // Define steam material
    const steamMaterial = new THREE.MeshStandardMaterial({
        color: 0xFFFFFF, // White/light color
        transparent: true,
        opacity: 0.6, // Semi-transparent
        roughness: 0.5,
        metalness: 0.1
    });

    // Basic Three.js setup
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('app'), alpha: true });
    const spinBtn = document.getElementById('spinBtn');
    const warm = new THREE.PointLight(0xfff1cc, 40, 30); // Define warm light here

    renderer.setSize(window.innerWidth, window.innerHeight);
    document.body.appendChild(renderer.domElement);

    camera.position.z = 4;

    // Function to create and animate 3D text using CanvasTexture
    function showWinText(text, scene, camera, duration = 2000) {
        // Create a 2D canvas
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.width = 512; // Power of 2
        canvas.height = 256; // Power of 2

        context.font = 'Bold 100px Arial'; // Use a common system font
        context.fillStyle = '#FFD700'; // Gold color
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(text, canvas.width / 2, canvas.height / 2);

        // Create a Three.js texture from the canvas
        const texture = new THREE.CanvasTexture(canvas);
        texture.needsUpdate = true;

        // Create a plane geometry and material
        const textMaterial = new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            opacity: 0, // Start invisible
            side: THREE.DoubleSide // Show on both sides
        });
        const textGeometry = new THREE.PlaneGeometry(canvas.width / 100, canvas.height / 100); // Adjust size

        const textMesh = new THREE.Mesh(textGeometry, textMaterial);

        // Position behind cubes
        textMesh.position.set(0, 0.5, -5); // Centered, same height as cubes, behind

        scene.add(textMesh);

        // Animation: move forward and fade in/out
        const startTime = performance.now();
        const startZ = textMesh.position.z;
        const endZ = camera.position.z - 2; // In front of camera

        function animateText() {
            const elapsed = performance.now() - startTime;
            const progress = Math.min(elapsed / duration, 1);

            // Fade in
            textMaterial.opacity = progress;

            // Move forward
            textMesh.position.z = startZ + (endZ - startZ) * progress;

            if (progress < 1) {
                requestAnimationFrame(animateText);
            } else {
                // Fade out and remove after a delay
                setTimeout(() => {
                    const fadeOutDuration = 500;
                    const fadeOutStartTime = performance.now();
                    function fadeOutText() {
                        const fadeOutElapsed = performance.now() - fadeOutStartTime;
                        const fadeOutProgress = Math.min(fadeOutElapsed / fadeOutDuration, 1);
                        textMaterial.opacity = 1 - fadeOutProgress;

                        if (fadeOutProgress < 1) {
                            requestAnimationFrame(fadeOutText);
                        } else {
                            scene.remove(textMesh);
                            textGeometry.dispose();
                            textMaterial.dispose();
                            texture.dispose();
                        }
                    }
                    requestAnimationFrame(fadeOutText);
                }, 500); // Delay before fade out
            }
        }
        requestAnimationFrame(animateText);
    }

    // ===== スピン制御（縦オフセットで回転表現）=====
    let spinning = false;
    let anims = [];
    const easeOutCubic = t => 1 - Math.pow(1-t, 3);

    // Helper to calculate target rotation for a specific symbol index
    function rotationToLand(startRotation, targetIdx, extraTurns = 4) {
        // Each symbol is on a face, 90 degrees apart (PI/2 radians)
        // We want to land on targetIdx, which corresponds to a specific face rotation
        // Assuming symbols are on faces that rotate around X-axis (e.g., front, top, back, bottom)
        // 0: front, 1: top, 2: back, 3: bottom
        const targetRotations = [
            0,                  // stopIdx 0 (saunahat) -> front face (+Z)
            Math.PI / 2,        // stopIdx 1 (bihita) -> top face (+Y)
            3 * Math.PI / 2     // stopIdx 2 (rouryusetto) -> bottom face (-Y)
        ];
        const targetFaceRotation = targetRotations[targetIdx];

        let currentRotation = startRotation % (2 * Math.PI); // Normalize current rotation to 0-2PI
        if (currentRotation < 0) currentRotation += 2 * Math.PI;

        let deltaRotation = targetFaceRotation - currentRotation;

        // Ensure we always spin forward and complete extra turns
        if (deltaRotation < 0) deltaRotation += 2 * Math.PI; // Spin forward to target

        return deltaRotation + extraTurns * (2 * Math.PI); // Add extra full turns
    }

    function startSpin(){
      if(spinning) return;
      spinning = true;
      spinBtn.disabled = true;
      spinBtn.textContent = '整い中…';

      // Apply steam material to reels
      reels.forEach(r => {
          r.mesh.material = steamMaterial;
      });

      anims = reels.map((r,i)=>{
        const startRotation = r.mesh.rotation.x;
        const stopIdx = Math.floor(Math.random()*CELLS); // Random symbol to land on
        const deltaRotation = rotationToLand(startRotation, stopIdx, 4 + i); // More turns for later reels
        const dur = 1.6 + i*0.45;
        return { reel:r, startRotation, deltaRotation, dur, t:0, stopIdx };
      });
    }

    // ===== ループ =====
    let last = performance.now();
    function animate() {
        requestAnimationFrame(animate);

        if(spinning){
            let finished = 0;
            for(const a of anims){
                a.t += (performance.now() - last) / 1000; // Use actual delta time
                const p = Math.min(a.t/a.dur, 1);
                const e = easeOutCubic(p);
                a.reel.mesh.rotation.x = a.startRotation + a.deltaRotation * e;
                if(p>=1) finished++;
            }
            if(finished===anims.length){
                spinning = false;
                spinBtn.disabled = false;
                spinBtn.textContent = '整う';

                // Snap rotation to nearest face for perfect alignment
                reels.forEach(r => {
                    const normalizedRotation = (r.mesh.rotation.x % (2 * Math.PI) + (2 * Math.PI)) % (2 * Math.PI);
                    const nearestFaceRotation = Math.round(normalizedRotation / (Math.PI / 2)) * (Math.PI / 2);
                    r.mesh.rotation.x = nearestFaceRotation;
                });

                // Restore original materials to reels
                reels.forEach(r => {
                    r.mesh.material = r.originalMaterials;
                });

                // Determine landed symbol for each reel
                const landedSymbols = anims.map(a => {
                    const finalRotation = a.reel.mesh.rotation.x;
                    const normalizedRotation = (finalRotation % (2 * Math.PI) + (2 * Math.PI)) % (2 * Math.PI);

                    // Round normalizedRotation to the nearest target face rotation
                    const nearestFaceRotation = Math.round(normalizedRotation / (Math.PI / 2)) * (Math.PI / 2);

                    // Now, map the nearest rotation to the symbol that would be on that face
                    if (Math.abs(nearestFaceRotation - 0) < 0.01) { // Front face (+Z)
                        return SYMBOL_FILES[0]; // saunahat
                    } else if (Math.abs(nearestFaceRotation - Math.PI / 2) < 0.01) { // Top face (+Y)
                        return SYMBOL_FILES[1]; // bihita
                    } else if (Math.abs(nearestFaceRotation - Math.PI) < 0.01) { // Back face (-Z)
                        return null; // Not a winning symbol
                    } else if (Math.abs(nearestFaceRotation - 3 * Math.PI / 2) < 0.01) { // Bottom face (-Y)
                        return SYMBOL_FILES[2]; // rouryusetto
                    }
                    return null; // Should not happen
                });

                // Win if all landed symbols are not null and are the same
                const win = landedSymbols.every(symbol => symbol !== null && symbol === landedSymbols[0]);
                console.log("landedSymbols:", landedSymbols); // 追加
                console.log("Win condition:", win); // 追加

                if(win){
                    console.log("Win block executed!"); // 追加
                    const base = warm.intensity;
                    let flashCount = 0;
                    const maxFlashes = 3;
                    const flashInterval = 100; // ms

                    const flash = () => {
                        if (flashCount < maxFlashes * 2) { // *2 for on/off cycles
                            warm.intensity = (flashCount % 2 === 0) ? 200 : base; // Flash on/off
                            flashCount++;
                            setTimeout(flash, flashInterval);
                        } else {
                            warm.intensity = base; // Ensure it returns to base
                        }
                    };
                    flash();
                    console.log("Light flash initiated"); // 追加

                    // Show 3D win text
                    showWinText('整ったー！', scene, camera);

                    // Change background to mori.png on win
                    document.body.style.backgroundImage = 'url(public/mori.png)';
                    console.log("Background changed to mori.png"); // 追加

                }else{
                    // Revert background to saunarumu.png on loss
                    document.body.style.backgroundImage = 'url(public/saunarumu.png)';
                }
            }
        }

        renderer.render(scene, camera);
        last = performance.now(); // Update last for next frame
    }

    async function initReels() {
        const orders = [
            [...SYMBOL_FILES],
            shuffle([...SYMBOL_FILES]),
            shuffle([...SYMBOL_FILES])
        ];

        const geo = new THREE.BoxGeometry(1.2,1.2,1.2); // Use BoxGeometry for cubes
        const xs = [-2.3, 0, 2.3];
        for(let i=0;i<3;i++){
            const symbolTextures = await loadSymbolTextures(orders[i], renderer); // Get textures for this reel

            const materials = [];
            // Order of faces for BoxGeometry: +X, -X, +Y, -Y, +Z, -Z
            // We have 3 symbols. Let's assign them to:
            // +Z (front) -> symbolTextures[0] (saunahat)
            // +Y (top)   -> symbolTextures[1] (bihita)
            // -Y (bottom) -> symbolTextures[2] (rouryusetto)
            // Other faces get a default blank material.

            // Load textures directly here for clarity and to ensure correct mapping
            const textureLoader = new THREE.TextureLoader();
            const saunahatTexture = await textureLoader.loadAsync(SYMBOL_FILES[0]);
            const bihitaTexture = await textureLoader.loadAsync(SYMBOL_FILES[1]);
            const rouryusettoTexture = await textureLoader.loadAsync(SYMBOL_FILES[2]);

            materials.push(new THREE.MeshStandardMaterial({ color: 0x555555 })); // +X (right)
            materials.push(new THREE.MeshStandardMaterial({ color: 0x555555 })); // -X (left)
            materials.push(new THREE.MeshStandardMaterial({ map: bihitaTexture, roughness:.5, metalness:0 })); // +Y (top)
            materials.push(new THREE.MeshStandardMaterial({ map: rouryusettoTexture, roughness:.5, metalness:0 })); // -Y (bottom)
            materials.push(new THREE.MeshStandardMaterial({ map: saunahatTexture, roughness:.5, metalness:0 })); // +Z (front)
            materials.push(new THREE.MeshStandardMaterial({ color: 0x555555 })); // -Z (back)

            // Store the mapping of rotation to symbol index for this reel
            // This will be used by landedSymbols
            const rotationToSymbolMap = {
                0: SYMBOL_FILES[0],         // Front face (+Z)
                [Math.PI / 2]: SYMBOL_FILES[1], // Top face (+Y)
                [3 * Math.PI / 2]: SYMBOL_FILES[2] // Bottom face (-Y)
            };

            const mat = materials; // Assign array of materials
            const m = new THREE.Mesh(geo, mat);
            m.position.set(xs[i], 0.5, 0);
            // m.rotation.y = Math.PI * 0.12 * (i-1); // Removed
            scene.add(m);
            reels.push({ mesh:m, originalMaterials: materials, files:orders[i], rotationToSymbolMap: rotationToSymbolMap }); // Store original materials and map
        }

        // Add lights and background after reels are initialized
        const ambient = new THREE.AmbientLight(0xffffff, 1.0);
        scene.add(ambient);
        warm.position.set(0,2.6,0);
        scene.add(warm);

        spinBtn.addEventListener('click', startSpin);
    }

    await initReels(); // Call initReels to set up the scene

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    animate();
})();