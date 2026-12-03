// Movement prototype island: beach, pond, cliff (dolphin-leap only), stone ring (Lift puzzle).
export function createWorld(api) {
  const { THREE, scene, R, rng, clamp, smooth, M, decor } = api;
  const MESA = { x: 0, z: 0, r: 5.5, top: 5.5 };

  function baseH(x, z) {
    const a = Math.atan2(z, x);
    const d = Math.hypot(x, z) + Math.sin(a * 3) * 4 + Math.sin(a * 5 + 1) * 2.5;
    const m = 1 - smooth(16, 50, d);
    let h = -9 + m * 11;
    h += m * m * (Math.sin(x * 0.13) * Math.cos(z * 0.11) * 0.9 + Math.sin(x * 0.05 + z * 0.07) * 0.7);
    h += (1 - m) * Math.sin(x * 0.21) * Math.cos(z * 0.17) * 0.8;
    const pd = Math.hypot(x + 8, z - 6);
    h -= 4.2 * (1 - smooth(2.5, 7.5, pd)) * m;
    return h;
  }
  const H = (x, z) => {
    const h = baseH(x, z);
    const mm = 1 - smooth(MESA.r - 0.7, MESA.r, Math.hypot(x - MESA.x, z - MESA.z));
    return h + (MESA.top - h) * mm;
  };
  const MA = 0.6;
  for (let r = 5; r < 70; r += 0.25) if (baseH(Math.cos(MA) * r, Math.sin(MA) * r) < -1.0) { MESA.x = Math.cos(MA) * (r + 0.5); MESA.z = Math.sin(MA) * (r + 0.5); break; }
  const SA = MA + 0.42;
  let start = { x: 0, z: 0, facing: 0 };
  for (let r = 5; r < 70; r += 0.25) if (baseH(Math.cos(SA) * r, Math.sin(SA) * r) < 1.5) {
    const rr = r - 5; start = { x: Math.cos(SA) * rr, z: Math.sin(SA) * rr, facing: Math.atan2(Math.cos(SA), Math.sin(SA)) }; break;
  }
  // stone ring, off to the left of the start point
  const RING = { x: start.x + Math.cos(start.facing) * 9 - Math.sin(start.facing) * 2, z: start.z - Math.sin(start.facing) * 9 - Math.cos(start.facing) * 2, r: 3 };

  const nearMesa = (x, z, pad) => Math.hypot(x - MESA.x, z - MESA.z) < MESA.r + pad;
  const nearStart = (x, z, pad) => Math.hypot(x - start.x, z - start.z) < pad;
  const nearRing = (x, z, pad) => Math.hypot(x - RING.x, z - RING.z) < RING.r + pad;
  function scatter(n, test, tries = 4000) {
    const out = [];
    for (let k = 0; k < tries && out.length < n; k++) {
      const x = (R() - 0.5) * 150, z = (R() - 0.5) * 150, h = H(x, z);
      if (test(x, z, h)) out.push({ x, z, h });
    }
    return out;
  }

  decor.trees(scatter(70, (x, z, h) => h > 1.0 && h < 3.6 && !nearMesa(x, z, 3) && !nearStart(x, z, 5) && !nearRing(x, z, 3) && Math.hypot(x + 8, z - 6) > 9));
  decor.flowers(scatter(220, (x, z, h) => h > 0.9 && h < 3.8 && !nearRing(x, z, 0.5)).concat(scatter(14, (x, z, h) => nearMesa(x, z, -1.2) && h > MESA.top - 0.2, 20000)));
  decor.rocks(scatter(40, (x, z, h) => h > -4 && h < 1.2 && !nearMesa(x, z, 1) && !nearStart(x, z, 4)));
  decor.coral(scatter(120, (x, z, h) => h > -8 && h < -1.8 && !nearMesa(x, z, 0.5)));
  decor.seaweed(scatter(60, (x, z, h) => h > -8 && h < -2.2));
  decor.clouds();

  // standing stones with one gap, blocked by a boulder
  const stoneMat = M(0xbdb2d6, { flatShading: true, roughness: 0.9 });
  const stoneGeo = new THREE.BoxGeometry(0.9, 2.6, 0.7);
  const gapA = Math.atan2(start.x - RING.x, start.z - RING.z);
  for (let i = 0; i < 10; i++) {
    const a = gapA + (i / 10) * Math.PI * 2;
    if (i === 0) continue;
    const x = RING.x + Math.sin(a) * RING.r, z = RING.z + Math.cos(a) * RING.r, h = H(x, z);
    const s = new THREE.Mesh(stoneGeo, stoneMat);
    s.position.set(x, h + 1.1, z); s.rotation.y = a + (R() - 0.5) * 0.2; s.rotation.z = (R() - 0.5) * 0.08;
    s.castShadow = true; s.receiveShadow = true; scene.add(s);
    api.addCollider(x, z, 0.55, h + 2.4);
  }
  {
    const x = RING.x + Math.sin(gapA) * RING.r, z = RING.z + Math.cos(gapA) * RING.r;
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), M(0xa99fc2, { flatShading: true, roughness: 0.9 }));
    b.position.set(x, H(x, z) + 1.1 * 0.7, z);
    api.addLiftable(b, 1.1);
  }

  // shells
  const r2 = rng(42);
  const placed = [];
  const pick = (test) => {
    for (let k = 0; k < 20000; k++) {
      const a = r2() * 6.283, d = 6 + r2() * 30;
      const x = start.x + Math.cos(a) * d, z = start.z + Math.sin(a) * d, h = H(x, z);
      if (test(x, z, h) && placed.every(p => Math.hypot(p.x - x, p.z - z) > 7)) { placed.push({ x, z }); return { x, z, h }; }
    }
    return { x: start.x, z: start.z, h: H(start.x, start.z) };
  };
  for (let i = 0; i < 2; i++) { const s = pick((x, z, h) => h > 0.9 && h < 3.5 && !nearMesa(x, z, 2) && !nearRing(x, z, 2)); api.addShell(s.x, s.h + 0.9, s.z); }
  for (let i = 0; i < 3; i++) { const s = pick((x, z, h) => h < -3 && h > -7.5 && !nearMesa(x, z, 1)); api.addShell(s.x, s.h + 0.7, s.z); }
  api.addShell(-8, H(-8, 6) + 0.7, 6);
  api.addShell(MESA.x, MESA.top + 0.9, MESA.z);
  api.addShell(RING.x, H(RING.x, RING.z) + 0.9, RING.z);

  const lav = new THREE.Color(0xd2bdf5), deep = new THREE.Color(0xcbbf98), sand = new THREE.Color(0xf6e6bb), grass = new THREE.Color(0x9fdc8c), hill = new THREE.Color(0xbde59b);
  function colorAt(x, z, h, c) {
    const md = Math.hypot(x - MESA.x, z - MESA.z);
    if (h > MESA.top - 0.15 && md < MESA.r) c.copy(lav);
    else if (md < MESA.r + 0.3 && h > 0.2) c.set(0xb9aecb);
    else if (h < -2.5) c.copy(deep).lerp(sand, clamp((h + 9) / 7, 0, 1) * 0.6);
    else if (h < 0.7) c.copy(sand);
    else if (h < 0.95) c.copy(sand).lerp(grass, (h - 0.7) / 0.25);
    else c.copy(grass).lerp(hill, clamp((h - 1.5) / 2, 0, 1));
  }

  return {
    H, start, colorAt, title: 'UniQuest prototype', subtitle: 'movement prototype',
    onLeapLand(g) { if (g > 4.5) api.toast('You leapt onto the cliff!', 3.5); },
    intro() {
      api.toast('Walk into the sea to become a unicorn mermaid!', 6);
      setTimeout(() => api.once('horn', 'Tip: press the horn button to Ping for hidden shells', 5), 9000);
    }
  };
}
