// Driftwood Cove — Chapter 1: "The Shiny Thief"
export function createWorld(api) {
  const { THREE, scene, R, clamp, lerp, smooth, M, sph, part, decor, emit, MAGIC, sparkTex } = api;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const gears = [];

  /* ---------------- terrain ---------------- */
  const MESA = { x: -11.5, z: 43, r: 4.2, top: 6 };
  const GATE = { x: 0, z: 41, half: 1.75 };
  function preH(x, z) {
    const a = Math.atan2(z, x);
    const d = Math.hypot(x, z * 0.92) + Math.sin(a * 3 + 0.5) * 2.5 + Math.sin(a * 5) * 1.2;
    const m = 1 - smooth(22, 46, d);
    let h = -9 + m * 11;
    h += m * m * (Math.sin(x * 0.12) * Math.cos(z * 0.1) * 0.8 + Math.sin(x * 0.05 - z * 0.06) * 0.6);
    h += (1 - m) * Math.sin(x * 0.21) * Math.cos(z * 0.17) * 0.6;
    for (const sx of [-1, 1]) {                 // headlands either side of the cove
      const ridge = (1 - smooth(2.2, 5, Math.abs(x - sx * 11.5))) * smooth(14, 20, z) * (1 - smooth(41, 45, z));
      h = Math.max(h, lerp(h, 1.4 + Math.sin(z * 0.4) * 0.3, ridge));
    }
    const cm = 1 - smooth(0.75, 1.05, Math.hypot(x / 8.3, (z - 30) / 12));   // the cove
    h = lerp(h, -2.7 + Math.sin(x * 0.5) * 0.2, cm);
    const sb = (1 - smooth(0.8, 2.2, Math.abs(z - GATE.z))) * (1 - smooth(9, 11, Math.abs(x)));   // sandbar under the wall
    h = lerp(h, Math.max(h, -2.3), sb);
    return h;
  }
  // tide pools sit on the east beach
  const POOLS = [6, 11, 15.5].map(z => { let x = 15; while (x < 40 && preH(x, z) > 0.35) x += 0.25; return { x: x - 0.6, z }; });
  const H = (x, z) => {
    let h = preH(x, z);
    for (const p of POOLS) h -= 0.95 * (1 - smooth(1.2, 2.5, Math.hypot(x - p.x, z - p.z)));
    const mm = 1 - smooth(MESA.r - 0.7, MESA.r, Math.hypot(x - MESA.x, z - MESA.z));
    return h + (MESA.top - h) * mm;
  };

  const sand = new THREE.Color(0xf6e6bb), deep = new THREE.Color(0xcbbf98), grass = new THREE.Color(0x9fdc8c), hill = new THREE.Color(0xbde59b),
    lav = new THREE.Color(0xd2bdf5), pool = new THREE.Color(0xe9d7b0), path = new THREE.Color(0xf3dfb8);
  function colorAt(x, z, h, c) {
    const md = Math.hypot(x - MESA.x, z - MESA.z);
    if (h > MESA.top - 0.15 && md < MESA.r) c.copy(lav);
    else if (md < MESA.r + 0.3 && h > 0.2) c.set(0xb9aecb);
    else if (h < -2.5) c.copy(deep).lerp(sand, clamp((h + 9) / 7, 0, 1) * 0.6);
    else if (h < 0.7) c.copy(POOLS.some(p => Math.hypot(x - p.x, z - p.z) < 2.6) ? pool : sand);
    else if (h < 0.95) c.copy(sand).lerp(grass, (h - 0.7) / 0.25);
    else c.copy(grass).lerp(hill, clamp((h - 1.5) / 2, 0, 1));
    // sandy path from the stable down to the cove beach
    if (h > 0.7 && Math.abs(x - (-3 + (z - 7) * 0.25)) < 1.1 && z > 6.5 && z < 19) c.lerp(path, 0.85);
  }

  const start = { x: -2.2, z: 11.5, facing: 0.15 };
  const near = (x, z, px, pz, r) => Math.hypot(x - px, z - pz) < r;
  const inCove = (x, z) => Math.hypot(x / 9.5, (z - 30) / 13.5) < 1.05;
  const reserved = (x, z) => near(x, z, -3, 5, 6.5) || near(x, z, -3, 10, 3) || inCove(x, z) || near(x, z, MESA.x, MESA.z, MESA.r + 2)
    || Math.abs(x - 11.5) < 3 && z > 15 || Math.abs(x + 11.5) < 3 && z > 15 || (Math.abs(x - (-3 + (z - 7) * 0.25)) < 2 && z > 6 && z < 20);
  function scatter(n, test, tries = 5000) {
    const out = [];
    for (let k = 0; k < tries && out.length < n; k++) {
      const x = (R() - 0.5) * 150, z = (R() - 0.5) * 150, h = H(x, z);
      if (test(x, z, h)) out.push({ x, z, h });
    }
    return out;
  }
  decor.trees(scatter(60, (x, z, h) => h > 1.0 && h < 3.6 && !reserved(x, z)));
  decor.flowers(scatter(260, (x, z, h) => h > 0.9 && h < 3.8 && !near(x, z, -3, 5, 3.2)));
  decor.rocks(scatter(36, (x, z, h) => h > -4 && h < 1.0 && !inCove(x, z) && !near(x, z, GATE.x, GATE.z, 4)));
  decor.coral(scatter(120, (x, z, h) => h > -8 && h < -1.8 && !near(x, z, GATE.x, GATE.z, 3.5)));
  decor.seaweed(scatter(70, (x, z, h) => h > -8 && h < -2.2 && !near(x, z, GATE.x, GATE.z, 3)));
  decor.clouds();

  /* ---------------- buildings & props ---------------- */
  const wood = M(0xc9a27c, { flatShading: true, roughness: 0.85 }), woodDark = M(0xa98463, { flatShading: true, roughness: 0.9 });
  const stone = M(0xc2b8d8, { flatShading: true, roughness: 0.9 }), moss = M(0x9fd49a, { flatShading: true });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, parent = scene) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };

  // home stable
  {
    const g = new THREE.Group(); const gy = H(-3, 4.5); g.position.set(-3, gy, 4.5); scene.add(g);
    const wall = M(0xfff1e4, { flatShading: true }), roof = M(0xff9fc8, { flatShading: true }), trim = M(0xc8b0ff, { flatShading: true });
    add(box, wall, 0, 1.5, 0, 5.2, 3, 4.2, 0, g);
    const prism = new THREE.CylinderGeometry(1, 1, 1, 3); prism.rotateZ(Math.PI / 2); prism.rotateX(Math.PI / 6);
    add(prism, roof, 0, 3.75, 0, 5.8, 2.1, 2.9, 0, g);
    add(box, trim, 0, 1.15, 2.12, 1.7, 2.3, 0.1, 0, g);                                  // door
    add(new THREE.CylinderGeometry(0.85, 0.85, 0.1, 16, 1, false, -Math.PI / 2, Math.PI), trim, 0, 2.3, 2.12, 1, 1, 1, 0, g).rotation.set(Math.PI / 2, 0, 0);
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 16), M(0xbfe6ff, { emissive: 0x335577, emissiveIntensity: 0.2 }), s * 1.7, 1.9, 2.12, 1, 1, 1, 0, g).rotation.x = Math.PI / 2;
      add(box, M(0xffd0e4, { flatShading: true }), s * 1.7, 1.38, 2.25, 1.0, 0.25, 0.3, 0, g);          // flower box
      for (let k = 0; k < 4; k++) add(sph, M([0xff8fc7, 0xfff07a, 0xb9a0ff, 0xffffff][k]), s * 1.7 - 0.36 + k * 0.24, 1.58, 2.25, 0.1, 0.1, 0.1, 0, g);
    }
    // star weather vane
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, rr = i % 2 ? 0.14 : 0.32; i ? star.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : star.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.9), trim, 0, 5.0, 0, 1, 1, 1, 0, g);
    add(new THREE.ExtrudeGeometry(star, { depth: 0.06, bevelEnabled: false }), M(0xffd36e, { emissive: 0xffb84d, emissiveIntensity: 0.4 }), 0, 5.55, 0, 1, 1, 1, 0, g);
    // hay bales
    const hay = M(0xf3d77a, { flatShading: true });
    add(new THREE.CylinderGeometry(0.55, 0.55, 0.9, 10), hay, 3.4, 0.55, 1.2, 1, 1, 1, 0, g).rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.55, 0.55, 0.9, 10), hay, 3.3, 1.55, 1.1, 1, 1, 1, 0, g).rotation.z = Math.PI / 2;
    for (const [cx, cz] of [[-1.6, -1.2], [0, -1.2], [1.6, -1.2], [-1.6, 1.0], [0, 0.8], [1.6, 1.0]]) api.addCollider(-3 + cx, 4.5 + cz, 1.25, gy + 3.5);
    api.addCollider(-3 + 3.4, 4.5 + 1.2, 0.7, gy + 2.2);
    api.addCameraBlocker([-3 - 2.9, gy - 1, 4.5 - 2.3], [-3 + 2.9, gy + 5.2, 4.5 + 2.3]);
  }

  // dock with Gus on the end
  const DOCK = { x0: 2.2, x1: 9.8, z0: 25.1, z1: 26.9, top: 0.8 };
  api.addPlatform(DOCK);
  {
    for (let x = DOCK.x0 + 0.3; x < DOCK.x1; x += 0.62) add(box, (Math.round(x * 2) % 2) ? wood : woodDark, x, DOCK.top - 0.08, 26, 0.56, 0.14, 1.8);
    for (let x = DOCK.x0 + 0.3; x < DOCK.x1; x += 2.2) for (const s of [-1, 1]) {
      const by = H(x, 26 + s * 0.85);
      add(new THREE.CylinderGeometry(0.11, 0.13, 1, 7), woodDark, x, (DOCK.top + 0.4 + by) / 2, 26 + s * 0.85, 1, DOCK.top + 0.4 - by, 1);
    }
    // a little rowboat
    const boat = new THREE.Group(); boat.position.set(4.5, -0.1, 23.2); boat.rotation.y = 0.3; scene.add(boat);
    const hull = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    add(hull, M(0x8fc9ff, { flatShading: true }), 0, 0.25, 0, 0.8, 0.45, 1.7, 0, boat);
    add(box, wood, 0, 0.18, 0, 1.2, 0.08, 0.3, 0, boat);
    api.addCollider(4.5, 23.2, 1.0, 0.6);
  }

  // lighthouse on the cliff (its lens is missing)
  {
    const g = new THREE.Group(); g.position.set(MESA.x - 0.6, MESA.top, MESA.z + 0.4); scene.add(g);
    for (let i = 0; i < 5; i++) add(new THREE.CylinderGeometry(0.9 - (i + 1) * 0.06, 0.9 - i * 0.06, 1, 14), M(i % 2 ? 0xff9fc8 : 0xfffaf5, { flatShading: true }), 0, 0.5 + i, 0, 1, 1, 1, 0, g);
    add(new THREE.CylinderGeometry(0.75, 0.75, 0.15, 14), stone, 0, 5.05, 0, 1, 1, 1, 0, g);
    add(new THREE.CylinderGeometry(0.55, 0.55, 1, 10, 1, true), M(0xcfefff, { transparent: true, opacity: 0.35, side: THREE.DoubleSide }), 0, 5.6, 0, 1, 1, 1, 0, g);
    add(new THREE.ConeGeometry(0.75, 0.9, 14), M(0xc8b0ff, { flatShading: true }), 0, 6.55, 0, 1, 1, 1, 0, g);
    api.addCollider(MESA.x - 0.6, MESA.z + 0.4, 0.95, MESA.top + 7);
    api.addCameraBlocker([MESA.x - 1.5, MESA.top, MESA.z - 0.5], [MESA.x + 0.3, MESA.top + 7, MESA.z + 1.3]);
  }

  // driftwood logs on the beaches
  scatter(14, (x, z, h) => h > 0.1 && h < 0.6 && !near(x, z, 6, 26, 5)).forEach(s => {
    const l = add(new THREE.CylinderGeometry(0.16, 0.2, 1.6 + R() * 1.4, 7), M(0xd8c3a5, { flatShading: true, roughness: 1 }), s.x, s.h + 0.12, s.z);
    l.rotation.set(0, R() * 6, Math.PI / 2);
  });
  // starfish & anemones in the tide pools
  {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, rr = i % 2 ? 0.08 : 0.2; i ? shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const sg = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false }); sg.rotateX(-Math.PI / 2);
    POOLS.forEach((p, i) => {
      for (let k = 0; k < 3; k++) {
        const a = R() * 6.28, d = 0.5 + R() * 1.2, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        add(sg, M([0xff9a7a, 0xffc35a, 0xc79bff][(i + k) % 3]), x, H(x, z) + 0.03, z, 1, 1, 1, R() * 6);
        add(sph, M(0xff8fc7, { emissive: 0x552233 }), x + 0.4, H(x + 0.4, z) + 0.08, z + 0.2, 0.14, 0.12, 0.14);
      }
    });
  }

  /* ---------------- the Tide Wall ---------------- */
  const gateMat = M(0xf2bd6b, { metalness: 0.3, roughness: 0.35, emissive: 0x6b4a1a, emissiveIntensity: 0.5 });
  {
    const segs = [];
    for (let x = MESA.x + MESA.r - 0.6; x < -GATE.half - 0.6; x += 1.0) segs.push(x);
    for (let x = GATE.half + 1.1; x < 9.6; x += 1.0) segs.push(x);
    segs.forEach(x => {
      const bot = H(x, GATE.z) - 0.3, top = 1.6 + (R() - 0.5) * 0.15, hgt = top - bot;
      add(box, stone, x, bot + hgt / 2, GATE.z + (R() - 0.5) * 0.12, 1.02, hgt, 1.4 + R() * 0.1);
      add(box, moss, x, top + 0.04, GATE.z, 1.0, 0.1, 1.2);
      api.addCollider(x, GATE.z, 0.75, top);
    });
    // gate posts with the Professor's cogs
    const gearGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.16, 12);
    for (const s of [-1, 1]) {
      const x = s * (GATE.half + 0.45), bot = H(x, GATE.z) - 0.3, top = 2.8;
      add(box, stone, x, (bot + top) / 2, GATE.z, 1.2, top - bot, 1.6);
      add(box, M(0xb3a6cf, { flatShading: true }), x, top + 0.08, GATE.z, 1.45, 0.16, 1.85);
      const gear = add(gearGeo, gateMat, x, 1.9, GATE.z - 0.82 * 1, 1, 1, 1, 0); gear.rotation.x = Math.PI / 2; gear.userData.spin = s;
      for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; const tooth = add(box, gateMat, 0, 0, 0, 0.18, 0.16, 0.22, 0, gear); tooth.position.set(Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6); tooth.rotation.y = -a; }
      gears.push(gear);
      api.addCollider(x, GATE.z, 0.9, top);
    }
  }

  /* ---------------- characters ---------------- */
  const eyeMat = M(0x2a2140, { roughness: 0.2 }), shine = M(0xffffff, { emissive: 0xffffff });
  const eyes = (parent, x, y, z, s = 1) => {
    for (const k of [-1, 1]) {
      part(sph, eyeMat, [k * x, y, z], [0.055 * s, 0.07 * s, 0.05 * s], parent);
      part(sph, shine, [k * x + 0.015 * s * k, y + 0.025 * s, z + 0.04 * s], [0.016 * s, 0.016 * s, 0.016 * s], parent);
    }
  };

  // Gus the seagull harbourmaster
  const gus = new THREE.Group(); gus.position.set(3.0, DOCK.top, 26); gus.rotation.y = -Math.PI / 2; scene.add(gus);
  const gusWings = [];
  {
    const white = M(0xffffff), grey = M(0xb9c3d6), orange = M(0xffa64d), navy = M(0x3a4f8f);
    part(sph, white, [0, 0.55, 0], [0.33, 0.3, 0.45], gus);
    const hd = new THREE.Group(); hd.position.set(0, 0.95, 0.28); gus.add(hd); gus.userData.head = hd;
    part(sph, white, [0, 0, 0], [0.22, 0.22, 0.22], hd);
    part(new THREE.ConeGeometry(0.07, 0.28, 8), orange, [0, -0.03, 0.3], null, hd, [Math.PI / 2, 0, 0]);
    eyes(hd, 0.1, 0.05, 0.17);
    part(new THREE.CylinderGeometry(0.17, 0.2, 0.14, 14), navy, [0, 0.2, -0.02], null, hd);
    part(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 14), navy, [0, 0.14, 0.04], null, hd);
    part(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 14), white, [0, 0.28, -0.02], null, hd);
    for (const s of [-1, 1]) {
      const w = new THREE.Group(); w.position.set(s * 0.3, 0.62, -0.02); gus.add(w);
      part(sph, grey, [s * 0.18, 0, -0.08], [0.22, 0.05, 0.36], w); gusWings.push({ w, s });
      part(new THREE.CylinderGeometry(0.025, 0.025, 0.3), orange, [s * 0.12, 0.15, 0.02], null, gus);
    }
    part(sph, grey, [0, 0.55, -0.45], [0.18, 0.06, 0.2], gus);
  }

  // Shelby the sea turtle, waiting outside the wall
  const shelby = new THREE.Group(); shelby.position.set(0, -0.25, 46.5); shelby.rotation.y = Math.PI; scene.add(shelby);
  const flippers = [];
  {
    const shellM = M(0x5fbf9a, { flatShading: true, roughness: 0.5 }), skin = M(0xb6e6b0), rim = M(0xf3e3a8, { flatShading: true });
    part(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), shellM, [0, 0, 0], [0.95, 0.55, 1.15], shelby);
    part(new THREE.CylinderGeometry(1, 1, 0.12, 16), rim, [0, 0, 0], [0.98, 1, 1.18], shelby);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; part(sph, M(0x8fd9b6, { flatShading: true }), [Math.cos(a) * 0.45, 0.42, Math.sin(a) * 0.55], [0.22, 0.08, 0.22], shelby); }
    const hd = new THREE.Group(); hd.position.set(0, 0.1, 1.25); shelby.add(hd); shelby.userData.head = hd;
    part(sph, skin, [0, 0, 0], [0.32, 0.28, 0.34], hd);
    eyes(hd, 0.15, 0.08, 0.26);
    part(sph, M(0xffc0d6), [0.2, -0.05, 0.24], [0.06, 0.03, 0.03], hd); part(sph, M(0xffc0d6), [-0.2, -0.05, 0.24], [0.06, 0.03, 0.03], hd);
    part(sph, M(0xff8fc7, { emissive: 0x552233 }), [0.12, 0.26, 0.05], [0.09, 0.06, 0.09], hd);                 // flower
    part(sph, M(0xfff07a), [0.12, 0.3, 0.05], [0.04, 0.03, 0.04], hd);
    for (const [x, z, s] of [[0.85, 0.6, 1], [-0.85, 0.6, -1], [0.7, -0.75, 1], [-0.7, -0.75, -1]]) {
      const f = new THREE.Group(); f.position.set(x, -0.05, z); shelby.add(f);
      part(sph, skin, [s * 0.3, 0, 0], [0.42, 0.06, 0.2], f); flippers.push({ f, s, front: z > 0 });
    }
  }

  // Professor Cogsworth Crab, on top of the east gate post
  const prof = new THREE.Group(); prof.position.set(GATE.half + 0.45, 2.88, GATE.z); prof.rotation.y = Math.PI; scene.add(prof);
  const claws = [];
  {
    const shellR = M(0xf0805a, { flatShading: true, roughness: 0.5 }), brass = gateMat, black = M(0x3a3048);
    part(sph, shellR, [0, 0.42, 0], [0.62, 0.34, 0.5], prof);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) part(new THREE.CylinderGeometry(0.04, 0.03, 0.55), shellR, [s * 0.55, 0.22, -0.2 + k * 0.2], null, prof, [0, 0, s * 0.9]);
      const arm = new THREE.Group(); arm.position.set(s * 0.5, 0.5, 0.35); prof.add(arm);
      part(new THREE.CylinderGeometry(0.06, 0.06, 0.4), shellR, [s * 0.1, 0.1, 0.12], null, arm, [0.9, 0, -s * 0.4]);
      part(sph, shellR, [s * 0.22, 0.32, 0.3], [0.2, 0.24, 0.17], arm);
      part(new THREE.ConeGeometry(0.08, 0.3, 6), shellR, [s * 0.16, 0.5, 0.36], null, arm, [0, 0, s * 0.3]);
      claws.push({ arm, s });
      // eye stalks with goggles
      part(new THREE.CylinderGeometry(0.03, 0.03, 0.3), shellR, [s * 0.16, 0.85, 0.25], null, prof);
      part(sph, M(0xffffff), [s * 0.16, 1.02, 0.27], [0.1, 0.1, 0.1], prof);
      part(sph, eyeMat, [s * 0.16, 1.02, 0.35], [0.045, 0.05, 0.03], prof);
      part(new THREE.TorusGeometry(0.11, 0.025, 6, 14), brass, [s * 0.16, 1.02, 0.33], null, prof);
    }
    part(new THREE.CylinderGeometry(0.15, 0.17, 0.3, 14), black, [0, 0.9, -0.05], null, prof);   // tiny top hat
    part(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 14), black, [0, 0.76, -0.05], null, prof);
    part(new THREE.CylinderGeometry(0.155, 0.155, 0.06, 14), M(0xff9fc8), [0, 0.8, -0.05], null, prof);
    part(sph, black, [0, 0.33, 0.48], [0.1, 0.03, 0.03], prof);
  }

  /* ---------------- the boulder jamming the gate ---------------- */
  const boulderMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), M(0xa99fc2, { flatShading: true, roughness: 0.9 }));
  boulderMesh.position.set(GATE.x, H(GATE.x, GATE.z) + 1.5 * 0.7, GATE.z);
  for (let k = 0; k < 4; k++) part(sph, moss, [(R() - 0.5) * 1.6, 0.9 + R() * 0.3, (R() - 0.5) * 1.6], [0.45, 0.15, 0.45], boulderMesh);
  const boulder = api.addLiftable(boulderMesh, 1.5, { onDrop: (o) => onBoulderDrop(o) });

  /* ---------------- suction-cup prints ---------------- */
  const printTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.strokeStyle = '#fff'; x.fillStyle = 'rgba(255,255,255,0.35)';
    for (const [cx, cy, r] of [[64, 70, 26], [36, 34, 14], [64, 24, 12], [92, 34, 14]]) { x.lineWidth = r / 3; x.beginPath(); x.arc(cx, cy, r, 0, 6.283); x.fill(); x.stroke(); }
    return new THREE.CanvasTexture(c);
  })();
  const prints = [];
  {
    const pts = [];
    for (let x = 9.3; x > 2.6; x -= 1.1) pts.push([x, 26 + (pts.length % 2 ? 0.35 : -0.35), DOCK.top + 0.02]);
    const a = [2.4, 27.6], b = [GATE.x + 0.4, GATE.z - 1.6];
    const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.4);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = lerp(a[0], b[0], t) + Math.sin(t * 7) * 0.9 + (i % 2 ? 0.35 : -0.35), z = lerp(a[1], b[1], t);
      pts.push([x, z, H(x, z) + 0.05]);
    }
    const geo = new THREE.PlaneGeometry(1.1, 1.1); geo.rotateX(-Math.PI / 2);
    pts.forEach(([x, z, y], i) => {
      const nx = pts[Math.min(i + 1, pts.length - 1)], pv = pts[Math.max(i - 1, 0)];
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: printTex, color: 0xd9a8ff, transparent: true, opacity: 0, depthWrite: false }));
      m.position.set(x, y, z); m.rotation.y = Math.atan2(nx[0] - pv[0], nx[1] - pv[1]); m.renderOrder = 3;
      m.userData = { delay: 0, on: false }; scene.add(m); prints.push(m);
    });
  }

  /* ---------------- the Beacon Pearl ---------------- */
  const MEET = { x: 1.2, z: 19.2 };
  const pearl = new THREE.Group(); pearl.visible = false; scene.add(pearl);
  const pearlMat = M(0xfff0fa, { emissive: 0xffc8ec, emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.15 });
  part(sph, pearlMat, [0, 0, 0], [0.38, 0.38, 0.38], pearl);
  const pearlGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, color: 0xffd6f4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pearlGlow.scale.setScalar(3); pearl.add(pearlGlow);

  /* ---------------- shells ---------------- */
  api.addShell(POOLS[1].x, H(POOLS[1].x, POOLS[1].z) + 0.7, POOLS[1].z);          // in a tide pool
  api.addShell(MESA.x + 1.6, MESA.top + 0.9, MESA.z - 1.2);                         // beside the lighthouse
  api.addShell(5.5, H(5.5, 26) + 0.7, 26);                                           // under the dock
  api.addShell(-3, H(-3, 0.8) + 0.9, 0.8);                                           // behind the stable
  api.addShell(-5, H(-5, 52) + 0.8, 52);                                             // seabed outside the wall
  api.addShell(11.5, H(11.5, 33) + 0.9, 33);                                         // on the east headland

  /* ---------------- quest ---------------- */
  const F = { metGus: false, clues: false, metProf: false, metShelby: false, gateOpen: false, shelbyGo: false, shelbyHome: false, gusGo: false, gusHome: false, reunited: false, pearl: false };
  let shellsFound = 0;
  const shelbyPath = [V(0, -0.25, 46.5), V(0, -0.25, 43.5), V(0, -0.25, 41), V(0, -0.25, 35), V(0.6, -0.25, 27), V(MEET.x - 0.6, -0.25, MEET.z + 1.8)];
  let shelbyLeg = 0, gusFlightT = 0;
  const gusFrom = V(), gusTo = V(MEET.x + 1.6, H(MEET.x + 1.6, MEET.z - 0.6), MEET.z - 0.6);
  const say = api.say;

  function objective() {
    let o = '', m = null;
    if (!F.metGus) { o = 'Visit Gus at the end of the dock'; m = gus.position.clone().add(V(0, 1.6, 0)); }
    else if (!F.clues) { o = 'Press the horn near the dock to Ping for clues'; m = V(8.5, 1.8, 26); }
    else if (!F.metShelby) {
      if (!F.metProf) { o = 'Follow the glowing prints'; m = V(GATE.x, 2.2, GATE.z); }
      else { o = 'Find who is on the other side of the wall'; m = shelby.position.clone().add(V(0, 1.4, 0)); }
    }
    else if (!F.gateOpen) { o = 'Lift the boulder out of the gate'; m = boulderMesh.position.clone().add(V(0, 2.2, 0)); }
    else if (!F.reunited) { o = 'Meet everyone on the cove beach'; m = V(MEET.x, 1.6, MEET.z); }
    else if (!F.pearl) { o = 'Pick up the Beacon Pearl'; m = pearl.position.clone().add(V(0, 0.8, 0)); }
    else { o = `Chapter 1 complete! Shells found: ${shellsFound} / 6`; }
    api.setObjective(o); api.setMarker(m);
  }

  const L = (who, text) => ({ who, text });
  function talkGus() {
    if (!F.metGus) {
      say([
        L('Gus', 'Ahoy there! Careful, careful. Mind the planks.'),
        L('Gus', 'Terrible business. Somebody has been pinching shiny things off my dock! My brass bell. My best spoon. Even the lens from the lighthouse!'),
        L('Gus', "It's those sea folk, I tell you. Ever since the Tide Wall went up, they've been sneaky."),
        L('Pip', 'Hmm. Or maybe it was someone else? Let\'s look for clues!'),
        L('Pip', 'Press your horn to Ping. It shows hidden things!')
      ], () => { F.metGus = true; objective(); });
    } else if (!F.clues) say([L('Gus', 'Clues, eh? Try right here by the dock. That\'s where things go missing.')]);
    else if (!F.reunited) say([L('Gus', 'Suction cups? On MY dock? Well, I never.')]);
    else say([L('Gus', 'Shelby is teaching me to float. Seagulls float, you know. Mostly.')]);
  }
  function talkShelby() {
    if (!F.metShelby) {
      const lines = [
        L('Shelby', 'Oh! Hello! A unicorn… who swims? How wonderful!'),
        L('Shelby', "I'm Shelby. I used to visit the beach every day, but now I can't get past this wall."),
        L('Shelby', 'And the land folk say we sea folk are thieves! We would never.'),
        L('Shelby', 'Something big swims out here at night, though. Sometimes I hear it crying…')
      ];
      if (F.gateOpen) lines.push(L('Shelby', "Wait… the gate is open?! I can go home! Race you to the beach!"));
      else lines.push(L('Shelby', "If only that gate weren't jammed. There's a giant rock stuck in it."), L('Pip', 'A rock? We can lift rocks! Get close to it and use your horn.'));
      say(lines, () => { F.metShelby = true; if (F.gateOpen) startReturn(); objective(); });
    } else if (!F.gateOpen) say([L('Shelby', 'That rock has been stuck in the gate for ages. Can you shift it?')]);
    else if (!F.reunited) say([L('Shelby', 'See you on the beach!')]);
    else say([L('Shelby', 'The beach feels like home again. Thank you!')]);
  }
  function talkProf() {
    if (!F.gateOpen) say([L('Professor Cogsworth', 'Don\'t touch anything! Especially not that rock. It is… load-bearing. Probably.')]);
    else say([L('Professor Cogsworth', 'Blueprints, blueprints… perhaps EVERY wall needs a gate. Hmm.')]);
  }
  api.addInteractable({ label: 'Talk', r: 3.4, pos: () => gus.position.clone().add(V(0, 0.6, 0)), action: talkGus });
  api.addInteractable({ label: 'Talk', r: 4.2, pos: () => shelby.position.clone().add(V(0, 0.3, 0)), action: talkShelby });
  api.addInteractable({ label: 'Talk', r: 4.5, pos: () => prof.position.clone().add(V(0, 0.5, 0)), action: talkProf });

  api.onPing((b) => {
    if (F.clues) return;
    const nearDock = Math.hypot(b.x - 6, b.z - 26) < 16;
    if (!nearDock) { if (F.metGus) api.toast('Pip: "Nothing here… Gus said things go missing from the dock."', 3.5); return; }
    if (!F.metGus) { say([L('Pip', 'Ooh, sparkly! But let\'s say hello to Gus first. He\'s at the end of the dock.')]); return; }
    F.clues = true;
    prints.forEach((p, i) => { p.userData.delay = 0.4 + i * 0.09; p.userData.on = true; });
    setTimeout(() => say([
      L('Pip', 'WHOA. Look at the dock! Giant… suction-cup prints?!'),
      L('Pip', 'Sea folk don\'t have suction cups. Well, octopuses do. But these are HUGE.'),
      L('Pip', 'They go into the water. Let\'s follow them!')
    ], objective), 1600);
  });

  function onBoulderDrop(o) {
    if (F.gateOpen) return;
    if (Math.hypot(o.mesh.position.x - GATE.x, o.mesh.position.z - GATE.z) < 4) {
      if (F.metShelby) api.toast('Pip: "Still in the way! Carry it further from the gate."', 3);
      return;
    }
    F.gateOpen = true;
    emit(GATE.x, 1, GATE.z, 60, { colors: MAGIC, speed: 5, life: 1.2, spread: 3 });
    say([
      L('Professor Cogsworth', 'My gate! You… unjammed it?'),
      L('Professor Cogsworth', 'Well. I suppose a gate that actually opens isn\'t the WORST idea. Hmph. I shall review my blueprints.'),
      ...(F.metShelby ? [L('Shelby', "It's open! I can swim to the beach! Race you there!"), L('Pip', "Let's meet them on the cove beach!")] : [L('Pip', 'Now nobody is stuck outside. Did you see who was out there?')])
    ], () => { if (F.metShelby) startReturn(); objective(); });
  }
  function startReturn() {
    F.shelbyGo = true; F.gusGo = true; gusFrom.copy(gus.position); gusFlightT = 0;
  }
  function reunite() {
    F.reunited = true;
    say([
      L('Gus', 'Shelby! You\'re… back.'),
      L('Shelby', 'Hello, Gus. We didn\'t take your spoon. Honest.'),
      L('Gus', 'I know. Those prints were never yours. I\'m sorry I blamed you.'),
      L('Shelby', 'And I\'m sorry I called you a grumpy feather duster.'),
      L('Gus', '…That one was fair.'),
      L('Pip', 'But if it wasn\'t the sea folk… who took all the shiny things?')
    ], () => {
      pearl.position.set(MEET.x, H(MEET.x, MEET.z) + 1.4, MEET.z); pearl.visible = true;
      emit(pearl.position.x, pearl.position.y, pearl.position.z, 70, { colors: [0xffd6f4, 0xffffff, 0xc8a2ff], speed: 4, life: 1.2 });
      say([L('Pip', 'Ooh! Something is glowing!')], objective);
    });
  }

  /* ---------------- per-frame ---------------- */
  const _v = new THREE.Vector3();
  let profTriggered = false;
  function faceTo(obj, x, z, k, dt, offset = 0) {
    const want = Math.atan2(x - obj.position.x, z - obj.position.z) + offset;
    const d = ((want - obj.rotation.y + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    obj.rotation.y += d * (1 - Math.exp(-k * dt));
  }
  function update(dt, t) {
    const P = api.P;
    // prints fade in one after another
    for (const p of prints) {
      if (!p.userData.on) continue;
      if (p.userData.delay > 0) { p.userData.delay -= dt; if (p.userData.delay <= 0) emit(p.position.x, p.position.y + 0.2, p.position.z, 6, { colors: [0xd9a8ff, 0xffffff], speed: 1.5, life: 0.7 }); continue; }
      p.material.opacity = Math.min(0.95, p.material.opacity + dt * 2) * (0.85 + 0.15 * Math.sin(t * 3 + p.position.x));
    }
    gears.forEach(g => { g.rotation.y += dt * (F.gateOpen ? 1.5 : 0.3) * g.userData.spin; });

    // Gus: idle bob, look at the player, fly to the beach later
    const dG = Math.hypot(P.pos.x - gus.position.x, P.pos.z - gus.position.z);
    if (F.gusGo && !F.gusHome) {
      gusFlightT = Math.min(1, gusFlightT + dt / 3);
      gus.position.lerpVectors(gusFrom, gusTo, smooth(0, 1, gusFlightT));
      gus.position.y += Math.sin(gusFlightT * Math.PI) * 4;
      faceTo(gus, gusTo.x, gusTo.z, 6, dt);
      gusWings.forEach(({ w, s }) => { w.rotation.z = Math.sin(t * 16) * 0.9 * s; });
      if (gusFlightT >= 1) F.gusHome = true;
    } else {
      if (dG < 9) faceTo(gus, P.pos.x, P.pos.z, 4, dt);
      gus.userData.head.rotation.x = Math.sin(t * 2) * 0.08;
      gusWings.forEach(({ w, s }) => { w.rotation.z = (api.talking && dG < 6 ? Math.sin(t * 9) * 0.35 : 0.05) * s; });
    }
    // Shelby: bob at the surface, swim home once the gate is open
    if (F.shelbyGo && !F.shelbyHome) {
      const tgt = shelbyPath[Math.min(shelbyLeg + 1, shelbyPath.length - 1)];
      _v.subVectors(tgt, shelby.position); _v.y = 0;
      const d = _v.length();
      if (d < 0.3) { shelbyLeg++; if (shelbyLeg >= shelbyPath.length - 1) F.shelbyHome = true; }
      else { _v.normalize(); shelby.position.addScaledVector(_v, Math.min(d, dt * 3.2)); faceTo(shelby, tgt.x, tgt.z, 5, dt); }
      if (Math.random() < 0.15) emit(shelby.position.x, 0.05, shelby.position.z, 1, { colors: api.SPLASH, speed: 1, up: 1, gravity: 8, life: 0.6, upOnly: true });
    } else {
      const dS = Math.hypot(P.pos.x - shelby.position.x, P.pos.z - shelby.position.z);
      if (dS < 10) faceTo(shelby, P.pos.x, P.pos.z, 2, dt);
    }
    const ground = H(shelby.position.x, shelby.position.z);
    shelby.position.y = Math.max(-0.25 + Math.sin(t * 1.6) * 0.06, ground + 0.25);
    const swimming = F.shelbyGo && !F.shelbyHome;
    flippers.forEach(({ f, s, front }) => { f.rotation.y = Math.sin(t * (swimming ? 6 : 2) + (front ? 0 : 1.4)) * (swimming ? 0.6 : 0.2) * s; });
    shelby.userData.head.position.z = 1.25 + Math.sin(t * 1.3) * 0.05;

    // Professor: wave claws, watch the player
    const dP = Math.hypot(P.pos.x - prof.position.x, P.pos.z - prof.position.z);
    if (dP < 14) faceTo(prof, P.pos.x, P.pos.z, 3, dt);
    claws.forEach(({ arm, s }) => { arm.rotation.x = Math.sin(t * (dP < 9 ? 5 : 1.5) + s) * (dP < 9 ? 0.4 : 0.12); });

    // triggers
    if (F.clues && !F.metProf && !profTriggered && Math.hypot(P.pos.x - GATE.x, P.pos.z - GATE.z) < 9 && !api.talking) {
      profTriggered = true;
      say([
        L('Professor Cogsworth', 'HALT! Not one hoof closer to my magnificent Tide Wall!'),
        L('Professor Cogsworth', 'Professor Cogsworth Crab, inventor. This wall keeps the big stormy waves away from the beach. Flawless engineering!'),
        L('Pip', 'But it keeps the sea folk away from the beach too.'),
        L('Professor Cogsworth', 'Pish posh. Nobody has complained. Well… nobody on THIS side.'),
        L('Pip', 'Ooh, someone is on the other side! Swim fast and Jump at the surface to leap right over the wall!')
      ], () => { F.metProf = true; objective(); });
    }
    if (F.shelbyHome && F.gusHome && !F.reunited && !api.talking && Math.hypot(P.pos.x - MEET.x, P.pos.z - MEET.z) < 6.5) reunite();
    if (pearl.visible) {
      pearl.position.y = H(MEET.x, MEET.z) + 1.4 + Math.sin(t * 2) * 0.15;
      pearlMat.emissive.setHSL((t * 0.15) % 1, 0.6, 0.75);
      pearlGlow.scale.setScalar(3 + Math.sin(t * 4) * 0.4);
      if (Math.random() < 0.2) emit(pearl.position.x, pearl.position.y, pearl.position.z, 1, { colors: [0xffd6f4, 0xc8a2ff], speed: 1, life: 0.8 });
      if (!F.pearl && !api.talking && pearl.position.distanceTo(_v.set(P.pos.x, P.pos.y + api.PIVOT_H, P.pos.z)) < 1.9) {
        F.pearl = true; pearl.visible = false;
        emit(pearl.position.x, pearl.position.y, pearl.position.z, 80, { colors: [0xffd6f4, 0xffffff, 0xc8a2ff, 0xffe7a0], speed: 5, life: 1.3 });
        say([
          L('Pip', 'A Beacon Pearl! It\'s warm… and it\'s humming. Like it\'s calling to someone.'),
          L('Pip', 'Whoever made those prints is out there somewhere. And I think they need help.'),
          L('Pip', 'We\'ll find them. But first, want to explore? I bet there are shells hidden all over the cove!')
        ], () => { objective(); api.toast('Chapter 1 complete!', 4); });
      }
    }
  }

  return {
    H, start, colorAt, pip: true, startCamOffset: -0.5, debug: F, size: 180, title: 'UniQuest: Driftwood Cove', subtitle: 'Chapter 1 · The Shiny Thief',
    update,
    onShell(n) { shellsFound = n; if (F.pearl) objective(); },
    onLeapLand(g) { if (g > 5) api.toast('You leapt up to the lighthouse!', 3); },
    intro() {
      objective();
      setTimeout(() => say([
        L('Pip', 'Good morning! Wakey wakey, horn and hooves!'),
        L('Pip', 'Something is up at the beach. Everyone has been SO grumpy since that big wall went up in the water.'),
        L('Pip', "Let's go and see Gus. He's always on the dock, being in charge of things.")
      ], objective), 900);
    }
  };
}
