"use client";

import { useEffect, useRef } from "react";

/**
 * The 404 scene: a real WebGL (Three.js) kulhad tipped over a pool of
 * chai, beside a tree shedding its leaves. Three is imported lazily so
 * it only ever loads on this page.
 *
 * The chai is a particle simulation, not a canned animation: every
 * droplet carries velocity, falls under gravity, loses energy to drag
 * (the viscosity feel), collides with the pool surface and either
 * splashes back up or joins the pool, and the pointer stirs it. It is
 * not a full SPH fluid solver — that would cost far more than a 404
 * page should — but the motion you see is integrated physics.
 */
export default function ChaiScene() {
  const mount = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = mount.current;
    if (!el) return;
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      const THREE = await import("three");
      if (disposed || !mount.current) return;

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      el.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";

      const scene = new THREE.Scene();
      scene.fog = new THREE.Fog(0x10241b, 14, 26);
      const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);
      camera.position.set(0, 0.4, 12.5);

      scene.add(new THREE.HemisphereLight(0xd8e8d2, 0x1a2b20, 0.85));
      const sun = new THREE.DirectionalLight(0xffe3b3, 2.4);
      sun.position.set(-5, 8, 6);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -8; sun.shadow.camera.right = 8;
      sun.shadow.camera.top = 8; sun.shadow.camera.bottom = -6;
      scene.add(sun);
      const rim = new THREE.DirectionalLight(0x9fd4b8, 0.9);
      rim.position.set(7, 3, -4);
      scene.add(rim);

      // Deterministic random so the tree is the same tree every visit.
      let seed = 404;
      const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      const between = (a: number, b: number) => a + rand() * (b - a);

      const POOL_Y = -3.05;

      /* ---------------- leaf geometry, shared everywhere ---------------- */
      const leafShape = new THREE.Shape();
      leafShape.moveTo(0, -0.16);
      leafShape.bezierCurveTo(0.13, -0.08, 0.15, 0.08, 0, 0.2);
      leafShape.bezierCurveTo(-0.15, 0.08, -0.13, -0.08, 0, -0.16);
      const leafGeo = new THREE.ShapeGeometry(leafShape, 8);
      { // gentle centre fold so leaves catch the light like real ones
        const p = leafGeo.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, -Math.abs(p.getX(i)) * 0.55);
        leafGeo.computeVertexNormals();
      }
      const LEAF_COLOURS = [0x2e6b47, 0x3d7d50, 0x5c8a45, 0x8a9a3f, 0xc99730, 0xb47a2e];

      /* ------------------------------- tree ------------------------------ */
      const tree = new THREE.Group();
      const bark = new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.95 });
      const tips: InstanceType<typeof THREE.Vector3>[] = [];
      const branch = (
        from: InstanceType<typeof THREE.Vector3>, dir: InstanceType<typeof THREE.Vector3>,
        len: number, radius: number, depth: number,
      ) => {
        const end = from.clone().addScaledVector(dir, len);
        end.x += between(-0.12, 0.12);
        const mid = from.clone().add(end).multiplyScalar(0.5);
        const geo = new THREE.CylinderGeometry(radius * 0.62, radius, len, 7);
        const mesh = new THREE.Mesh(geo, bark);
        mesh.position.copy(mid);
        mesh.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0), end.clone().sub(from).normalize());
        mesh.castShadow = true;
        tree.add(mesh);
        if (depth === 0) { tips.push(end); return; }
        const n = depth > 2 ? 2 : 3;
        for (let i = 0; i < n; i++) {
          const d = dir.clone();
          d.x += between(-0.75, 0.75); d.z += between(-0.5, 0.5); d.y += between(-0.05, 0.35);
          branch(end, d.normalize(), len * between(0.68, 0.82), radius * 0.62, depth - 1);
        }
      };
      branch(new THREE.Vector3(0, POOL_Y, 0), new THREE.Vector3(-0.08, 1, 0).normalize(), 2.1, 0.17, 4);

      const canopyCount = 900;
      const canopy = new THREE.InstancedMesh(
        leafGeo, new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), canopyCount);
      const canopyBase: { p: InstanceType<typeof THREE.Vector3>; e: [number, number, number]; s: number; phase: number }[] = [];
      canopy.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      {
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
        const c = new THREE.Color();
        for (let i = 0; i < canopyCount; i++) {
          const tip = tips[Math.floor(rand() * tips.length)];
          const p = tip.clone().add(new THREE.Vector3(
            between(-0.85, 0.85), between(-0.55, 0.75), between(-0.7, 0.7)));
          const rot: [number, number, number] = [rand() * 6.28, rand() * 6.28, rand() * 6.28];
          q.setFromEuler(e.set(...rot));
          const s = between(0.5, 1.05);
          canopyBase.push({ p: p.clone(), e: rot, s, phase: rand() * 6.28 });
          m.compose(p, q, new THREE.Vector3(s, s, s));
          canopy.setMatrixAt(i, m);
          canopy.setColorAt(i, c.setHex(LEAF_COLOURS[Math.floor(rand() * LEAF_COLOURS.length)]));
        }
        canopy.castShadow = true;
      }
      tree.add(canopy);
      scene.add(tree);

      /* ------------------------------ kulhad ----------------------------- */
      const cup = new THREE.Group();
      const clay = new THREE.MeshStandardMaterial({ color: 0xb06a3b, roughness: 0.62 });
      const profile: InstanceType<typeof THREE.Vector2>[] = [];
      // Rim at the origin, body below it — so the group pivots on the lip.
      const pts: [number, number][] = [
        [0.02, -1.42], [0.42, -1.42], [0.5, -1.34], [0.47, -1.18], [0.56, -0.9],
        [0.68, -0.55], [0.78, -0.28], [0.84, -0.12], [0.88, -0.04], [0.86, 0],
      ];
      pts.forEach(([x, y]) => profile.push(new THREE.Vector2(x, y)));
      const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 56), clay);
      body.castShadow = true;
      cup.add(body);
      const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.055, 14, 56),
        new THREE.MeshStandardMaterial({ color: 0xc47c46, roughness: 0.5 }));
      rimRing.rotation.x = Math.PI / 2;
      rimRing.castShadow = true;
      cup.add(rimRing);
      // Incised bands, the way a thrown kulhad carries them.
      [-0.34, -0.46].forEach((y, i) => {
        const band = new THREE.Mesh(new THREE.TorusGeometry(i ? 0.72 : 0.76, 0.016, 8, 56),
          new THREE.MeshStandardMaterial({ color: 0x8a4f27, roughness: 0.7 }));
        band.rotation.x = Math.PI / 2; band.position.y = y;
        cup.add(band);
      });
      const chaiSurface = new THREE.Mesh(new THREE.CircleGeometry(0.8, 48),
        new THREE.MeshPhysicalMaterial({ color: 0x9a5a1e, roughness: 0.12, clearcoat: 1 }));
      chaiSurface.rotation.x = -Math.PI / 2;
      chaiSurface.position.y = -0.07;
      cup.add(chaiSurface);
      cup.rotation.set(0.12, 0.62, 1.92);
      scene.add(cup);

      /* ------------------------------- pool ------------------------------ */
      /* ------- chai surface: real heightfield wave equation -------
         Not shader rings. A 160x36 grid integrates the 2D wave equation
         (each cell pulled by its four neighbours, minus its previous
         height, damped): disturbances propagate at a finite speed,
         reflect off the edges, interfere and die down — the way water
         actually behaves. The cursor injects energy where it moves,
         and every landing droplet injects its own small impulse. */
      const GX = 160, GY = 44, POOL_W = 17, POOL_D = 3.6;
      let hCur = new Float32Array(GX * GY), hPrev = new Float32Array(GX * GY);
      const inject = (worldX: number, localY: number, amp: number, radius = 3) => {
        const cx = Math.round(((worldX + POOL_W / 2) / POOL_W) * (GX - 1));
        const cy = Math.round(((localY + POOL_D / 2) / POOL_D) * (GY - 1));
        for (let j = -radius; j <= radius; j++) for (let i = -radius; i <= radius; i++) {
          const x = cx + i, y = cy + j;
          if (x < 1 || y < 1 || x >= GX - 1 || y >= GY - 1) continue;
          const d2 = (i * i + j * j) / (radius * radius);
          if (d2 < 1) hCur[y * GX + x] += amp * Math.cos(d2 * Math.PI * 0.5) ** 2;
        }
      };
      const stepWaves = () => {
        for (let y = 1; y < GY - 1; y++) for (let x = 1; x < GX - 1; x++) {
          const i = y * GX + x;
          hPrev[i] = Math.max(-0.16, Math.min(0.16, ((hCur[i - 1] + hCur[i + 1] + hCur[i - GX] + hCur[i + GX]) / 2 - hPrev[i]) * 0.985));
        }
        // Reflecting edges (Neumann): waves bounce back into the pool.
        for (let x = 0; x < GX; x++) { hPrev[x] = hPrev[GX + x]; hPrev[(GY - 1) * GX + x] = hPrev[(GY - 2) * GX + x]; }
        for (let y = 0; y < GY; y++) { hPrev[y * GX] = hPrev[y * GX + 1]; hPrev[y * GX + GX - 1] = hPrev[y * GX + GX - 2]; }
        [hCur, hPrev] = [hPrev, hCur];
      };
      const poolGeo = new THREE.BufferGeometry();
      {
        const verts = new Float32Array(GX * GY * 3), uvs = new Float32Array(GX * GY * 2), idx: number[] = [];
        for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) {
          const i = y * GX + x;
          verts.set([(x / (GX - 1) - 0.5) * POOL_W, (y / (GY - 1) - 0.5) * POOL_D, 0], i * 3);
          uvs.set([x / (GX - 1), y / (GY - 1)], i * 2);
          if (x < GX - 1 && y < GY - 1) idx.push(i, i + 1, i + GX, i + 1, i + GX + 1, i + GX);
        }
        poolGeo.setIndex(idx);
        poolGeo.setAttribute("position", new THREE.BufferAttribute(verts, 3).setUsage(THREE.DynamicDrawUsage));
        poolGeo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      }
      const poolUniforms = { uTime: { value: 0 } };
      const pool = new THREE.Mesh(poolGeo, new THREE.ShaderMaterial({
        transparent: true, uniforms: poolUniforms, side: THREE.DoubleSide,
        vertexShader: `
          varying vec2 vUv; varying float vH;
          void main(){ vUv = uv; vH = position.z;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          varying vec2 vUv; varying float vH; uniform float uTime;
          void main(){
            vec3 deep = vec3(0.08,0.04,0.015), chai = vec3(0.42,0.22,0.07), cream = vec3(1.0,0.78,0.45);
            vec3 col = mix(deep, chai, smoothstep(0.0,0.8,vUv.y));
            // Crests flare cream, troughs go dark — a ripple must read at a glance.
            col += cream * clamp(vH*4.5, 0.0, 0.85);
            col = mix(col, deep*0.55, clamp(-vH*2.6, 0.0, 0.75));
            col += cream * pow(0.5 + 0.5*sin(vUv.x*40.0 - uTime*0.7), 8.0) * 0.05;
            float edge = smoothstep(0.0,0.14,vUv.y) * smoothstep(1.0,0.84,vUv.y)
                       * smoothstep(0.0,0.04,vUv.x) * smoothstep(1.0,0.96,vUv.x);
            gl_FragColor = vec4(col, edge*0.97);
          }`,
      }));
      pool.rotation.x = -1.04;
      pool.position.set(0, POOL_Y, 0.4);
      scene.add(pool);
      const drawWaves = () => {
        const pos = poolGeo.attributes.position;
        for (let i = 0; i < GX * GY; i++) pos.setZ(i, hCur[i] * 0.75);
        pos.needsUpdate = true;
      };

      // Soft ground shadow catcher under everything.
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(24, 8),
        new THREE.ShadowMaterial({ opacity: 0.28 }));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = POOL_Y - 0.55;
      ground.receiveShadow = true;
      scene.add(ground);

      /* --------------------------- chai droplets ------------------------- */
      const DROPS = 950;
      const drops = new THREE.InstancedMesh(
        new THREE.SphereGeometry(1, 10, 8),
        new THREE.MeshPhysicalMaterial({ roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.96, emissive: 0x4a2604 }),
        DROPS);
      drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(drops);
      type Drop = { p: InstanceType<typeof THREE.Vector3>; v: InstanceType<typeof THREE.Vector3>; r: number; live: boolean };
      const particles: Drop[] = Array.from({ length: DROPS }, () => ({
        p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0.03, live: false,
      }));
      {
        const c = new THREE.Color();
        particles.forEach((_, i) => drops.setColorAt(i,
          c.setHex([0xd98a2e, 0xeaa544, 0xc4761f, 0xf2bc66][i % 4])));
      }


      /* --------- crown splash + sweeping arcs (Nikunj's sample, in chai) ---------
         Recreated from the motion in his reference — crown where the stream
         lands, liquid crescents sweeping the window, airborne droplets —
         not the stock artwork, and amber, never blue. */
      const chaiGlass = new THREE.MeshPhysicalMaterial({
        color: 0xe2a64e, emissive: 0x6b3d0a, roughness: 0.05, clearcoat: 1, transparent: true,
        opacity: 0.55, side: THREE.DoubleSide, depthWrite: false,
      });
      const CROWN_SEG = 110, CROWN_ROWS = 12;
      const crownGeo = new THREE.BufferGeometry();
      {
        const idx: number[] = [];
        for (let i = 0; i < CROWN_SEG; i++) for (let j = 0; j < CROWN_ROWS; j++) {
          const a = i * (CROWN_ROWS + 1) + j, b = ((i + 1) % CROWN_SEG) * (CROWN_ROWS + 1) + j;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
        crownGeo.setIndex(idx);
        crownGeo.setAttribute("position",
          new THREE.BufferAttribute(new Float32Array(CROWN_SEG * (CROWN_ROWS + 1) * 3), 3));
      }
      const crown = new THREE.Mesh(crownGeo, chaiGlass.clone());
      scene.add(crown);
      const updateCrown = (t: number) => {
        // One splash every ~1.7s: sheet thrown up, peaks, falls back.
        const phase = (t % 1.7) / 1.7;
        const env = Math.sin(Math.min(phase * 1.25, 1) * Math.PI);
        const pos = crownGeo.attributes.position;
        for (let i = 0; i < CROWN_SEG; i++) {
          const a = (i / CROWN_SEG) * Math.PI * 2;
          // Jagged rim: tall spikes where the sheet tears, like the sample.
          const spike = Math.pow(0.5 + 0.5 * Math.sin(a * 9 + 1.7), 3) * 0.75
            + Math.pow(0.5 + 0.5 * Math.sin(a * 23), 5) * 0.4;
          for (let j = 0; j <= CROWN_ROWS; j++) {
            const v = j / CROWN_ROWS;
            const r = 0.14 + v * (0.62 + phase * 0.35) + Math.sin(v * 3.1) * 0.05;
            const y = v * (0.34 + spike * 0.8) * env - v * v * phase * 0.22;
            pos.setXYZ(i * (CROWN_ROWS + 1) + j,
              impact.x + Math.cos(a) * r, POOL_Y + 0.05 + Math.max(y, 0), impact.z + Math.sin(a) * r * 0.62);
          }
        }
        pos.needsUpdate = true;
        crownGeo.computeVertexNormals();
        (crown.material as InstanceType<typeof THREE.MeshPhysicalMaterial>).opacity = 0.2 + env * 0.38;
      };

      const makeArc = (radius: number, width: number, sweep: number, wobble: number) => {
        const seg = 72, verts: number[] = [], idx: number[] = [];
        for (let i = 0; i <= seg; i++) {
          const u = i / seg, a = (u - 0.5) * sweep;
          const taper = Math.pow(Math.sin(u * Math.PI), 0.65);      // crescent tips
          const w = width * taper;
          const tear = Math.sin(u * 46 + wobble) * 0.05 * taper;    // torn liquid edge
          for (const off of [-w / 2, w / 2 + tear])
            verts.push(Math.sin(a) * (radius + off), Math.cos(a) * (radius + off) - radius, Math.sin(u * 5 + wobble) * 0.12);
          if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        }
        const g = new THREE.BufferGeometry();
        g.setIndex(idx);
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts), 3));
        g.computeVertexNormals();
        return new THREE.Mesh(g, chaiGlass.clone());
      };
      const arcs = [
        { mesh: makeArc(2.6, 0.5, 2.2, 1), x: -3.4, y: -1.2, z: -1.6, rz: 0.7, speed: 0.35 },
        { mesh: makeArc(1.9, 0.38, 2.6, 4), x: 3.1, y: 2.9, z: -2.0, rz: -2.2, speed: -0.28 },
        { mesh: makeArc(3.4, 0.34, 1.7, 8), x: 0.4, y: -3.4, z: -1.2, rz: 3.0, speed: 0.22 },
      ];
      arcs.forEach((a) => { a.mesh.position.set(a.x, a.y, a.z); scene.add(a.mesh); });

      /* --------------------------- falling leaves ------------------------ */
      const FALLING = 64;
      const falling = new THREE.InstancedMesh(
        leafGeo, new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), FALLING);
      falling.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(falling);
      type Leaf = { p: InstanceType<typeof THREE.Vector3>; phase: number; spin: number; s: number; rest: number };
      const leaves: Leaf[] = [];
      {
        const c = new THREE.Color();
        for (let i = 0; i < FALLING; i++) {
          leaves.push({ p: new THREE.Vector3(), phase: rand() * 6.28, spin: between(0.6, 2.2), s: between(0.55, 0.95), rest: 0 });
          falling.setColorAt(i, c.setHex(LEAF_COLOURS[2 + Math.floor(rand() * 4)]));
        }
      }

      // One wind for everything: slow gusts with a faster flutter on top,
      // so canopy, falling leaves and drift all agree with each other.
      const windAt = (t: number) =>
        Math.sin(t * 0.45) * 0.55 + Math.sin(t * 1.13 + 2) * 0.3 + Math.sin(t * 3.7) * 0.15;

      /* ------------------------------ layout ----------------------------- */
      const lip = new THREE.Vector3(1.55, 1.5, 0.3);
      const impact = new THREE.Vector3(0.7, POOL_Y + 0.05, 0.3);
      const streamUniforms = { uTime: { value: 0 } };
      const stream = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
        transparent: true, uniforms: streamUniforms, depthWrite: false,
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main(){ vUv = uv; vN = normalMatrix * normal;
            vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz;
            gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uTime;
          void main(){
            float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
            // Bright bands racing down the stream: the eye reads flow, not a rod.
            float flow = pow(0.5 + 0.5 * sin((vUv.x * 14.0 - uTime * 7.0) * 6.2831), 3.0);
            vec3 col = mix(vec3(0.55,0.30,0.08), vec3(0.98,0.66,0.26), 0.35 + 0.45*flow);
            col += vec3(1.0,0.85,0.55) * fres * 0.85;
            gl_FragColor = vec4(col, 0.94);
          }`,
      }));
      scene.add(stream);
      // Foam ring where the stream lands, pulsing with the crown.
      const foam = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.52, 48),
        new THREE.MeshBasicMaterial({ color: 0xd99a44, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
      foam.rotation.x = -Math.PI / 2 + 0.5;
      scene.add(foam);
      const buildStream = () => {
        // The glossy core follows the same integration as the droplets.
        const pts = []; const pos = lip.clone(); const vel = new THREE.Vector3(-0.75, -0.2, 0);
        for (let i = 0; i < 42 && pos.y > POOL_Y + 0.05; i++) {
          pts.push(pos.clone());
          vel.y -= 6.2 / 30; vel.multiplyScalar(Math.exp(-0.55 / 30)); pos.addScaledVector(vel, 1 / 30);
        }
        impact.set(pos.x, POOL_Y + 0.05, pos.z);
        pts.push(impact.clone());
        stream.geometry.dispose();
        const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 1, 12, false);
        { // taper: fat at the lip, necking as it accelerates, like real pouring
          const pos = tube.attributes.position, uv = tube.attributes.uv;
          const curve = new THREE.CatmullRomCurve3(pts);
          const c = new THREE.Vector3();
          for (let i = 0; i < pos.count; i++) {
            const u = uv.getX(i);
            curve.getPointAt(Math.min(u, 1), c);
            const r = 0.105 * (1 - u * 0.45) + Math.sin(u * 22) * 0.006;
            pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * r, c.y + (pos.getY(i) - c.y) * r, c.z + (pos.getZ(i) - c.z) * r);
          }
          tube.computeVertexNormals();
        }
        stream.geometry = tube;
        foam.position.set(impact.x, POOL_Y + 0.09, impact.z);
      };
      let treeX = 5.2;
      const respawnLeaf = (l: Leaf, anywhere = false) => {
        l.p.set(treeX + between(-1.7, 1.2), anywhere ? between(POOL_Y + 0.4, 3.6) : between(1.6, 3.8), between(-0.8, 1.2));
        l.rest = 0;
      };
      const layout = () => {
        const w = el.clientWidth, h = el.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        const halfW = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z * camera.aspect;
        if (camera.aspect < 0.85) {          // phone: cup high, tree behind the words
          cup.position.set(1.05, -1.45, 0); cup.scale.setScalar(0.66);
          lip.set(0.84, -1.62, 0.3); treeX = halfW - 0.2; tree.scale.setScalar(0.86);
        } else if (camera.aspect < 1.3) {
          cup.position.set(1.5, 1.85, 0); cup.scale.setScalar(0.95);
          lip.set(1.22, 1.62, 0.3); treeX = halfW - 0.4; tree.scale.setScalar(1);
        } else {
          cup.position.set(1.95, 1.78, 0); cup.scale.setScalar(1.08);
          lip.set(1.62, 1.52, 0.3); treeX = Math.min(halfW - 0.6, 5.6); tree.scale.setScalar(1.08);
        }
        tree.position.set(treeX, 0, -1.1);
        buildStream();
      };
      layout();
      leaves.forEach((l) => respawnLeaf(l, true));

      const spawn = (d: Drop) => {
        d.live = true;
        d.r = between(0.016, 0.034);
        d.p.set(lip.x + between(-0.028, 0.028), lip.y + between(-0.03, 0.03), lip.z + between(-0.04, 0.04));
        // Leaves the lip sideways and slightly down, then gravity owns it.
        d.v.set(between(-0.85, -0.65), between(-0.3, -0.1), between(-0.035, 0.035));
      };
      // Pre-fill the stream so the first frame is already pouring.
      let waveAcc = 0, pourAcc = 0;
      const step = (dt: number, t: number) => {
        waveAcc += dt; pourAcc += dt;
        if (pourAcc > 0.18) { pourAcc = 0; inject(impact.x, (impact.z - 0.4) * 1.4, -0.02, 5); }
        while (waveAcc >= 1 / 60) { stepWaves(); stepWaves(); waveAcc -= 1 / 60; }
        let budget = Math.round(dt * 900);
        for (const d of particles) {
          if (!d.live) { if (budget-- > 0) spawn(d); else continue; }
          d.v.y -= 6.2 * dt;                                   // gravity
          d.v.multiplyScalar(Math.exp(-0.55 * dt));            // drag / viscosity
          if (pointer.active) {                                // the pointer stirs
            const away = d.p.clone().sub(pointer.pos);
            const dist = away.length();
            if (dist < 1.1 && dist > 0.001) d.v.addScaledVector(away.normalize(), (1.1 - dist) * 7 * dt);
          }
          d.p.addScaledVector(d.v, dt);
          if (d.p.y <= POOL_Y + 0.06) {
            inject(d.p.x, (d.p.z - 0.4) * 1.4, Math.max(-0.007, d.v.y * 0.0016), 3); // drop hits chai
            if (d.v.y < -1.6 && rand() < 0.55) {                // splash crown
              d.p.y = POOL_Y + 0.07;
              d.v.set(between(-1.5, 1.5), between(1.0, 2.6), between(-0.6, 0.6));
              d.r *= 0.72;
            } else d.live = false;
          }
        }
        for (const l of leaves) {
          if (l.rest > 0) { l.rest -= dt; if (l.rest <= 0) respawnLeaf(l); continue; }
          const gust = windAt(t);
          l.p.y -= dt * (0.42 - Math.max(gust, 0) * 0.12);     // gusts hold leaves up
          l.p.x += (Math.sin(t * 1.3 + l.phase) * 0.55 - 0.25 - gust * 0.85) * dt;
          l.p.z += Math.cos(t * 0.9 + l.phase) * dt * 0.22;
          if (l.p.y <= POOL_Y + 0.1) {
            l.p.y = POOL_Y + 0.1; l.rest = between(2, 6);
            inject(l.p.x, (l.p.z - 0.4) * 1.4, -0.016, 3);    // leaf lands, chai ripples
          }
        }
      };

      const pointer = { pos: new THREE.Vector3(0, 0, 0.3), last: new THREE.Vector3(0, 0, 0.3), active: false, strength: 0, seen: false };
      const toWorld = (ev: PointerEvent) => {
        const r = el.getBoundingClientRect();
        const ndc = new THREE.Vector3(((ev.clientX - r.left) / r.width) * 2 - 1,
          -((ev.clientY - r.top) / r.height) * 2 + 1, 0.5).unproject(camera);
        const dir = ndc.sub(camera.position).normalize();
        return camera.position.clone().addScaledVector(dir, (0.3 - camera.position.z) / dir.z);
      };
      const stir = (from: InstanceType<typeof THREE.Vector3>, to: InstanceType<typeof THREE.Vector3>, power: number) => {
        // Inject along the whole travelled segment, not just the endpoint,
        // so even a slow drag carves a visible wake across the pool.
        const dist = from.distanceTo(to);
        const steps = Math.max(1, Math.min(24, Math.ceil(dist / 0.09)));
        for (let i = 0; i <= steps; i++) {
          const x = from.x + (to.x - from.x) * (i / steps);
          const y = from.y + (to.y - from.y) * (i / steps);
          const onPool = y < POOL_Y + 1.6;
          inject(x, Math.max(-1.5, Math.min(1.5, (y - POOL_Y) * 0.75)),
            -power * (onPool ? 1 : 0.35), 6);
        }
      };
      const onPointer = (ev: PointerEvent) => {
        const r = el.getBoundingClientRect();
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) {
          pointer.active = false; pointer.seen = false; return;
        }
        pointer.pos.copy(toWorld(ev));
        if (!pointer.seen) { pointer.last.copy(pointer.pos); pointer.seen = true; }
        pointer.active = true; pointer.strength = 1;
        const speed = pointer.pos.distanceTo(pointer.last);
        if (speed > 0.002) stir(pointer.last, pointer.pos, Math.min(0.095, 0.032 + speed * 0.28));
        pointer.last.copy(pointer.pos);
      };
      const onDown = (ev: PointerEvent) => {
        const r = el.getBoundingClientRect();
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
        const w = toWorld(ev);
        stir(w, w, 0.17); // tap/click = a proper splash
      };
      const onLeave = () => { pointer.active = false; pointer.seen = false; };
      window.addEventListener("pointermove", onPointer, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);

      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
      const draw = (t: number) => {
        particles.forEach((d, i) => {
          // Droplets stretch along their fall, the way a real stream necks.
          const stretch = d.live ? 2.2 + Math.min(Math.abs(d.v.y) * 1.5, 4.2) : 0;
          q.setFromEuler(e.set(0, 0, d.live ? Math.atan2(d.v.x, -d.v.y) * 0.6 : 0));
          m.compose(d.p, q, s.set(d.r, d.r * stretch, d.r));
          drops.setMatrixAt(i, m);
        });
        drops.instanceMatrix.needsUpdate = true;
        leaves.forEach((l, i) => {
          const flat = l.rest > 0;
          q.setFromEuler(e.set(
            flat ? -Math.PI / 2 + 0.25 : t * l.spin + l.phase,
            l.phase + (flat ? 0 : t * 0.4),
            Math.sin(t * 1.3 + l.phase) * 0.7));
          m.compose(l.p, q, s.set(l.s, l.s, l.s));
          falling.setMatrixAt(i, m);
        });
        falling.instanceMatrix.needsUpdate = true;
        poolUniforms.uTime.value = t; streamUniforms.uTime.value = t;
        { const fp = 1 + Math.sin(t * 9) * 0.14; foam.scale.set(fp, fp, 1); (foam.material as InstanceType<typeof THREE.MeshBasicMaterial>).opacity = 0.24 + Math.sin(t * 9 + 1) * 0.09; }
        updateCrown(t);
        arcs.forEach((a, i) => {
          a.mesh.rotation.z = a.rz + Math.sin(t * a.speed + i * 2.1) * 0.22;
          a.mesh.rotation.y = Math.sin(t * 0.4 + i) * 0.35;
          a.mesh.position.y = a.y + Math.sin(t * 0.6 + i * 1.7) * 0.16;
          (a.mesh.material as InstanceType<typeof THREE.MeshPhysicalMaterial>).opacity =
            0.42 + 0.24 * (0.5 + 0.5 * Math.sin(t * 0.8 + i * 2.4));
        });
        drawWaves();
        { // canopy in the same wind: whole crown leans, each leaf flutters
          const gust = windAt(t);
          tree.rotation.z = gust * 0.018;
          canopyBase.forEach((b, i) => {
            const flutter = Math.sin(t * 5.2 + b.phase * 3) * (0.14 + Math.abs(gust) * 0.3);
            q.setFromEuler(e.set(b.e[0] + flutter, b.e[1] + Math.sin(t * 3.1 + b.phase) * 0.2, b.e[2] + gust * 0.25));
            m.compose(
              new THREE.Vector3(b.p.x - gust * 0.1 * (b.p.y - POOL_Y) * 0.22, b.p.y + Math.sin(t * 2.2 + b.phase) * 0.025, b.p.z),
              q, s.set(b.s, b.s, b.s));
            canopy.setMatrixAt(i, m);
          });
          canopy.instanceMatrix.needsUpdate = true;
        }
        renderer.render(scene, camera);
      };

      for (let i = 0; i < 150; i++) step(1 / 60, i / 60);
      draw(2.5);

      let raf = 0, last = performance.now(), running = !reduced;
      const loop = (now: number) => {
        if (!running) return;
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        step(dt, now / 1000);
        cup.position.y += Math.sin(now / 1400) * 0.0006;
        draw(now / 1000);
        raf = requestAnimationFrame(loop);
      };
      if (running) raf = requestAnimationFrame(loop);
      const onVis = () => {
        if (document.hidden) { running = false; cancelAnimationFrame(raf); }
        else if (!reduced && !running) { running = true; last = performance.now(); raf = requestAnimationFrame(loop); }
      };
      document.addEventListener("visibilitychange", onVis);
      const ro = new ResizeObserver(() => { layout(); if (!running) draw(2.5); });
      ro.observe(el);

      cleanup = () => {
        running = false; cancelAnimationFrame(raf); ro.disconnect();
        document.removeEventListener("visibilitychange", onVis);
        window.removeEventListener("pointermove", onPointer);
        window.removeEventListener("pointerdown", onDown);
        document.documentElement.removeEventListener("pointerleave", onLeave);
        scene.traverse((o) => {
          const mesh = o as InstanceType<typeof THREE.Mesh>;
          mesh.geometry?.dispose?.();
          const mat = mesh.material as { dispose?: () => void } | undefined;
          mat?.dispose?.();
        });
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => { disposed = true; cleanup(); };
  }, []);

  return <div ref={mount} aria-hidden="true" className="absolute inset-0" />;
}
