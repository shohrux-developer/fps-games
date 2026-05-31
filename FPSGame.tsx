import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

type WeaponKey = "knife" | "pistol" | "rifle" | "sniper" | "c4";

interface WeaponSpec {
  name: string;
  damage: number;
  fireRate: number;
  magazine: number;
  reserve: number;
  reloadTime: number;
  automatic: boolean;
  recoil: number;
  color: number;
  accent: number;
}

const WEAPONS: Record<WeaponKey, WeaponSpec> = {
  knife:  { name: "KNIFE",  damage: 55,  fireRate: 0.45, magazine: 999, reserve: 0,  reloadTime: 0,   automatic: false, recoil: 0.02, color: 0x2a2a2a, accent: 0xc0c0c0 },
  pistol: { name: "USP-S",  damage: 28,  fireRate: 0.18, magazine: 12,  reserve: 60, reloadTime: 1.6, automatic: false, recoil: 0.06, color: 0x1c1c1c, accent: 0x666666 },
  rifle:  { name: "M4A4",   damage: 32,  fireRate: 0.09, magazine: 30,  reserve: 90, reloadTime: 2.4, automatic: true,  recoil: 0.09, color: 0x161616, accent: 0x5a4a3a },
  sniper: { name: "AWP",    damage: 115, fireRate: 1.4,  magazine: 5,   reserve: 25, reloadTime: 3.0, automatic: false, recoil: 0.28, color: 0x101010, accent: 0x3a3a3a },
  c4:     { name: "C4",     damage: 0,   fireRate: 0.5,  magazine: 1,   reserve: 0,  reloadTime: 0,   automatic: false, recoil: 0,    color: 0x222018, accent: 0xff2020 },
};

interface Enemy {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  origBodyColor: number;
  origHeadColor: number;
  muzzle: THREE.Mesh;
  muzzleTime: number;
  health: number;
  alive: boolean;
  dyingTime: number;
  flashTime: number;
  fireCooldown: number;
  target: THREE.Vector3;
  retargetTime: number;
  lLeg: THREE.Mesh;
  rLeg: THREE.Mesh;
  rArm: THREE.Mesh;
  walkPhase: number;
  moving: boolean;
}

interface BloodParticle { mesh: THREE.Mesh; velocity: THREE.Vector3; life: number; }
interface Tracer { line: THREE.Line; life: number; }
interface ThrownKnife { mesh: THREE.Group; velocity: THREE.Vector3; life: number; }
interface Obstacle { min: THREE.Vector3; max: THREE.Vector3; }
interface Bomb { group: THREE.Group; light: THREE.PointLight; timer: number; beepAt: number; }
type GrenadeType = "he" | "smoke" | "flash";
interface Grenade { mesh: THREE.Group; velocity: THREE.Vector3; timer: number; type: GrenadeType; marker: THREE.Mesh; }
interface SmokeCloud { mesh: THREE.Mesh; life: number; maxLife: number; }
interface Vehicle {
  group: THREE.Group; pos: THREE.Vector3; yaw: number; speed: number; steer: number;
  wheels: THREE.Mesh[]; brakeL: THREE.Mesh; brakeR: THREE.Mesh; headL: THREE.SpotLight; headR: THREE.SpotLight;
  drifting: boolean; braking: boolean; aabbHalf: number;
}

const MAP_HALF = 450; // 20x larger than the 100 baseline
const PLAYER_HEIGHT = 1.7;
const PLAYER_RADIUS = 0.35;

// ============ Procedural textures (Canvas) ============
function makeConcreteTexture(repeat = 40): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#8a857d";
  g.fillRect(0, 0, 512, 512);
  // noise
  const img = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 60;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
  // cracks
  g.strokeStyle = "rgba(20,20,20,0.45)";
  for (let i = 0; i < 18; i++) {
    g.lineWidth = 0.6 + Math.random() * 1.2;
    g.beginPath();
    let x = Math.random() * 512, y = Math.random() * 512;
    g.moveTo(x, y);
    const steps = 8 + (Math.random() * 12) | 0;
    for (let s = 0; s < steps; s++) {
      x += (Math.random() - 0.5) * 80;
      y += (Math.random() - 0.5) * 80;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // stains
  for (let i = 0; i < 24; i++) {
    g.fillStyle = `rgba(${40 + Math.random() * 30},${30 + Math.random() * 20},${20 + Math.random() * 20},${0.05 + Math.random() * 0.15})`;
    g.beginPath();
    g.arc(Math.random() * 512, Math.random() * 512, 10 + Math.random() * 60, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

function makeAsphaltTexture(repeat = 60): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#2c2a28";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const v = 30 + Math.random() * 60;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  // cracks
  g.strokeStyle = "rgba(0,0,0,0.6)";
  for (let i = 0; i < 6; i++) {
    g.lineWidth = 0.5;
    g.beginPath();
    let x = Math.random() * 512, y = Math.random() * 512;
    g.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      x += (Math.random() - 0.5) * 50;
      y += (Math.random() - 0.5) * 50;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

function makeRustTexture(repeat = 2): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#5a3a26";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 180; i++) {
    const r = 20 + Math.random() * 60;
    const cR = 80 + Math.random() * 80;
    g.fillStyle = `rgba(${cR},${40 + Math.random() * 30},${20},${0.2 + Math.random() * 0.5})`;
    g.beginPath();
    g.arc(Math.random() * 256, Math.random() * 256, r * 0.3, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.3})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

function makeBloodDecalTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 128, 128);
  // main splat
  const grd = g.createRadialGradient(64, 64, 6, 64, 64, 58);
  grd.addColorStop(0, "rgba(140,0,0,0.95)");
  grd.addColorStop(0.5, "rgba(110,0,0,0.85)");
  grd.addColorStop(1, "rgba(80,0,0,0)");
  g.fillStyle = grd;
  g.beginPath();
  g.arc(64, 64, 56, 0, Math.PI * 2);
  g.fill();
  // splatters around
  g.fillStyle = "rgba(120,0,0,0.85)";
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 30 + Math.random() * 30;
    g.beginPath();
    g.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 2 + Math.random() * 6, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  return t;
}

function makeSkyTexture(night: boolean): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  if (!night) {
    const grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, "#5a8fc7");
    grd.addColorStop(0.55, "#a8c5e0");
    grd.addColorStop(1, "#d8c8a8");
    g.fillStyle = grd;
    g.fillRect(0, 0, 1024, 512);
    // clouds
    for (let i = 0; i < 30; i++) {
      g.fillStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.18})`;
      g.beginPath();
      g.ellipse(Math.random() * 1024, 60 + Math.random() * 200, 60 + Math.random() * 120, 14 + Math.random() * 22, 0, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    const grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, "#03050d");
    grd.addColorStop(0.6, "#0a1430");
    grd.addColorStop(1, "#1a1f3a");
    g.fillStyle = grd;
    g.fillRect(0, 0, 1024, 512);
    // stars
    for (let i = 0; i < 700; i++) {
      g.fillStyle = `rgba(255,255,255,${0.4 + Math.random() * 0.6})`;
      g.fillRect(Math.random() * 1024, Math.random() * 380, Math.random() < 0.05 ? 2 : 1, Math.random() < 0.05 ? 2 : 1);
    }
    // moon
    const mx = 800, my = 110;
    const mg = g.createRadialGradient(mx, my, 4, mx, my, 60);
    mg.addColorStop(0, "rgba(255,255,230,1)");
    mg.addColorStop(0.4, "rgba(220,220,200,0.9)");
    mg.addColorStop(1, "rgba(255,255,230,0)");
    g.fillStyle = mg;
    g.beginPath();
    g.arc(mx, my, 60, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

export default function FPSGame() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);
  const [defeated, setDefeated] = useState(false);
  const [victory, setVictory] = useState(false);
  const [enemyCount, setEnemyCount] = useState(5);
  const [timeOfDay, setTimeOfDay] = useState<"day" | "night">("day");
  const timeOfDayRef = useRef<"day" | "night">("day");
  useEffect(() => { timeOfDayRef.current = timeOfDay; }, [timeOfDay]);
  const applyTimeRef = useRef<((mode: "day" | "night") => void) | null>(null);

  const [hud, setHud] = useState({
    health: 100, armor: 100, weapon: "M4A4" as string,
    ammo: 30, reserve: 90, alive: 5, kills: 0,
    planting: 0, // 0..1
    scoped: false,
    rifleAds: false, // rifle holographic red-dot
    grenades: 2, smokes: 2, flashes: 2,
    flashWhite: 0, // 0..1 blind overlay
    inVehicle: false,
    nearVehicle: false,
    vehicleSpeed: 0,
  });
  const [killFeed, setKillFeed] = useState<{ id: number; text: string }[]>([]);
  const killIdRef = useRef(0);

  useEffect(() => {
    if (!started || defeated || victory) return;
    const container = containerRef.current;
    if (!container) return;

    // ============ Renderer ============
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(80, container.clientWidth / container.clientHeight, 0.05, 2500);
    camera.position.set(0, PLAYER_HEIGHT, 0);

    // ============ Lighting ============
    const ambient = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambient);
    const hemi = new THREE.HemisphereLight(0x9fb8d8, 0x2a2418, 0.55);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1d8, 1.4);
    sun.position.set(150, 350, 120);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const SH = 200;
    sun.shadow.camera.left = -SH;
    sun.shadow.camera.right = SH;
    sun.shadow.camera.top = SH;
    sun.shadow.camera.bottom = -SH;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 800;
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    scene.add(sun.target);

    // Tactical spotlights (visible at night)
    const spots: THREE.SpotLight[] = [];
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.SpotLight(0xffd5a0, 0, 80, Math.PI / 6, 0.4, 1.2);
      sp.position.set(Math.cos((i / 8) * Math.PI * 2) * 120, 18, Math.sin((i / 8) * Math.PI * 2) * 120);
      sp.target.position.set(sp.position.x * 0.5, 0, sp.position.z * 0.5);
      scene.add(sp);
      scene.add(sp.target);
      spots.push(sp);
    }

    // ============ Sky / Day-Night ============
    const skyDay = makeSkyTexture(false);
    const skyNight = makeSkyTexture(true);
    function applyTimeOfDay(mode: "day" | "night") {
      if (mode === "day") {
        scene.background = skyDay;
        scene.fog = new THREE.Fog(0xb8c6d8, 80, 1100);
        sun.color.setHex(0xfff1d8);
        sun.intensity = 1.4;
        ambient.intensity = 0.55;
        hemi.intensity = 0.55;
        renderer.toneMappingExposure = 1.0;
        spots.forEach((s) => (s.intensity = 0));
      } else {
        scene.background = skyNight;
        scene.fog = new THREE.Fog(0x070a18, 50, 700);
        sun.color.setHex(0x9aacd0);
        sun.intensity = 0.25;
        ambient.intensity = 0.15;
        hemi.intensity = 0.18;
        renderer.toneMappingExposure = 0.95;
        spots.forEach((s) => (s.intensity = 250));
      }
    }
    applyTimeOfDay(timeOfDayRef.current);
    applyTimeRef.current = applyTimeOfDay;

    // ============ Textures / Materials ============
    const texConcrete = makeConcreteTexture(60);
    const texConcreteWall = makeConcreteTexture(8);
    const texAsphalt = makeAsphaltTexture(MAP_HALF / 4);
    const texRust = makeRustTexture(3);
    const bloodDecalTex = makeBloodDecalTexture();

    const groundMat = new THREE.MeshStandardMaterial({ map: texAsphalt, roughness: 0.97, metalness: 0.02, color: 0x6a6660 });
    const concreteMat = new THREE.MeshStandardMaterial({ map: texConcreteWall, roughness: 0.9, metalness: 0.04, color: 0xa8a59c });
    const containerMat = new THREE.MeshStandardMaterial({ map: texRust, roughness: 0.7, metalness: 0.45, color: 0xa66a3a });
    const carMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.85, metalness: 0.6 });
    const carBurntMat = new THREE.MeshStandardMaterial({ map: texRust, color: 0x2a1a14, roughness: 0.95, metalness: 0.3 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5e3a1a, roughness: 0.95, metalness: 0.05 });
    const barricadeMat = new THREE.MeshStandardMaterial({ color: 0xc8a838, roughness: 0.8, metalness: 0.1 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3a2410, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f4a25, roughness: 0.9 });

    // ============ Ground ============
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2, 1, 1), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // ============ Obstacles ============
    const obstacles: Obstacle[] = [];

    function addBox(x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: THREE.Material, rotY = 0) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(x, y, z);
      m.rotation.y = rotY;
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
      // AABB ignores rotation for simplicity
      const halfX = (Math.abs(Math.cos(rotY)) * sx + Math.abs(Math.sin(rotY)) * sz) / 2;
      const halfZ = (Math.abs(Math.sin(rotY)) * sx + Math.abs(Math.cos(rotY)) * sz) / 2;
      obstacles.push({
        min: new THREE.Vector3(x - halfX, y - sy / 2, z - halfZ),
        max: new THREE.Vector3(x + halfX, y + sy / 2, z + halfZ),
      });
      return m;
    }

    // Perimeter walls
    const WALL_H = 14;
    addBox(0, WALL_H / 2, -MAP_HALF, MAP_HALF * 2, WALL_H, 2, concreteMat);
    addBox(0, WALL_H / 2, MAP_HALF, MAP_HALF * 2, WALL_H, 2, concreteMat);
    addBox(-MAP_HALF, WALL_H / 2, 0, 2, WALL_H, MAP_HALF * 2, concreteMat);
    addBox(MAP_HALF, WALL_H / 2, 0, 2, WALL_H, MAP_HALF * 2, concreteMat);

    // Helper: tree
    function addTree(x: number, z: number) {
      const trunkH = 4 + Math.random() * 3;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, trunkH, 8), trunkMat);
      trunk.position.set(x, trunkH / 2, z);
      trunk.castShadow = true;
      scene.add(trunk);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(2 + Math.random() * 1, 10, 8), leafMat);
      leaf.position.set(x, trunkH + 1.2, z);
      leaf.scale.y = 1.2;
      leaf.castShadow = true;
      scene.add(leaf);
      obstacles.push({
        min: new THREE.Vector3(x - 0.5, 0, z - 0.5),
        max: new THREE.Vector3(x + 0.5, trunkH, z + 0.5),
      });
    }

    // Helper: burnt car
    function addCar(x: number, z: number, rotY = 0) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.2, 2), carBurntMat);
      body.position.y = 0.9;
      body.castShadow = true;
      g.add(body);
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 1.8), carBurntMat);
      top.position.y = 1.95;
      top.position.x = -0.2;
      top.castShadow = true;
      g.add(top);
      // wheels
      for (const [wx, wz] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 12), carMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.55, wz);
        g.add(w);
      }
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      scene.add(g);
      const half = 2.6;
      obstacles.push({
        min: new THREE.Vector3(x - half, 0, z - half),
        max: new THREE.Vector3(x + half, 2.4, z + half),
      });
    }

    // Helper: broken multi-level concrete structure
    function addRuin(x: number, z: number) {
      const w = 10 + Math.random() * 6;
      const d = 8 + Math.random() * 6;
      // ground floor walls (with gaps)
      addBox(x - w / 2, 2, z, 1, 4, d, concreteMat);
      addBox(x + w / 2, 2, z, 1, 4, d, concreteMat);
      addBox(x, 2, z - d / 2, w, 4, 1, concreteMat);
      // partial second floor
      addBox(x - 1, 4.5, z, w - 2, 0.4, d, concreteMat);
      // broken upper wall
      addBox(x - w / 4, 6.5, z + d / 2 - 0.5, w / 2.2, 3, 1, concreteMat);
      // rubble
      addBox(x + 2, 0.6, z + d / 2 + 2, 2.2, 1.2, 2, concreteMat, Math.random() * Math.PI);
      addBox(x - 3, 0.4, z - d / 2 - 2, 1.4, 0.8, 1.5, concreteMat, Math.random() * Math.PI);
    }

    // Helper: barricade
    function addBarricade(x: number, z: number, rotY = 0) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(3, 0.8, 0.6), barricadeMat);
      base.castShadow = true;
      base.position.y = 0.4;
      g.add(base);
      // diagonal stripes
      for (let i = 0; i < 4; i++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.82, 0.01), new THREE.MeshStandardMaterial({ color: 0x111111 }));
        s.position.set(-1.2 + i * 0.8, 0.4, 0.31);
        s.rotation.y = 0;
        s.rotation.z = 0.5;
        g.add(s);
      }
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      scene.add(g);
      const c = Math.abs(Math.cos(rotY)), s = Math.abs(Math.sin(rotY));
      obstacles.push({
        min: new THREE.Vector3(x - (3 * c + 0.6 * s) / 2, 0, z - (3 * s + 0.6 * c) / 2),
        max: new THREE.Vector3(x + (3 * c + 0.6 * s) / 2, 0.8, z + (3 * s + 0.6 * c) / 2),
      });
    }

    // Populate the warzone procedurally
    const rng = (() => { let s = 1337; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; })();

    function pointFar(x: number, z: number, minDist: number) {
      // not too close to spawn
      if (Math.hypot(x, z) < minDist) return false;
      for (const o of obstacles) {
        if (x > o.min.x - 2 && x < o.max.x + 2 && z > o.min.z - 2 && z < o.max.z + 2) return false;
      }
      return true;
    }

    // Ruins
    for (let i = 0; i < 22; i++) {
      let x = 0, z = 0, tries = 0;
      do { x = (rng() - 0.5) * (MAP_HALF * 1.8); z = (rng() - 0.5) * (MAP_HALF * 1.8); tries++; }
      while (!pointFar(x, z, 22) && tries < 30);
      addRuin(x, z);
    }
    // Concrete blocks
    for (let i = 0; i < 90; i++) {
      let x = 0, z = 0, tries = 0;
      do { x = (rng() - 0.5) * (MAP_HALF * 1.9); z = (rng() - 0.5) * (MAP_HALF * 1.9); tries++; }
      while (!pointFar(x, z, 12) && tries < 20);
      const w = 3 + rng() * 5, h = 2 + rng() * 3, d = 3 + rng() * 5;
      addBox(x, h / 2, z, w, h, d, concreteMat, rng() * Math.PI);
    }
    // Containers
    for (let i = 0; i < 45; i++) {
      let x = 0, z = 0, tries = 0;
      do { x = (rng() - 0.5) * (MAP_HALF * 1.9); z = (rng() - 0.5) * (MAP_HALF * 1.9); tries++; }
      while (!pointFar(x, z, 15) && tries < 20);
      const rotY = (rng() > 0.5 ? 0 : Math.PI / 2);
      addBox(x, 1.4, z, 12, 2.8, 4, containerMat, rotY);
    }
    // Burnt cars
    for (let i = 0; i < 30; i++) {
      let x = 0, z = 0, tries = 0;
      do { x = (rng() - 0.5) * (MAP_HALF * 1.8); z = (rng() - 0.5) * (MAP_HALF * 1.8); tries++; }
      while (!pointFar(x, z, 14) && tries < 20);
      addCar(x, z, rng() * Math.PI * 2);
    }
    // Wood crates
    for (let i = 0; i < 80; i++) {
      let x = 0, z = 0, tries = 0;
      do { x = (rng() - 0.5) * (MAP_HALF * 1.9); z = (rng() - 0.5) * (MAP_HALF * 1.9); tries++; }
      while (!pointFar(x, z, 6) && tries < 20);
      addBox(x, 0.6, z, 1.2, 1.2, 1.2, woodMat, rng() * Math.PI);
    }
    // Trees
    for (let i = 0; i < 70; i++) {
      let x = 0, z = 0, tries = 0;
      do { x = (rng() - 0.5) * (MAP_HALF * 1.9); z = (rng() - 0.5) * (MAP_HALF * 1.9); tries++; }
      while (!pointFar(x, z, 10) && tries < 20);
      addTree(x, z);
    }
    // Barricades
    for (let i = 0; i < 40; i++) {
      let x = 0, z = 0, tries = 0;
      do { x = (rng() - 0.5) * (MAP_HALF * 1.8); z = (rng() - 0.5) * (MAP_HALF * 1.8); tries++; }
      while (!pointFar(x, z, 10) && tries < 20);
      addBarricade(x, z, rng() * Math.PI);
    }

    // ============ Audio (WebAudio synth, no assets needed) ============
    type AudioCtx = AudioContext & { _resumed?: boolean };
    const AudioCtor: typeof AudioContext | undefined =
      (window.AudioContext as typeof AudioContext) ||
      ((window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    const audioCtx: AudioCtx | null = AudioCtor ? (new AudioCtor() as AudioCtx) : null;
    const masterGain = audioCtx ? audioCtx.createGain() : null;
    if (audioCtx && masterGain) { masterGain.gain.value = 0.45; masterGain.connect(audioCtx.destination); }
    const ensureAudio = () => { if (audioCtx && audioCtx.state === "suspended") audioCtx.resume(); };

    function playNoise(duration: number, freq: number, q: number, gain: number, type: BiquadFilterType = "bandpass") {
      if (!audioCtx || !masterGain) return;
      const t0 = audioCtx.currentTime;
      const bufferSize = Math.max(1, Math.floor(audioCtx.sampleRate * duration));
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      const src = audioCtx.createBufferSource();
      src.buffer = buffer;
      const filter = audioCtx.createBiquadFilter();
      filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      src.connect(filter).connect(g).connect(masterGain);
      src.start(t0); src.stop(t0 + duration);
    }
    function playTone(freq: number, duration: number, gain: number, type: OscillatorType = "square", slideTo?: number) {
      if (!audioCtx || !masterGain) return;
      const t0 = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + duration);
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(g).connect(masterGain);
      osc.start(t0); osc.stop(t0 + duration);
    }
    function sfxShoot(key: WeaponKey) {
      if (!audioCtx) return;
      if (key === "knife") { playNoise(0.12, 2200, 4, 0.4, "highpass"); return; }
      if (key === "pistol") {
        // sharp transient + low body + brass tail
        playNoise(0.04, 4000, 3, 0.9, "highpass");
        playNoise(0.10, 1200, 2, 0.6);
        playTone(180, 0.10, 0.35, "square", 55);
        playTone(70, 0.12, 0.45, "sine", 35);
        return;
      }
      if (key === "rifle") {
        // M4 crack: sharp top, mid punch, mech tail
        playNoise(0.035, 5000, 4, 1.0, "highpass");
        playNoise(0.09, 1400, 2, 0.85);
        playTone(140, 0.10, 0.45, "sawtooth", 45);
        playTone(60, 0.13, 0.4, "sine", 30);
        // mech click tail
        setTimeout(() => playNoise(0.04, 3500, 5, 0.25, "highpass"), 60);
        return;
      }
      if (key === "sniper") {
        // AWP huge boom: shock + deep body + long tail
        playNoise(0.05, 6000, 4, 1.0, "highpass");
        playNoise(0.30, 700, 1.5, 1.1);
        playTone(80, 0.35, 0.6, "sawtooth", 28);
        playTone(45, 0.40, 0.5, "sine", 20);
        // echo
        setTimeout(() => playNoise(0.25, 500, 1, 0.35), 90);
        setTimeout(() => playNoise(0.20, 400, 1, 0.20), 230);
        return;
      }
    }
    function sfxReload(key: WeaponKey) {
      // Realistic multi-stage reload: mag release click, mag drop, mag slap in, bolt charge
      if (key === "knife" || key === "c4") return;
      const heavy = key === "rifle" || key === "sniper";
      // 1) magazine release click
      playNoise(0.04, 3200, 6, 0.35, "highpass");
      // 2) mag drops out (low thunk)
      setTimeout(() => playNoise(0.09, 280, 1.2, 0.28, "lowpass"), 180);
      // 3) fresh mag slap in
      setTimeout(() => { playNoise(0.05, 1400, 3, 0.45, "bandpass"); playTone(160, 0.06, 0.25, "square", 90); }, heavy ? 900 : 700);
      // 4) bolt / slide racked
      setTimeout(() => { playNoise(0.06, 2200, 4, 0.5, "highpass"); playNoise(0.05, 700, 2, 0.3, "bandpass"); }, heavy ? 1700 : 1200);
    }
    function sfxFootstep() { playNoise(0.06, 400, 1.5, 0.18, "lowpass"); }
    function sfxJump() { playTone(420, 0.12, 0.18, "sine", 240); }
    function sfxLand() { playNoise(0.1, 220, 1.2, 0.32, "lowpass"); }
    function sfxImpact() { playNoise(0.07, 2400, 3, 0.25, "highpass"); }
    // Player "ouch / ah" pain vocalization (formant-ish)
    let lastHurt = 0;
    function sfxHurt() {
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      if (now - lastHurt < 0.35) return;
      lastHurt = now;
      // open vowel: low fundamental + two formant tones, slight slide down
      playTone(180 + Math.random() * 30, 0.32, 0.32, "sawtooth", 110);
      setTimeout(() => playTone(720, 0.22, 0.18, "triangle", 520), 10);
      setTimeout(() => playTone(1100, 0.18, 0.1, "sine", 800), 10);
      // breathy noise
      playNoise(0.28, 900, 0.8, 0.12, "bandpass");
    }


    // ============ Bullet hole decals ============
    const bulletDecals: THREE.Mesh[] = [];
    const bulletHoleGeo = new THREE.CircleGeometry(0.08, 10);
    const bulletHoleMat = new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    function spawnBulletDecal(point: THREE.Vector3, normal: THREE.Vector3) {
      const m = new THREE.Mesh(bulletHoleGeo, bulletHoleMat);
      m.position.copy(point).addScaledVector(normal, 0.01);
      const up = Math.abs(normal.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      m.lookAt(point.clone().add(normal));
      void up;
      m.rotation.z = Math.random() * Math.PI * 2;
      m.renderOrder = 2;
      scene.add(m);
      bulletDecals.push(m);
      if (bulletDecals.length > 200) { const old = bulletDecals.shift(); if (old) scene.remove(old); }
    }

    // ============ Player ============
    const player = {
      pos: new THREE.Vector3(0, PLAYER_HEIGHT, 0),
      vel: new THREE.Vector3(),
      yaw: 0, pitch: 0,
      onGround: true,
      health: 100, armor: 100,
    };


    // ============ Weapons ============
    let currentWeapon: WeaponKey = "rifle";
    let ammo = WEAPONS[currentWeapon].magazine;
    let reserve = WEAPONS[currentWeapon].reserve;
    let lastShot = 0;
    let reloading = false;
    let reloadStart = 0;
    let reloadEnd = 0;
    let aiming = false;
    let aimT = 0; // 0..1 lerp

    let recoilKick = 0;
    let weaponGroup: THREE.Group | null = null;
    let muzzleFlash: THREE.Mesh | null = null;
    let muzzleLight: THREE.PointLight | null = null;
    let muzzleTime = 0;

    function disposeGroup(g: THREE.Group | THREE.Object3D) {
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
        else if (mat) mat.dispose();
      });
    }

    function buildWeapon(key: WeaponKey): THREE.Group {
      const spec = WEAPONS[key];
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.4, metalness: 0.85 });
      const accentMat = new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.5, metalness: 0.6 });
      const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.95, metalness: 0.05 });
      const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x2a3322, roughness: 0.9 }); // tactical sleeve
      const knuckleMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.6, metalness: 0.2 });

      // Left hand (supports forend) — palm + 4 finger nubs + knuckle plate + sleeve
      const lGroup = new THREE.Group();
      const lPalm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.16), gloveMat);
      lGroup.add(lPalm);
      const lFingers = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.1), gloveMat);
      lFingers.position.set(0, -0.05, -0.1);
      lGroup.add(lFingers);
      const lKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.07), knuckleMat);
      lKnuckle.position.set(0, 0.05, -0.05);
      lGroup.add(lKnuckle);
      const lThumb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.1), gloveMat);
      lThumb.position.set(0.06, 0.02, -0.04);
      lGroup.add(lThumb);
      const lSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.3), sleeveMat);
      lSleeve.position.set(0, -0.01, 0.24);
      lGroup.add(lSleeve);
      lGroup.position.set(-0.18, -0.06, -0.05);
      lGroup.userData.isLeftHand = true;
      lGroup.userData.basePos = lGroup.position.clone();
      // small magazine in left hand (hidden until reload swap)
      const magInHand = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.18, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5, metalness: 0.6 })
      );
      magInHand.position.set(0, -0.15, 0);
      magInHand.visible = false;
      magInHand.userData.isReloadMag = true;
      lGroup.add(magInHand);
      g.add(lGroup);

      // Right hand (trigger hand)
      const rGroup = new THREE.Group();
      const rPalm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.18), gloveMat);
      rGroup.add(rPalm);
      const rKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.08), knuckleMat);
      rKnuckle.position.set(0, 0.055, -0.04);
      rGroup.add(rKnuckle);
      const rThumb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.08), gloveMat);
      rThumb.position.set(-0.06, 0.02, -0.03);
      rGroup.add(rThumb);
      const rIndex = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.09), gloveMat);
      rIndex.position.set(0.025, -0.02, -0.09);
      rGroup.add(rIndex);
      const rSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.3), sleeveMat);
      rSleeve.position.set(0, -0.005, 0.24);
      rGroup.add(rSleeve);
      rGroup.position.set(0.12, -0.09, 0.08);
      g.add(rGroup);

      let barrelTipZ = -0.5;
      if (key === "knife") {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.55), accentMat);
        blade.position.set(0, -0.05, -0.3);
        g.add(blade);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.18), bodyMat);
        handle.position.set(0, -0.05, 0.05);
        g.add(handle);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.025), accentMat);
        guard.position.set(0, -0.05, -0.05);
        g.add(guard);
      } else if (key === "pistol") {
        const slide = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.36), bodyMat);
        slide.position.set(0, 0.0, -0.08);
        g.add(slide);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.28), bodyMat);
        frame.position.set(0, -0.06, -0.04);
        g.add(frame);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 10), accentMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, 0.005, -0.28);
        g.add(barrel);
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.11), bodyMat);
        grip.position.set(0, -0.17, 0.02);
        g.add(grip);
        const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.045, 0.025), accentMat);
        trigger.position.set(0, -0.09, -0.02);
        g.add(trigger);
        const sight = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.02), accentMat);
        sight.position.set(0, 0.055, -0.22);
        g.add(sight);
        barrelTipZ = -0.42;
      } else if (key === "rifle") {
        // M4A4-ish: upper receiver, lower, handguard, barrel, stock, mag, optic
        const upper = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.55), bodyMat);
        upper.position.set(0, -0.03, -0.15);
        g.add(upper);
        const lower = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.07, 0.3), bodyMat);
        lower.position.set(0, -0.1, -0.05);
        g.add(lower);
        const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.32), accentMat);
        handguard.position.set(0, -0.03, -0.42);
        g.add(handguard);
        // rail slots
        for (let i = 0; i < 5; i++) {
          const slot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.005, 0.02), new THREE.MeshStandardMaterial({ color: 0x050505 }));
          slot.position.set(0, -0.071, -0.3 - i * 0.05);
          g.add(slot);
        }
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 12), accentMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, -0.015, -0.72);
        g.add(barrel);
        const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.06, 10), bodyMat);
        muzzleBrake.rotation.x = Math.PI / 2;
        muzzleBrake.position.set(0, -0.015, -0.96);
        g.add(muzzleBrake);
        const stock = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 0.34), bodyMat);
        stock.position.set(0, -0.04, 0.3);
        g.add(stock);
        const buffer = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.18, 8), bodyMat);
        buffer.rotation.x = Math.PI / 2;
        buffer.position.set(0, -0.03, 0.18);
        g.add(buffer);
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.085), accentMat);
        mag.position.set(0, -0.21, -0.08);
        mag.rotation.x = -0.08;
        g.add(mag);
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.08), bodyMat);
        grip.position.set(0, -0.18, 0.04);
        grip.rotation.x = 0.25;
        g.add(grip);
        const optic = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.16), bodyMat);
        optic.position.set(0, 0.055, -0.1);
        g.add(optic);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.025, 12), new THREE.MeshStandardMaterial({ color: 0x111a22, emissive: 0xff2222, emissiveIntensity: 1.2 }));
        lens.position.set(0, 0.055, -0.02);
        lens.rotation.y = Math.PI;
        g.add(lens);
        barrelTipZ = -1.0;
      } else if (key === "sniper") {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 1.0), bodyMat);
        body.position.set(0, -0.04, -0.25);
        g.add(body);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.7, 12), accentMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(0, -0.02, -0.95);
        g.add(barrel);
        const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 10), bodyMat);
        muzzleBrake.rotation.x = Math.PI / 2;
        muzzleBrake.position.set(0, -0.02, -1.32);
        g.add(muzzleBrake);
        const scopeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.42, 16), bodyMat);
        scopeBody.rotation.x = Math.PI / 2;
        scopeBody.position.set(0, 0.08, -0.2);
        g.add(scopeBody);
        const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.08, 16), bodyMat);
        scopeBell.rotation.x = Math.PI / 2;
        scopeBell.position.set(0, 0.08, -0.42);
        g.add(scopeBell);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.05, 16), new THREE.MeshStandardMaterial({ color: 0x081018, emissive: 0x1144aa, emissiveIntensity: 0.6 }));
        lens.position.set(0, 0.08, 0.015);
        lens.rotation.y = Math.PI;
        g.add(lens);
        const stock = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.13, 0.4), bodyMat);
        stock.position.set(0, -0.05, 0.4);
        g.add(stock);
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8), accentMat);
        bolt.position.set(0.07, 0.0, -0.05);
        bolt.rotation.z = Math.PI / 2;
        g.add(bolt);
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.13), accentMat);
        mag.position.set(0, -0.14, -0.1);
        g.add(mag);
        barrelTipZ = -1.36;

      } else if (key === "c4") {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.28), new THREE.MeshStandardMaterial({ color: 0x2a2418, roughness: 0.7 }));
        body.position.set(0, -0.08, -0.1);
        g.add(body);
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff2020, emissiveIntensity: 2 }));
        led.position.set(0.07, -0.02, -0.1);
        g.add(led);
        const wires = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.15, 6), new THREE.MeshStandardMaterial({ color: 0xff8800 }));
        wires.position.set(-0.05, -0.02, -0.05);
        wires.rotation.z = 1;
        g.add(wires);
        barrelTipZ = -0.2;
      }

      // muzzle flash (orange cone)
      const mfMat = new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false });
      const mf = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.45, 10, 1, true), mfMat);
      mf.rotation.x = -Math.PI / 2;
      mf.position.set(0, -0.02, barrelTipZ - 0.2);
      mf.renderOrder = 1000;
      g.add(mf);
      muzzleFlash = mf;

      const ml = new THREE.PointLight(0xffaa55, 0, 12, 2);
      ml.position.set(0, -0.02, barrelTipZ - 0.2);
      g.add(ml);
      muzzleLight = ml;

      g.position.set(0.3, -0.3, -0.6);
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = false;
          m.renderOrder = 999;
          const mm = m.material as THREE.MeshStandardMaterial;
          if (mm && "depthTest" in mm) mm.depthTest = true;
        }
      });
      return g;
    }

    function switchWeapon(key: WeaponKey) {
      if (weaponGroup) { camera.remove(weaponGroup); disposeGroup(weaponGroup); }
      currentWeapon = key;
      const spec = WEAPONS[key];
      ammo = spec.magazine === 999 ? 999 : spec.magazine;
      reserve = spec.reserve;
      reloading = false;
      weaponGroup = buildWeapon(key);
      camera.add(weaponGroup);
      updateHud();
    }

    scene.add(camera);
    switchWeapon("rifle");

    // ============ Enemies ============
    const enemies: Enemy[] = [];

    function buildEnemyRifle(): THREE.Group {
      const g = new THREE.Group();
      const dark = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.4, metalness: 0.7 });
      const accent = new THREE.MeshStandardMaterial({ color: 0x4a3a25, roughness: 0.6 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.7), dark);
      g.add(body);
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.4), accent);
      barrel.position.z = -0.5;
      g.add(barrel);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.08), accent);
      mag.position.y = -0.13;
      mag.position.z = 0.05;
      g.add(mag);
      // muzzle flash
      const mfMat = new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const mf = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.55, 8, 1, true), mfMat);
      mf.rotation.x = -Math.PI / 2;
      mf.position.set(0, 0, -0.95);
      mf.userData.isMuzzle = true;
      g.add(mf);
      return g;
    }

    function spawnEnemy(): Enemy {
      const group = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2a3a22, roughness: 0.85, metalness: 0.1 });
      const headMat = new THREE.MeshStandardMaterial({ color: 0xd4a87a, roughness: 0.6 });
      const helmetMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5, metalness: 0.4 });
      const limbMat = new THREE.MeshStandardMaterial({ color: 0x1a2218, roughness: 0.85 });

      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.0, 4, 12), bodyMat);
      body.position.y = 0.9;
      body.castShadow = true;
      group.add(body);
      // chest armor accent
      const vest = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.18), helmetMat);
      vest.position.set(0, 1.1, 0.25);
      group.add(vest);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), headMat);
      head.position.y = 1.75;
      head.castShadow = true;
      group.add(head);
      // face: eyes + brow + mouth (CS bot style)
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.2 });
      const sclMat = new THREE.MeshStandardMaterial({ color: 0xf0e8d8, roughness: 0.4 });
      const eyeWhiteL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), sclMat);
      eyeWhiteL.position.set(-0.08, 1.78, 0.19);
      group.add(eyeWhiteL);
      const eyeWhiteR = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), sclMat);
      eyeWhiteR.position.set(0.08, 1.78, 0.19);
      group.add(eyeWhiteR);
      const pupilL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
      pupilL.position.set(-0.08, 1.78, 0.215);
      group.add(pupilL);
      const pupilR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
      pupilR.position.set(0.08, 1.78, 0.215);
      group.add(pupilR);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.04), new THREE.MeshStandardMaterial({ color: 0x2a1a10 }));
      brow.position.set(0, 1.82, 0.205);
      group.add(brow);
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.015, 0.02), new THREE.MeshStandardMaterial({ color: 0x401818 }));
      mouth.position.set(0, 1.69, 0.215);
      group.add(mouth);
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), helmetMat);
      helmet.position.y = 1.8;
      group.add(helmet);
      const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.18), limbMat);
      lLeg.geometry.translate(0, -0.35, 0); // pivot at hip
      lLeg.position.set(-0.15, 0.7, 0);
      group.add(lLeg);
      const rLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.18), limbMat);
      rLeg.geometry.translate(0, -0.35, 0);
      rLeg.position.set(0.15, 0.7, 0);
      group.add(rLeg);

      // arm + rifle
      const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.16), limbMat);
      rArm.position.set(0.32, 1.2, 0.2);
      rArm.rotation.x = -0.5;
      group.add(rArm);
      const rifle = buildEnemyRifle();
      rifle.position.set(0.3, 1.05, 0.55);
      group.add(rifle);
      const muzzle = rifle.children.find((c) => (c as THREE.Mesh).userData.isMuzzle) as THREE.Mesh;

      // place
      let px = 0, pz = 0;
      for (let i = 0; i < 40; i++) {
        px = (Math.random() - 0.5) * (MAP_HALF * 1.7);
        pz = (Math.random() - 0.5) * (MAP_HALF * 1.7);
        if (Math.hypot(px - player.pos.x, pz - player.pos.z) > 35 && !pointInObstacle(px, pz)) break;
      }
      group.position.set(px, 0, pz);
      scene.add(group);

      const idx = enemies.length;
      body.userData.enemyIndex = idx; body.userData.isEnemy = true;
      head.userData.enemyIndex = idx; head.userData.isEnemy = true; head.userData.isHead = true;

      return {
        group, hitMesh: body, headMesh: head, bodyMat, headMat,
        origBodyColor: 0x2a3a22, origHeadColor: 0xd4a87a,
        muzzle, muzzleTime: 0,
        health: 100, alive: true, dyingTime: 0,
        flashTime: 0, fireCooldown: 1 + Math.random() * 2,
        target: new THREE.Vector3(px, 0, pz), retargetTime: 0,
        lLeg, rLeg, rArm, walkPhase: Math.random() * Math.PI * 2, moving: false,
      };
    }

    function pointInObstacle(x: number, z: number) {
      for (const o of obstacles) {
        if (x > o.min.x - 0.5 && x < o.max.x + 0.5 && z > o.min.z - 0.5 && z < o.max.z + 0.5) return true;
      }
      return false;
    }

    for (let i = 0; i < enemyCount; i++) enemies.push(spawnEnemy());

    // ============ Particles / Tracers / Decals / Knives / Bombs ============
    const bloodParticles: BloodParticle[] = [];
    const tracers: Tracer[] = [];
    const thrownKnives: ThrownKnife[] = [];
    const bombs: Bomb[] = [];
    const decals: THREE.Mesh[] = [];

    function spawnBlood(point: THREE.Vector3, count = 18) {
      for (let i = 0; i < count; i++) {
        const geo = new THREE.SphereGeometry(0.05 + Math.random() * 0.05, 6, 6);
        const mat = new THREE.MeshBasicMaterial({ color: 0xb40606 });
        const m = new THREE.Mesh(geo, mat);
        m.position.copy(point);
        const v = new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          Math.random() * 4 + 1,
          (Math.random() - 0.5) * 6,
        );
        scene.add(m);
        bloodParticles.push({ mesh: m, velocity: v, life: 0.9 });
      }
    }

    function spawnBloodDecal(point: THREE.Vector3, scale = 1) {
      const size = (0.7 + Math.random() * 0.9) * scale;
      const mat = new THREE.MeshBasicMaterial({ map: bloodDecalTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.random() * Math.PI * 2;
      m.position.set(point.x, 0.02 + Math.random() * 0.005, point.z);
      m.renderOrder = 1;
      scene.add(m);
      decals.push(m);
      // cap decals to prevent runaway accumulation (keeps perf, persistent until cap)
      if (decals.length > 300) {
        const old = decals.shift();
        if (old) {
          scene.remove(old);
          old.geometry.dispose();
          (old.material as THREE.Material).dispose();
        }
      }
    }

    function spawnTracer(from: THREE.Vector3, to: THREE.Vector3, color = 0xffe6a0) {
      const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
      const line = new THREE.Line(geo, mat);
      scene.add(line);
      tracers.push({ line, life: 0.08 });
    }

    function throwKnife() {
      const g = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.55), new THREE.MeshStandardMaterial({ color: 0xcfcfcf, metalness: 0.9, roughness: 0.3 }));
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.18), new THREE.MeshStandardMaterial({ color: 0x2a2a2a }));
      handle.position.z = 0.32;
      g.add(blade); g.add(handle);
      // origin: a bit in front of camera
      const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, "YXZ"));
      g.position.copy(player.pos).add(forward.clone().multiplyScalar(0.8));
      g.position.y -= 0.1;
      g.lookAt(g.position.clone().add(forward));
      scene.add(g);
      thrownKnives.push({ mesh: g, velocity: forward.multiplyScalar(38), life: 2.0 });
    }

    function plantBomb() {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.4), new THREE.MeshStandardMaterial({ color: 0x2a2418, roughness: 0.7 }));
      body.position.y = 0.15;
      body.castShadow = true;
      g.add(body);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), new THREE.MeshStandardMaterial({ color: 0xff1010, emissive: 0xff1010, emissiveIntensity: 3 }));
      led.position.set(0.15, 0.3, 0);
      g.add(led);
      // place at player feet
      g.position.set(player.pos.x, 0, player.pos.z);
      scene.add(g);
      const light = new THREE.PointLight(0xff1010, 3, 12, 2);
      light.position.set(0, 1, 0);
      g.add(light);
      bombs.push({ group: g, light, timer: 8, beepAt: 0.95 });
      pushKill("BOMB PLANTED");
    }

    function explodeBomb(b: Bomb) {
      const pos = b.group.position.clone();
      // big particle burst
      for (let i = 0; i < 80; i++) {
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(0.1 + Math.random() * 0.2, 6, 6),
          new THREE.MeshBasicMaterial({ color: Math.random() > 0.5 ? 0xff8822 : 0xffdd44 })
        );
        m.position.copy(pos).y += 0.5;
        const v = new THREE.Vector3((Math.random() - 0.5) * 18, Math.random() * 14, (Math.random() - 0.5) * 18);
        scene.add(m);
        bloodParticles.push({ mesh: m, velocity: v, life: 1.5 });
      }
      // damage enemies
      enemies.forEach((en) => {
        if (!en.alive) return;
        const d = en.group.position.distanceTo(pos);
        if (d < 14) {
          en.health -= (14 - d) * 18;
          if (en.health <= 0) {
            en.alive = false;
            en.dyingTime = 0.4;
            spawnBlood(en.group.position.clone().setY(1), 30);
            spawnBloodDecal(en.group.position.clone().setY(0), 1.5);
            pushKill(`YOU [C4] BOT`);
            setHud((h) => ({ ...h, kills: h.kills + 1 }));
          }
        }
      });
      // damage player if close
      const dp = player.pos.distanceTo(pos);
      if (dp < 12) {
        const dmg = (12 - dp) * 12;
        player.health -= dmg;
        sfxHurt();
        if (player.health <= 0) { player.health = 0; setDefeated(true); }
      }

      // remove
      scene.remove(b.group);
      disposeGroup(b.group);
    }

    // ============ Collisions ============
    function resolveCollision(next: THREE.Vector3) {
      const r = PLAYER_RADIUS;
      const feet = next.y - PLAYER_HEIGHT;
      const head = next.y + 0.2;
      for (const o of obstacles) {
        // skip if player is above this obstacle (standing on it)
        if (feet >= o.max.y - 0.05) continue;
        if (head <= o.min.y) continue;
        const cx = Math.max(o.min.x, Math.min(next.x, o.max.x));
        const cz = Math.max(o.min.z, Math.min(next.z, o.max.z));
        const dx = next.x - cx;
        const dz = next.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          const d = Math.sqrt(d2) || 0.0001;
          next.x += (dx / d) * (r - d);
          next.z += (dz / d) * (r - d);
        }
      }
      next.x = Math.max(-MAP_HALF + 1, Math.min(MAP_HALF - 1, next.x));
      next.z = Math.max(-MAP_HALF + 1, Math.min(MAP_HALF - 1, next.z));
    }

    // Returns the highest obstacle-top under the player's XZ footprint, or 0 (ground).
    function groundHeightAt(x: number, z: number): number {
      const r = PLAYER_RADIUS;
      let best = 0;
      for (const o of obstacles) {
        if (x + r < o.min.x || x - r > o.max.x) continue;
        if (z + r < o.min.z || z - r > o.max.z) continue;
        if (o.max.y > best && o.max.y < 6) best = o.max.y; // only step onto things <= 6m tall
      }
      return best;
    }


    // ============ Drivable Military Vehicles ============
    const vehicles: Vehicle[] = [];
    let inVehicle = -1; // index, -1 = on foot
    let engineGain: GainNode | null = null;
    let engineOsc: OscillatorNode | null = null;
    let engineNoise: AudioBufferSourceNode | null = null;
    function startEngineSound() {
      if (!audioCtx || !masterGain) return;
      if (engineOsc) return;
      engineGain = audioCtx.createGain();
      engineGain.gain.value = 0.0;
      engineGain.connect(masterGain);
      engineOsc = audioCtx.createOscillator();
      engineOsc.type = "sawtooth";
      engineOsc.frequency.value = 60;
      const lp = audioCtx.createBiquadFilter();
      lp.type = "lowpass"; lp.frequency.value = 600;
      engineOsc.connect(lp).connect(engineGain);
      engineOsc.start();
      // rumble noise
      const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 2, audioCtx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.5;
      engineNoise = audioCtx.createBufferSource();
      engineNoise.buffer = buf; engineNoise.loop = true;
      const ng = audioCtx.createGain(); ng.gain.value = 0.12;
      engineNoise.connect(ng).connect(engineGain);
      engineNoise.start();
    }
    function stopEngineSound() {
      if (engineOsc) { try { engineOsc.stop(); } catch { /* noop */ } engineOsc.disconnect(); engineOsc = null; }
      if (engineNoise) { try { engineNoise.stop(); } catch { /* noop */ } engineNoise.disconnect(); engineNoise = null; }
      if (engineGain) { engineGain.disconnect(); engineGain = null; }
    }

    function buildVehicle(variant: 0 | 1): Vehicle {
      const g = new THREE.Group();
      // Humvee-ish color schemes: 0 desert tan, 1 olive drab
      const baseCol = variant === 0 ? 0x9c8a5c : 0x4a5036;
      const stripeCol = variant === 0 ? 0x5c4a2c : 0x2a3018;
      const bodyMat = new THREE.MeshStandardMaterial({ color: baseCol, roughness: 0.75, metalness: 0.35 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a18, roughness: 0.9, metalness: 0.1 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2a3a, roughness: 0.15, metalness: 0.9, emissive: 0x0a1418, emissiveIntensity: 0.2 });
      const tireMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.95 });
      const camoMat = new THREE.MeshStandardMaterial({ color: stripeCol, roughness: 0.85 });
      // chassis
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 4.8), darkMat);
      chassis.position.y = 0.55; chassis.castShadow = true;
      g.add(chassis);
      // main hull
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.0, 4.4), bodyMat);
      hull.position.y = 1.1; hull.castShadow = true;
      g.add(hull);
      // hood
      const hood = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 1.6), bodyMat);
      hood.position.set(0, 1.0, -1.6);
      g.add(hood);
      // cabin roof
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 2.4), bodyMat);
      roof.position.set(0, 1.95, 0.2); roof.castShadow = true;
      g.add(roof);
      // camo stripes
      const stripe1 = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.15, 1.2), camoMat);
      stripe1.position.set(0, 1.35, 0.4);
      g.add(stripe1);
      const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.1, 0.6), camoMat);
      stripe2.position.set(0, 0.95, -0.8);
      g.add(stripe2);
      // windshield
      const wind = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.7, 0.08), glassMat);
      wind.position.set(0, 2.1, -1.0); wind.rotation.x = -0.3;
      g.add(wind);
      // side windows
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 1.2), glassMat);
        w.position.set(s * 1.13, 2.05, 0.4);
        g.add(w);
      }
      // bumper + grille
      const grille = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 0.15), darkMat);
      grille.position.set(0, 1.05, -2.4);
      g.add(grille);
      for (let i = 0; i < 5; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 0.16), new THREE.MeshStandardMaterial({ color: 0x222222 }));
        bar.position.set(0, 0.8 + i * 0.12, -2.41);
        g.add(bar);
      }
      // headlights
      for (const s of [-1, 1]) {
        const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 14), new THREE.MeshStandardMaterial({ color: 0xfff8d0, emissive: 0xfff0a0, emissiveIntensity: 1.4 }));
        hl.rotation.x = Math.PI / 2;
        hl.position.set(s * 0.85, 1.0, -2.45);
        g.add(hl);
      }
      // brake lights (small red rect)
      const brakeMat = new THREE.MeshStandardMaterial({ color: 0x440000, emissive: 0x110000, emissiveIntensity: 0 });
      const brakeL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.08), brakeMat);
      brakeL.position.set(-0.85, 1.25, 2.41);
      g.add(brakeL);
      const brakeR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.08), brakeMat.clone());
      brakeR.position.set(0.85, 1.25, 2.41);
      g.add(brakeR);
      // mounted gun / turret (visual)
      const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.4, 12), darkMat);
      turret.position.set(0, 2.55, 0.3);
      g.add(turret);
      const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 10), darkMat);
      gunBarrel.rotation.x = Math.PI / 2;
      gunBarrel.position.set(0, 2.75, -0.6);
      g.add(gunBarrel);
      // wheels
      const wheels: THREE.Mesh[] = [];
      const wheelPos: [number, number][] = [[-1.15, -1.6], [1.15, -1.6], [-1.15, 1.6], [1.15, 1.6]];
      for (const [wx, wz] of wheelPos) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 16), tireMat);
        wh.rotation.z = Math.PI / 2;
        wh.position.set(wx, 0.55, wz);
        wh.castShadow = true;
        g.add(wh);
        wheels.push(wh);
      }
      // headlight spotlights
      const headL = new THREE.SpotLight(0xfff0c0, 0, 80, Math.PI / 7, 0.4, 1.2);
      headL.position.set(-0.85, 1.0, -2.5);
      headL.target.position.set(-0.85, 0.5, -20);
      g.add(headL); g.add(headL.target);
      const headR = new THREE.SpotLight(0xfff0c0, 0, 80, Math.PI / 7, 0.4, 1.2);
      headR.position.set(0.85, 1.0, -2.5);
      headR.target.position.set(0.85, 0.5, -20);
      g.add(headR); g.add(headR.target);
      scene.add(g);
      return {
        group: g, pos: new THREE.Vector3(), yaw: 0, speed: 0, steer: 0,
        wheels, brakeL, brakeR, headL, headR, drifting: false, braking: false, aabbHalf: 2.6,
      };
    }

    // Spawn 2 vehicles near player spawn
    {
      const v1 = buildVehicle(0);
      v1.pos.set(14, 0, -8); v1.yaw = -0.4;
      v1.group.position.copy(v1.pos); v1.group.rotation.y = v1.yaw;
      vehicles.push(v1);
      const v2 = buildVehicle(1);
      v2.pos.set(-16, 0, -6); v2.yaw = 0.6;
      v2.group.position.copy(v2.pos); v2.group.rotation.y = v2.yaw;
      vehicles.push(v2);
    }

    function tryEnterExitVehicle() {
      ensureAudio();
      if (inVehicle >= 0) {
        // exit
        const v = vehicles[inVehicle];
        const side = new THREE.Vector3(Math.cos(v.yaw), 0, -Math.sin(v.yaw)).multiplyScalar(2.2);
        player.pos.set(v.pos.x + side.x, PLAYER_HEIGHT, v.pos.z + side.z);
        player.vel.set(0, 0, 0);
        inVehicle = -1;
        stopEngineSound();
        playNoise(0.12, 800, 1, 0.25, "lowpass");
        return;
      }
      // find nearest vehicle within 4m
      let best = -1, bd = 4;
      for (let i = 0; i < vehicles.length; i++) {
        const d = vehicles[i].pos.distanceTo(player.pos);
        if (d < bd) { bd = d; best = i; }
      }
      if (best >= 0) {
        inVehicle = best;
        startEngineSound();
        playNoise(0.18, 600, 1, 0.3, "lowpass");
      }
    }




    // ============ Hand grenades ============
    const grenades: Grenade[] = [];
    const smokeClouds: SmokeCloud[] = [];
    let heCount = 2, smokeCount = 2, flashCount = 2;

    function buildGrenadeMesh(type: GrenadeType): THREE.Group {
      const g = new THREE.Group();
      let bodyCol = 0x2d3a22, ringCol = 0x1a2515;
      if (type === "smoke") { bodyCol = 0x3a3a3a; ringCol = 0x222222; }
      if (type === "flash") { bodyCol = 0xb0b0b0; ringCol = 0x555555; }
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 12, 10),
        new THREE.MeshStandardMaterial({ color: bodyCol, roughness: 0.6, metalness: 0.4 })
      );
      g.add(body);
      // colored marker stripe
      const stripeCol = type === "smoke" ? 0x4488ff : type === "flash" ? 0xffffff : 0xff3333;
      const stripe = new THREE.Mesh(
        new THREE.TorusGeometry(0.121, 0.012, 8, 24),
        new THREE.MeshStandardMaterial({ color: stripeCol, emissive: stripeCol, emissiveIntensity: 0.35 })
      );
      stripe.rotation.x = Math.PI / 2;
      g.add(stripe);
      if (type === "he") {
        for (let i = -2; i <= 2; i++) {
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.115, 0.012, 6, 16),
            new THREE.MeshStandardMaterial({ color: ringCol, roughness: 0.6 })
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = i * 0.04;
          g.add(ring);
        }
      }
      const top = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.05, 0.08, 8),
        new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.8, roughness: 0.3 })
      );
      top.position.y = 0.14;
      g.add(top);
      const lever = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.02, 0.04),
        new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.7 })
      );
      lever.position.set(0.06, 0.13, 0);
      g.add(lever);
      return g;
    }

    function throwGrenade(type: GrenadeType) {
      if (type === "he" && heCount <= 0) return;
      if (type === "smoke" && smokeCount <= 0) return;
      if (type === "flash" && flashCount <= 0) return;
      if (type === "he") heCount--;
      else if (type === "smoke") smokeCount--;
      else flashCount--;
      setHud((h) => ({ ...h, grenades: heCount, smokes: smokeCount, flashes: flashCount }));
      const g = buildGrenadeMesh(type);
      const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, "YXZ"));
      g.position.copy(player.pos).add(forward.clone().multiplyScalar(0.6));
      g.position.y -= 0.2;
      scene.add(g);
      const vel = forward.clone().multiplyScalar(22);
      vel.y += 4.5;
      // tiny throw "pin pull" tick
      playTone(900, 0.04, 0.25, "square");
      // landing-impact predicted marker — a red ring on the ground
      const markerMat = new THREE.MeshBasicMaterial({ color: type === "smoke" ? 0x66bbff : type === "flash" ? 0xffffff : 0xff3322, transparent: true, opacity: 0.7, depthWrite: false });
      const marker = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.55, 24), markerMat);
      marker.rotation.x = -Math.PI / 2;
      marker.renderOrder = 5;
      scene.add(marker);
      grenades.push({ mesh: g, velocity: vel, timer: type === "flash" ? 1.8 : type === "smoke" ? 1.5 : 2.6, type, marker });
    }

    function spawnSmokeCloud(pos: THREE.Vector3) {
      // a few overlapping white/grey spheres that grow and persist
      for (let i = 0; i < 16; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xdfe2e6, transparent: true, opacity: 0.55, depthWrite: false,
        });
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.6 + Math.random() * 0.4, 10, 10), mat);
        m.position.copy(pos).add(new THREE.Vector3(
          (Math.random() - 0.5) * 2.5,
          0.5 + Math.random() * 1.5,
          (Math.random() - 0.5) * 2.5,
        ));
        scene.add(m);
        smokeClouds.push({ mesh: m, life: 12, maxLife: 12 });
      }
    }

    function explodeGrenade(gr: Grenade) {
      const pos = gr.mesh.position.clone();
      if (gr.type === "he") {
        // shrapnel burst
        for (let i = 0; i < 70; i++) {
          const m = new THREE.Mesh(
            new THREE.SphereGeometry(0.08 + Math.random() * 0.18, 6, 6),
            new THREE.MeshBasicMaterial({ color: Math.random() > 0.5 ? 0xff9933 : 0xffdd44 })
          );
          m.position.copy(pos);
          const v = new THREE.Vector3((Math.random() - 0.5) * 18, Math.random() * 14, (Math.random() - 0.5) * 18);
          scene.add(m);
          bloodParticles.push({ mesh: m, velocity: v, life: 1.3 });
        }
        // flash light burst
        const fl = new THREE.PointLight(0xffaa44, 12, 22, 2);
        fl.position.copy(pos);
        scene.add(fl);
        setTimeout(() => { scene.remove(fl); }, 140);
        // realistic boom sound (deep punch + crackle tail)
        playNoise(0.6, 200, 1.2, 1.0, "lowpass");
        playTone(60, 0.6, 0.7, "sine", 30);
        playTone(110, 0.25, 0.45, "square", 50);
        // damage
        enemies.forEach((en) => {
          if (!en.alive) return;
          const d = en.group.position.distanceTo(pos);
          if (d < 9) {
            en.health -= (9 - d) * 22;
            if (en.health <= 0) {
              en.alive = false; en.dyingTime = 0.4;
              spawnBlood(en.group.position.clone().setY(1), 30);
              spawnBloodDecal(en.group.position.clone().setY(0), 1.4);
              pushKill(`YOU [HE] BOT`);
              setHud((h) => ({ ...h, kills: h.kills + 1 }));
            }
          }
        });
        const dp = player.pos.distanceTo(pos);
        if (dp < 8) {
          player.health -= (8 - dp) * 14;
          sfxHurt();
          if (player.health <= 0) { player.health = 0; setDefeated(true); }
        }
      } else if (gr.type === "smoke") {
        // pop + sustained hiss
        playNoise(0.15, 1500, 2, 0.4, "highpass");
        playNoise(2.5, 600, 1, 0.18, "bandpass");
        spawnSmokeCloud(pos);
      } else if (gr.type === "flash") {
        // bright pop sound
        playNoise(0.25, 4000, 3, 1.0, "highpass");
        playTone(2200, 0.12, 0.4, "square");
        // big white flash light
        const fl = new THREE.PointLight(0xffffff, 25, 40, 2);
        fl.position.copy(pos);
        scene.add(fl);
        setTimeout(() => { scene.remove(fl); }, 200);
        // blind effect (white overlay) based on line-of-sight and distance
        const toPlayer = new THREE.Vector3().subVectors(player.pos, pos);
        const dist = toPlayer.length();
        if (dist < 25) {
          // facing factor: 1 if looking right at it
          const camFwd = new THREE.Vector3(); camera.getWorldDirection(camFwd);
          const facing = Math.max(0, -toPlayer.clone().normalize().dot(camFwd));
          const blind = Math.min(1, (1 - dist / 25) * (0.4 + 0.6 * facing));
          setHud((h) => ({ ...h, flashWhite: Math.max(h.flashWhite, blind) }));
        }
      }
      scene.remove(gr.mesh);
      disposeGroup(gr.mesh);
    }



    // ============ Input ============
    const keys: Record<string, boolean> = {};
    let mouseDown = false;
    let plantHold = 0; // seconds left-click held with c4


    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.code === "Digit1") switchWeapon("knife");
      else if (e.code === "Digit2") switchWeapon("pistol");
      else if (e.code === "Digit3") switchWeapon("rifle");
      else if (e.code === "Digit4") switchWeapon("sniper");
      else if (e.code === "Digit5") switchWeapon("c4");
      else if (e.code === "Digit6") throwGrenade("he");
      else if (e.code === "Digit7") throwGrenade("smoke");
      else if (e.code === "Digit8") throwGrenade("flash");
      else if (e.code === "KeyR") tryReload();
      else if (e.code === "KeyF") tryEnterExitVehicle();
      else if (e.code === "Space") {
        ensureAudio();
        if (inVehicle < 0 && player.onGround) { player.vel.y = 6.8; player.onGround = false; sfxJump(); }
      }
      else if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
        if (currentWeapon === "rifle" || currentWeapon === "sniper") aiming = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") aiming = false;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0) { ensureAudio(); mouseDown = true; tryShoot(); }
      else if (e.button === 2) {
        // right-click: knife throw
        if (currentWeapon === "knife") throwKnife();
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        mouseDown = false;
        plantHold = 0;
        setHud((h) => ({ ...h, planting: 0 }));
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== renderer.domElement) return;
      player.yaw -= e.movementX * 0.0022;
      player.pitch -= e.movementY * 0.0022;
      player.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, player.pitch));
    };
    const onCanvasClick = () => { renderer.domElement.requestPointerLock(); };
    const onContext = (e: Event) => e.preventDefault();
    const onResize = () => {
      const w = container.clientWidth, h = container.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("resize", onResize);
    renderer.domElement.addEventListener("click", onCanvasClick);
    renderer.domElement.addEventListener("contextmenu", onContext);

    // ============ Shoot / Reload ============
    const raycaster = new THREE.Raycaster();
    raycaster.far = 600;

    function tryReload() {
      const spec = WEAPONS[currentWeapon];
      if (spec.magazine === 999 || currentWeapon === "c4") return;
      if (reloading) return;
      if (ammo >= spec.magazine || reserve <= 0) return;
      reloading = true;
      reloadStart = performance.now() / 1000;
      reloadEnd = reloadStart + spec.reloadTime;
      sfxReload(currentWeapon);


    }

    function pushKill(text: string) {
      const id = ++killIdRef.current;
      setKillFeed((prev) => [...prev, { id, text }].slice(-6));
      setTimeout(() => setKillFeed((prev) => prev.filter((k) => k.id !== id)), 4500);
    }

    function flashMuzzle() {
      muzzleTime = 0.06;
      if (muzzleFlash) {
        (muzzleFlash.material as THREE.MeshBasicMaterial).opacity = 1;
        muzzleFlash.scale.set(0.8 + Math.random() * 0.5, 0.8 + Math.random() * 0.5, 0.8 + Math.random() * 0.6);
      }
      if (muzzleLight) muzzleLight.intensity = 4;
    }

    function tryShoot() {
      const now = performance.now() / 1000;
      const spec = WEAPONS[currentWeapon];
      if (currentWeapon === "c4") return; // c4 uses hold-to-plant
      if (reloading) return;
      if (now - lastShot < spec.fireRate) return;
      if (spec.magazine !== 999 && ammo <= 0) { tryReload(); return; }
      lastShot = now;
      if (spec.magazine !== 999) ammo -= 1;
      recoilKick = spec.recoil;
      // CS-style spray: strong vertical kick + small alternating horizontal
      player.pitch += spec.recoil * 0.45;
      player.yaw += (Math.random() - 0.5) * spec.recoil * 0.35;
      if (currentWeapon !== "knife") flashMuzzle();
      sfxShoot(currentWeapon);


      // realistic spread: less when ADS, more during rapid fire / hipfire / movement
      const isAds = aimT > 0.6 && (currentWeapon === "rifle" || currentWeapon === "sniper");
      const moving01 = (Math.abs(player.vel.x) + Math.abs(player.vel.z)) > 0.5 ? 1 : 0;
      let spread = isAds ? 0.0015 : 0.018;
      if (currentWeapon === "sniper" && !isAds) spread = 0.06;
      if (currentWeapon === "knife") spread = 0;
      spread += moving01 * 0.012 + recoilKick * 0.25;
      const sx = (Math.random() - 0.5) * spread;
      const sy = (Math.random() - 0.5) * spread;
      raycaster.setFromCamera(new THREE.Vector2(sx, sy), camera);
      const targets: THREE.Object3D[] = [];
      enemies.forEach((en) => { if (en.alive) { targets.push(en.hitMesh); targets.push(en.headMesh); } });

      const worldHit = raycaster.intersectObjects(scene.children, true).find((h) => {
        let p: THREE.Object3D | null = h.object;
        while (p) { if (p === weaponGroup) return false; p = p.parent; }
        return true;
      });
      const enemyHits = raycaster.intersectObjects(targets, false);

      // tracer
      if (currentWeapon !== "knife") {
        const dirV = new THREE.Vector3();
        camera.getWorldDirection(dirV);
        const origin = player.pos.clone().add(new THREE.Vector3(0.2, -0.1, 0));
        const end = origin.clone().add(dirV.multiplyScalar(worldHit?.distance ?? 200));
        spawnTracer(origin, end, 0xfff0a0);
      }

      if (enemyHits.length > 0) {
        const hit = enemyHits[0];
        if (!worldHit || worldHit.distance >= hit.distance - 0.01 || (worldHit.object as THREE.Mesh).userData.isEnemy) {
          const idx = hit.object.userData.enemyIndex as number;
          const en = enemies[idx];
          if (en && en.alive) {
            const isHead = !!hit.object.userData.isHead;
            const dmg = spec.damage * (isHead ? 2.2 : 1);
            en.health -= dmg;
            en.flashTime = 0.12;
            en.bodyMat.color.setHex(0xffffff);
            en.headMat.color.setHex(0xffffff);
            spawnBlood(hit.point, 18);
            spawnBloodDecal(en.group.position.clone(), 0.8);
            if (en.health <= 0) {
              en.alive = false;
              en.dyingTime = 0.4;
              spawnBlood(hit.point, 30);
              spawnBloodDecal(en.group.position.clone(), 1.4);
              pushKill(`YOU [${spec.name}${isHead ? " HS" : ""}] BOT`);
              setHud((h) => ({ ...h, kills: h.kills + 1 }));
            }
          }
        }
      } else if (worldHit && currentWeapon !== "knife") {
        // bullet impact on world geometry — leave a hole + sound
        const n = worldHit.face ? worldHit.face.normal.clone().transformDirection(worldHit.object.matrixWorld).normalize() : new THREE.Vector3(0, 1, 0);
        spawnBulletDecal(worldHit.point, n);
        sfxImpact();
      }
      updateHud();
    }


    function updateHud() {
      setHud((h) => ({
        ...h,
        health: Math.max(0, Math.round(player.health)),
        armor: Math.max(0, Math.round(player.armor)),
        weapon: WEAPONS[currentWeapon].name,
        ammo: WEAPONS[currentWeapon].magazine === 999 ? 0 : ammo,
        reserve,
        alive: enemies.filter((e) => e.alive).length,
      }));
    }

    // ============ Loop ============
    const clock = new THREE.Clock();
    let frameId = 0;
    let stopped = false;
    let stepTimer = 0;


    function loop() {
      if (stopped) return;
      frameId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, clock.getDelta());
      const now = performance.now() / 1000;

      // reload
      if (reloading && now >= reloadEnd) {
        const spec = WEAPONS[currentWeapon];
        const need = spec.magazine - ammo;
        const give = Math.min(need, reserve);
        ammo += give;
        reserve -= give;
        reloading = false;
        updateHud();
      }

      // ===== VEHICLE DRIVING =====
      if (inVehicle >= 0) {
        const v = vehicles[inVehicle];
        // controls
        const throttle = (keys["KeyW"] ? 1 : 0) - (keys["KeyS"] ? 1 : 0);
        const steerInput = (keys["KeyA"] ? 1 : 0) - (keys["KeyD"] ? 1 : 0);
        v.braking = keys["KeyS"] === true && v.speed > 0.2;
        v.drifting = keys["Space"] === true && Math.abs(v.speed) > 4;
        // accel / brake
        const maxFwd = 28, maxRev = -10;
        const accel = throttle > 0 ? 14 : throttle < 0 ? -16 : 0;
        v.speed += accel * dt;
        // drag
        const drag = v.braking ? 12 : 1.5;
        v.speed -= Math.sign(v.speed) * drag * dt;
        v.speed = Math.max(maxRev, Math.min(maxFwd, v.speed));
        // steering — only when moving
        const steerRate = v.drifting ? 2.6 : 1.6;
        const speedFactor = Math.min(1, Math.abs(v.speed) / 6);
        v.steer = steerInput * 0.5;
        v.yaw += steerInput * steerRate * dt * speedFactor * Math.sign(v.speed || 1);
        // drift slide: add lateral velocity component
        const fwdDir = new THREE.Vector3(-Math.sin(v.yaw), 0, -Math.cos(v.yaw));
        const sideDir = new THREE.Vector3(Math.cos(v.yaw), 0, -Math.sin(v.yaw));
        const driftSlide = v.drifting ? steerInput * 0.4 : 0;
        const dx = fwdDir.x * v.speed * dt + sideDir.x * driftSlide * Math.abs(v.speed) * dt;
        const dz = fwdDir.z * v.speed * dt + sideDir.z * driftSlide * Math.abs(v.speed) * dt;
        // collision against obstacles (simple sphere)
        const nx = v.pos.x + dx, nz = v.pos.z + dz;
        let blocked = false;
        for (const o of obstacles) {
          if (nx + v.aabbHalf > o.min.x && nx - v.aabbHalf < o.max.x &&
              nz + v.aabbHalf > o.min.z && nz - v.aabbHalf < o.max.z && o.max.y > 0.3) { blocked = true; break; }
        }
        if (!blocked && Math.abs(nx) < MAP_HALF - 3 && Math.abs(nz) < MAP_HALF - 3) {
          v.pos.x = nx; v.pos.z = nz;
        } else {
          v.speed *= -0.3;
          playNoise(0.15, 400, 1, 0.5, "lowpass");
        }
        v.group.position.set(v.pos.x, v.pos.y, v.pos.z);
        v.group.rotation.y = v.yaw;
        // wheel spin + steering
        const wheelSpin = v.speed * dt * 2.2;
        v.wheels.forEach((w, i) => {
          w.rotation.x += wheelSpin;
          if (i >= 2) w.rotation.y = 0; // rear
          else w.rotation.y = v.steer; // front
        });
        // brake lights
        const brakeOn = v.braking || (throttle === 0 && Math.abs(v.speed) > 0.5);
        [v.brakeL, v.brakeR].forEach((bl) => {
          const m = bl.material as THREE.MeshStandardMaterial;
          m.emissive.setHex(brakeOn ? 0xff0808 : 0x110000);
          m.emissiveIntensity = brakeOn ? 2.5 : 0;
        });
        // headlights on at night
        const onNight = timeOfDayRef.current === "night" ? 200 : 0;
        v.headL.intensity = onNight; v.headR.intensity = onNight;
        // engine sound: rpm follows speed
        if (engineOsc && engineGain) {
          const targetFreq = 60 + Math.abs(v.speed) * 18 + (v.drifting ? 80 : 0);
          engineOsc.frequency.setTargetAtTime(targetFreq, audioCtx!.currentTime, 0.05);
          engineGain.gain.setTargetAtTime(0.18 + Math.min(0.25, Math.abs(v.speed) * 0.01), audioCtx!.currentTime, 0.1);
        }
        // tire screech on drift
        if (v.drifting && Math.random() < 0.25) playNoise(0.12, 2800, 4, 0.18, "highpass");
        // 3rd person follow camera
        player.pos.set(v.pos.x, v.pos.y, v.pos.z);
        const camBack = new THREE.Vector3(Math.sin(v.yaw), 0, Math.cos(v.yaw)).multiplyScalar(7);
        camera.position.set(v.pos.x + camBack.x, v.pos.y + 3.6, v.pos.z + camBack.z);
        camera.rotation.order = "YXZ";
        camera.rotation.y = v.yaw + player.yaw * 0; // ignore player yaw input while driving
        camera.rotation.x = -0.25 + player.pitch * 0.4;
        sun.position.set(v.pos.x + 150, 350, v.pos.z + 120);
        sun.target.position.copy(v.pos);
      } else {
        // ===== ON-FOOT MOVEMENT =====
        const speed = 6;
        const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
        const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
        const move = new THREE.Vector3();
        if (keys["KeyW"]) move.add(forward);
        if (keys["KeyS"]) move.sub(forward);
        if (keys["KeyD"]) move.add(right);
        if (keys["KeyA"]) move.sub(right);
        if (move.lengthSq() > 0) move.normalize().multiplyScalar(speed);

        player.vel.x = move.x;
        player.vel.z = move.z;
        player.vel.y -= 18 * dt;

        const next = player.pos.clone();
        next.x += player.vel.x * dt;
        next.z += player.vel.z * dt;
        resolveCollision(next);
        // vehicle collision (don't walk through them)
        for (const v of vehicles) {
          const ddx = next.x - v.pos.x, ddz = next.z - v.pos.z;
          if (Math.abs(ddx) < v.aabbHalf + PLAYER_RADIUS && Math.abs(ddz) < v.aabbHalf + PLAYER_RADIUS) {
            if (Math.abs(ddx) > Math.abs(ddz)) next.x = v.pos.x + Math.sign(ddx) * (v.aabbHalf + PLAYER_RADIUS);
            else next.z = v.pos.z + Math.sign(ddz) * (v.aabbHalf + PLAYER_RADIUS);
          }
        }
        next.y += player.vel.y * dt;

        const floorY = Math.max(0, groundHeightAt(next.x, next.z)) + PLAYER_HEIGHT;
        const wasAir = !player.onGround;
        if (next.y <= floorY) {
          next.y = floorY;
          if (player.vel.y < -6 && wasAir) sfxLand();
          player.vel.y = 0;
          player.onGround = true;
        } else {
          player.onGround = false;
        }
        player.pos.copy(next);

        if (player.onGround && (move.x !== 0 || move.z !== 0)) {
          stepTimer -= dt;
          if (stepTimer <= 0) { sfxFootstep(); stepTimer = 0.42; }
        } else {
          stepTimer = 0.1;
        }

        camera.position.copy(player.pos);
        camera.rotation.order = "YXZ";
        camera.rotation.y = player.yaw;
        camera.rotation.x = player.pitch;

        sun.position.set(player.pos.x + 150, 350, player.pos.z + 120);
        sun.target.position.copy(player.pos);
      }


      // ---- ADS (aim down sights) zoom ----
      const wantAim = aiming && !reloading && (currentWeapon === "rifle" || currentWeapon === "sniper");
      const aimTarget = wantAim ? 1 : 0;
      aimT += (aimTarget - aimT) * Math.min(1, dt * 10);
      const baseFov = 80;
      const zoomFov = currentWeapon === "sniper" ? 22 : 55;
      camera.fov = baseFov + (zoomFov - baseFov) * aimT;
      camera.updateProjectionMatrix();

      // sniper scope HUD flag (>=0.7 = scoped)
      const wantScoped = aimT > 0.7 && currentWeapon === "sniper";
      const wantRifleAds = aimT > 0.5 && currentWeapon === "rifle";
      // nearby vehicle prompt
      let nearVeh = false;
      if (inVehicle < 0) {
        for (const vv of vehicles) { if (vv.pos.distanceTo(player.pos) < 4) { nearVeh = true; break; } }
      }
      const vSpeed = inVehicle >= 0 ? Math.round(Math.abs(vehicles[inVehicle].speed) * 7.2) : 0; // ~ km/h
      setHud((h) => (h.scoped === wantScoped && h.rifleAds === wantRifleAds && h.inVehicle === (inVehicle >= 0) && h.nearVehicle === nearVeh && h.vehicleSpeed === vSpeed) ? h : ({ ...h, scoped: wantScoped, rifleAds: wantRifleAds, inVehicle: inVehicle >= 0, nearVehicle: nearVeh, vehicleSpeed: vSpeed }));

      // ---- SNIPER AIM ASSIST (magnetic snap when scoped) ----
      if (wantScoped && inVehicle < 0 && enemies.length > 0) {
        const camFwd = new THREE.Vector3(); camera.getWorldDirection(camFwd);
        let bestEn: Enemy | null = null;
        let bestDot = Math.cos(0.08); // ~4.5° cone
        for (const en of enemies) {
          if (!en.alive) continue;
          const to = new THREE.Vector3(en.group.position.x - camera.position.x, en.group.position.y + 1.6 - camera.position.y, en.group.position.z - camera.position.z);
          const d = to.length();
          if (d > 250) continue;
          to.divideScalar(d);
          const dot = to.dot(camFwd);
          if (dot > bestDot) { bestDot = dot; bestEn = en; }
        }
        if (bestEn) {
          const tgt = new THREE.Vector3(bestEn.group.position.x - camera.position.x, bestEn.group.position.y + 1.6 - camera.position.y, bestEn.group.position.z - camera.position.z).normalize();
          // desired yaw/pitch
          const dYaw = Math.atan2(-tgt.x, -tgt.z);
          const dPitch = Math.asin(tgt.y);
          // gentle lerp — feels like magnetism
          const k = Math.min(1, dt * 6);
          let dy = dYaw - player.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          player.yaw += dy * k;
          player.pitch += (dPitch - player.pitch) * k;
        }
      }

      // ---- Weapon pose: recoil + reload animation + ADS centering ----
      if (weaponGroup) {
        // hide weapon when fully scoped (sniper) or driving
        weaponGroup.visible = inVehicle < 0 && !(wantScoped && aimT > 0.95);
        // base hip pose
        const hipX = 0.3, hipY = -0.3, hipZ = -0.6;
        // aim pose: centered & pulled in
        const adsX = 0, adsY = currentWeapon === "sniper" ? -0.12 : -0.15, adsZ = -0.42;
        let baseX = hipX + (adsX - hipX) * aimT;
        let baseY = hipY + (adsY - hipY) * aimT;
        let baseZ = hipZ + (adsZ - hipZ) * aimT;
        let baseRotX = recoilKick * 0.5;
        let baseRotY = 0;
        let baseRotZ = -recoilKick * 0.6;
        baseZ += recoilKick * 0.18;

        // find left hand & mag for reload animation
        const leftHand = weaponGroup.children.find((c) => c.userData.isLeftHand) as THREE.Group | undefined;
        const reloadMag = leftHand?.children.find((c) => c.userData.isReloadMag) as THREE.Mesh | undefined;
        if (leftHand) {
          const basePos = leftHand.userData.basePos as THREE.Vector3;
          leftHand.position.copy(basePos);
          leftHand.rotation.set(0, 0, 0);
        }
        if (reloadMag) reloadMag.visible = false;

        // reload animation: dip down, tilt, mag check, slap, rack
        if (reloading) {
          const spec = WEAPONS[currentWeapon];
          const t = Math.min(1, (performance.now() / 1000 - reloadStart) / Math.max(0.001, spec.reloadTime));
          // smooth dip envelope
          const dip = Math.sin(Math.PI * t); // 0->1->0
          baseY -= 0.18 * dip;
          baseZ += 0.05 * dip;
          baseRotX += 0.45 * dip;
          baseRotZ += 0.25 * dip;
          // small jolts at mag-in (~0.45) and bolt-rack (~0.85)
          const jolt1 = Math.exp(-Math.pow((t - 0.45) * 18, 2)) * 0.18;
          const jolt2 = Math.exp(-Math.pow((t - 0.85) * 22, 2)) * 0.22;
          baseRotZ -= jolt1;
          baseX += jolt2 * 0.1;
          baseRotY += (jolt2 - jolt1) * 0.5;

          // left-hand mag-swap animation:
          // 0..0.30  hand drops away with old mag
          // 0.30..0.55 hand returns with NEW mag (visible)
          // 0.55..0.80 hand slaps mag into well
          // 0.80..1.00 hand reaches up to rack bolt then returns
          if (leftHand && reloadMag) {
            const base = leftHand.userData.basePos as THREE.Vector3;
            let ox = 0, oy = 0, oz = 0, rx = 0, rz = 0;
            if (t < 0.30) {
              const k = t / 0.30;
              oy = -0.35 * k;
              oz = 0.25 * k;
              rz = 0.6 * k;
              reloadMag.visible = false;
            } else if (t < 0.55) {
              const k = (t - 0.30) / 0.25;
              oy = -0.35 * (1 - k) - 0.05;
              oz = 0.25 * (1 - k);
              rz = 0.6 * (1 - k);
              reloadMag.visible = true;
            } else if (t < 0.80) {
              const k = (t - 0.55) / 0.25;
              oy = -0.05 + 0.05 * k;
              reloadMag.visible = k < 0.85;
            } else {
              const k = (t - 0.80) / 0.20;
              // reach up to top of receiver
              oy = 0.05 + 0.12 * Math.sin(Math.PI * k);
              ox = 0.15 * Math.sin(Math.PI * k);
              rx = -0.4 * Math.sin(Math.PI * k);
              reloadMag.visible = false;
            }
            leftHand.position.set(base.x + ox, base.y + oy, base.z + oz);
            leftHand.rotation.set(rx, 0, rz);
          }
        }

        weaponGroup.position.set(baseX, baseY, baseZ);
        weaponGroup.rotation.set(baseRotX, baseRotY, baseRotZ);
      }
      recoilKick = Math.max(0, recoilKick - dt * 2.5);


      // muzzle flash decay
      if (muzzleTime > 0) {
        muzzleTime -= dt;
        if (muzzleTime <= 0) {
          if (muzzleFlash) (muzzleFlash.material as THREE.MeshBasicMaterial).opacity = 0;
          if (muzzleLight) muzzleLight.intensity = 0;
        }
      }

      // automatic fire
      if (mouseDown && WEAPONS[currentWeapon].automatic) tryShoot();

      // c4 planting
      if (currentWeapon === "c4" && mouseDown) {
        plantHold += dt;
        setHud((h) => h.planting === Math.min(1, plantHold / 3) ? h : ({ ...h, planting: Math.min(1, plantHold / 3) }));
        if (plantHold >= 3) {
          plantHold = 0;
          setHud((h) => ({ ...h, planting: 0 }));
          plantBomb();
          mouseDown = false;
        }
      } else if (plantHold > 0) {
        plantHold = 0;
        setHud((h) => ({ ...h, planting: 0 }));
      }

      // bombs
      for (let i = bombs.length - 1; i >= 0; i--) {
        const b = bombs[i];
        b.timer -= dt;
        b.beepAt -= dt;
        // flash light
        b.light.intensity = 1.5 + Math.sin(now * 12) * 1.5;
        if (b.beepAt <= 0) b.beepAt = Math.max(0.15, b.timer / 8);
        if (b.timer <= 0) {
          explodeBomb(b);
          bombs.splice(i, 1);
        }
      }

      // hand grenades — physics, bounce, explode after timer
      for (let i = grenades.length - 1; i >= 0; i--) {
        const gr = grenades[i];
        gr.timer -= dt;
        gr.velocity.y -= 18 * dt;
        gr.mesh.position.addScaledVector(gr.velocity, dt);
        // tumble
        gr.mesh.rotation.x += dt * 6;
        gr.mesh.rotation.z += dt * 4;
        // ground bounce
        if (gr.mesh.position.y < 0.12) {
          gr.mesh.position.y = 0.12;
          gr.velocity.y = -gr.velocity.y * 0.45;
          gr.velocity.x *= 0.7;
          gr.velocity.z *= 0.7;
        }
        // map bounds bounce
        if (Math.abs(gr.mesh.position.x) > MAP_HALF - 1) { gr.mesh.position.x = Math.sign(gr.mesh.position.x) * (MAP_HALF - 1); gr.velocity.x *= -0.5; }
        if (Math.abs(gr.mesh.position.z) > MAP_HALF - 1) { gr.mesh.position.z = Math.sign(gr.mesh.position.z) * (MAP_HALF - 1); gr.velocity.z *= -0.5; }
        // ballistic landing prediction marker — solve when y hits ground
        {
          const g = 18;
          const vy = gr.velocity.y;
          const y0 = gr.mesh.position.y;
          // t when y = 0 (positive root)
          const disc = vy * vy + 2 * g * Math.max(0, y0);
          const tLand = (vy + Math.sqrt(Math.max(0, disc))) / g;
          const px = gr.mesh.position.x + gr.velocity.x * tLand;
          const pz = gr.mesh.position.z + gr.velocity.z * tLand;
          gr.marker.position.set(px, 0.05, pz);
          const pulse = 1 + 0.25 * Math.sin(now * 10);
          gr.marker.scale.setScalar(pulse);
          (gr.marker.material as THREE.MeshBasicMaterial).opacity = Math.min(0.85, gr.timer / 2.6 * 0.85 + 0.2);
        }
        // bounce/impact sound — when y small and downward velocity
        if (gr.mesh.position.y <= 0.13 && Math.abs(gr.velocity.y) > 1.5) {
          playNoise(0.05, 1200, 3, 0.18, "bandpass");
          playTone(180, 0.06, 0.18, "square", 110);
        }
        if (gr.timer <= 0) {
          scene.remove(gr.marker);
          gr.marker.geometry.dispose();
          (gr.marker.material as THREE.Material).dispose();
          explodeGrenade(gr);
          grenades.splice(i, 1);
        }
      }


      // smoke clouds: drift up, fade over life
      for (let i = smokeClouds.length - 1; i >= 0; i--) {
        const s = smokeClouds[i];
        s.life -= dt;
        s.mesh.position.y += dt * 0.15;
        const t = s.life / s.maxLife;
        const mat = s.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, Math.min(0.6, t * 0.7));
        s.mesh.scale.setScalar(1 + (1 - t) * 1.4);
        if (s.life <= 0) {
          scene.remove(s.mesh);
          s.mesh.geometry.dispose();
          mat.dispose();
          smokeClouds.splice(i, 1);
        }
      }

      // flashbang white overlay decay
      if (hud.flashWhite > 0) {
        setHud((h) => h.flashWhite <= 0 ? h : ({ ...h, flashWhite: Math.max(0, h.flashWhite - dt * 0.35) }));
      }




      // thrown knives
      for (let i = thrownKnives.length - 1; i >= 0; i--) {
        const k = thrownKnives[i];
        k.life -= dt;
        k.velocity.y -= 12 * dt;
        const prev = k.mesh.position.clone();
        k.mesh.position.addScaledVector(k.velocity, dt);
        k.mesh.rotation.x += dt * 25;
        // check hit
        let removed = false;
        for (const en of enemies) {
          if (!en.alive) continue;
          if (k.mesh.position.distanceTo(en.group.position.clone().setY(1)) < 0.9) {
            en.health -= 90;
            spawnBlood(k.mesh.position.clone(), 25);
            spawnBloodDecal(en.group.position.clone(), 1.2);
            if (en.health <= 0) {
              en.alive = false;
              en.dyingTime = 0.4;
              pushKill("YOU [KNIFE] BOT");
              setHud((h) => ({ ...h, kills: h.kills + 1 }));
            }
            scene.remove(k.mesh);
            disposeGroup(k.mesh);
            thrownKnives.splice(i, 1);
            removed = true;
            break;
          }
        }
        if (removed) continue;
        if (k.life <= 0 || k.mesh.position.y < 0.05) {
          scene.remove(k.mesh);
          disposeGroup(k.mesh);
          thrownKnives.splice(i, 1);
        }
        void prev;
      }

      // enemies AI
      for (let i = enemies.length - 1; i >= 0; i--) {
        const en = enemies[i];
        if (!en.alive) {
          en.dyingTime -= dt;
          en.group.rotation.x = Math.min(Math.PI / 2, en.group.rotation.x + dt * 4);
          en.group.position.y = Math.max(-0.2, en.group.position.y - dt * 0.4);
          if (en.dyingTime <= 0) {
            scene.remove(en.group);
            disposeGroup(en.group);
            enemies.splice(i, 1);
            enemies.forEach((e, idx) => {
              e.hitMesh.userData.enemyIndex = idx;
              e.headMesh.userData.enemyIndex = idx;
            });
          }
          continue;
        }

        if (en.flashTime > 0) {
          en.flashTime -= dt;
          if (en.flashTime <= 0) {
            en.bodyMat.color.setHex(en.origBodyColor);
            en.headMat.color.setHex(en.origHeadColor);
          }
        }

        // enemy muzzle decay
        if (en.muzzleTime > 0) {
          en.muzzleTime -= dt;
          if (en.muzzleTime <= 0 && en.muzzle) (en.muzzle.material as THREE.MeshBasicMaterial).opacity = 0;
        }

        en.retargetTime -= dt;
        const dxp = player.pos.x - en.group.position.x;
        const dzp = player.pos.z - en.group.position.z;
        const distToPlayer = Math.hypot(dxp, dzp);

        if (en.retargetTime <= 0) {
          en.retargetTime = 2 + Math.random() * 2;
          en.target.set(
            player.pos.x + (Math.random() - 0.5) * 14,
            0,
            player.pos.z + (Math.random() - 0.5) * 14,
          );
        }
        const dx = en.target.x - en.group.position.x;
        const dz = en.target.z - en.group.position.z;
        const d = Math.hypot(dx, dz);
        en.moving = false;
        if (d > 0.5) {
          const sp = 2.6;
          const nx = en.group.position.x + (dx / d) * sp * dt;
          const nz = en.group.position.z + (dz / d) * sp * dt;
          if (!pointInObstacle(nx, nz)) {
            en.group.position.x = nx;
            en.group.position.z = nz;
            en.moving = true;
          } else en.retargetTime = 0;
        }

        // walk cycle: swing legs + arm + slight body bob
        if (en.moving) {
          en.walkPhase += dt * 8;
          const sw = Math.sin(en.walkPhase) * 0.7;
          en.lLeg.rotation.x = sw;
          en.rLeg.rotation.x = -sw;
          en.rArm.rotation.x = -0.5 + Math.sin(en.walkPhase) * 0.25;
          en.group.position.y = Math.abs(Math.sin(en.walkPhase * 2)) * 0.04;
        } else {
          en.lLeg.rotation.x *= 0.85;
          en.rLeg.rotation.x *= 0.85;
          en.group.position.y *= 0.85;
        }

        en.group.rotation.y = Math.atan2(dxp, dzp);


        // shoot
        en.fireCooldown -= dt;
        if (en.fireCooldown <= 0 && distToPlayer < 70) {
          en.fireCooldown = 1.2 + Math.random() * 1.2;
          const from = en.group.position.clone(); from.y = 1.6;
          const dir = new THREE.Vector3(player.pos.x - from.x, player.pos.y - from.y, player.pos.z - from.z).normalize();
          raycaster.set(from, dir);
          const blockers = raycaster.intersectObjects(scene.children, true).find((h) => {
            let p: THREE.Object3D | null = h.object;
            while (p) { if (p === en.group || p === weaponGroup) return false; p = p.parent; }
            return true;
          });
          const distToPl = from.distanceTo(player.pos);
          if (!blockers || blockers.distance >= distToPl - 0.2) {
            // muzzle + tracer
            if (en.muzzle) {
              (en.muzzle.material as THREE.MeshBasicMaterial).opacity = 1;
              en.muzzle.scale.set(0.8 + Math.random() * 0.6, 0.8 + Math.random() * 0.6, 0.8 + Math.random() * 0.6);
              en.muzzleTime = 0.07;
            }
            const muzzleWorld = new THREE.Vector3();
            if (en.muzzle) en.muzzle.getWorldPosition(muzzleWorld);
            else muzzleWorld.copy(from);
            spawnTracer(muzzleWorld, player.pos.clone(), 0xff7733);

            const dmg = 6 + Math.random() * 8;
            let take = dmg;
            if (player.armor > 0) {
              const absorbed = Math.min(player.armor, dmg * 0.6);
              player.armor -= absorbed;
              take -= absorbed;
            }
            player.health -= take;
            sfxHurt();
            updateHud();
            if (player.health <= 0) { player.health = 0; setDefeated(true); return; }

          }
        }
      }

      // blood update
      for (let i = bloodParticles.length - 1; i >= 0; i--) {
        const p = bloodParticles[i];
        p.life -= dt;
        p.velocity.y -= 9.8 * dt;
        p.mesh.position.addScaledVector(p.velocity, dt);
        if (p.mesh.position.y < 0.02 && p.life > 0) {
          // settle as decal
          if ((p.mesh.material as THREE.MeshBasicMaterial).color.getHex() === 0xb40606 && Math.random() < 0.35) {
            spawnBloodDecal(p.mesh.position.clone(), 0.45);
          }
          scene.remove(p.mesh);
          p.mesh.geometry.dispose();
          (p.mesh.material as THREE.Material).dispose();
          bloodParticles.splice(i, 1);
          continue;
        }
        if (p.life <= 0) {
          scene.remove(p.mesh);
          p.mesh.geometry.dispose();
          (p.mesh.material as THREE.Material).dispose();
          bloodParticles.splice(i, 1);
        }
      }

      // tracers
      for (let i = tracers.length - 1; i >= 0; i--) {
        const t = tracers[i];
        t.life -= dt;
        (t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.life / 0.08);
        if (t.life <= 0) {
          scene.remove(t.line);
          t.line.geometry.dispose();
          (t.line.material as THREE.Material).dispose();
          tracers.splice(i, 1);
        }
      }

      // victory
      if (enemies.length === 0) { setVictory(true); return; }

      renderer.render(scene, camera);
    }
    loop();

    return () => {
      stopped = true;
      cancelAnimationFrame(frameId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("click", onCanvasClick);
      renderer.domElement.removeEventListener("contextmenu", onContext);
      if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
      enemies.forEach((e) => { scene.remove(e.group); disposeGroup(e.group); });
      bloodParticles.forEach((p) => { scene.remove(p.mesh); p.mesh.geometry.dispose(); (p.mesh.material as THREE.Material).dispose(); });
      tracers.forEach((t) => { scene.remove(t.line); t.line.geometry.dispose(); (t.line.material as THREE.Material).dispose(); });
      thrownKnives.forEach((k) => { scene.remove(k.mesh); disposeGroup(k.mesh); });
      grenades.forEach((gr) => { scene.remove(gr.mesh); disposeGroup(gr.mesh); scene.remove(gr.marker); gr.marker.geometry.dispose(); (gr.marker.material as THREE.Material).dispose(); });
      vehicles.forEach((v) => { scene.remove(v.group); disposeGroup(v.group); });
      stopEngineSound();
      smokeClouds.forEach((s) => { scene.remove(s.mesh); s.mesh.geometry.dispose(); (s.mesh.material as THREE.Material).dispose(); });
      bombs.forEach((b) => { scene.remove(b.group); disposeGroup(b.group); });
      decals.forEach((d) => { scene.remove(d); d.geometry.dispose(); (d.material as THREE.Material).dispose(); });
      bulletDecals.forEach((d) => scene.remove(d));
      bulletHoleGeo.dispose();
      bulletHoleMat.dispose();
      if (audioCtx) audioCtx.close().catch(() => {});

      if (weaponGroup) { camera.remove(weaponGroup); disposeGroup(weaponGroup); }
      [texConcrete, texConcreteWall, texAsphalt, texRust, bloodDecalTex, skyDay, skyNight].forEach((t) => t.dispose());
      obstacles.length = 0;
      applyTimeRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentElement === container) container.removeChild(renderer.domElement);
    };
  }, [started, defeated, victory, enemyCount]);

  // Allow toggling time of day live during play
  useEffect(() => {
    if (applyTimeRef.current) applyTimeRef.current(timeOfDay);
  }, [timeOfDay]);

  // ============ UI ============
  if (!started) {
    return (
      <div className="w-full h-screen bg-gradient-to-br from-slate-950 via-zinc-900 to-black flex items-center justify-center text-white">
        <div className="max-w-md w-full p-8 rounded-2xl border border-orange-500/30 bg-black/60 backdrop-blur shadow-2xl">
          <h1 className="text-4xl font-black tracking-widest text-orange-500 mb-2">DUSHMAN SONI</h1>
          <p className="text-zinc-400 text-sm mb-6">Tactical FPS — CS2 inspired</p>

          <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Enemy Bots</label>
          <input type="range" min={1} max={10} value={enemyCount}
            onChange={(e) => setEnemyCount(parseInt(e.target.value))}
            className="w-full accent-orange-500" />
          <div className="text-center text-2xl font-bold text-orange-400 mt-1 mb-6">{enemyCount}</div>

          <div className="mb-6">
            <div className="text-xs uppercase tracking-wider text-zinc-400 mb-2">Time of Day</div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setTimeOfDay("day")}
                className={`py-2 rounded-lg font-bold tracking-wider transition ${timeOfDay === "day" ? "bg-amber-400 text-black" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}>
                ☀ DAY
              </button>
              <button onClick={() => setTimeOfDay("night")}
                className={`py-2 rounded-lg font-bold tracking-wider transition ${timeOfDay === "night" ? "bg-indigo-400 text-black" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}>
                ☾ NIGHT
              </button>
            </div>
          </div>

          <button
            onClick={() => { setDefeated(false); setVictory(false); setStarted(true); }}
            className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-bold tracking-widest transition">
            DEPLOY
          </button>
          <div className="mt-6 text-xs text-zinc-500 leading-relaxed">
            <div><span className="text-orange-400 font-bold">WASD</span> move · <span className="text-orange-400 font-bold">SPACE</span> jump · <span className="text-orange-400 font-bold">MOUSE</span> aim</div>
            <div><span className="text-orange-400 font-bold">LMB</span> fire · <span className="text-orange-400 font-bold">SHIFT</span> aim/scope · <span className="text-orange-400 font-bold">RMB</span> throw knife · <span className="text-orange-400 font-bold">R</span> reload</div>
            <div><span className="text-orange-400 font-bold">1</span> knife · <span className="text-orange-400 font-bold">2</span> pistol · <span className="text-orange-400 font-bold">3</span> rifle · <span className="text-orange-400 font-bold">4</span> awp · <span className="text-orange-400 font-bold">5</span> C4</div>
            <div><span className="text-orange-400 font-bold">6</span> HE grenade · <span className="text-orange-400 font-bold">7</span> smoke · <span className="text-orange-400 font-bold">8</span> flashbang</div>
            <div><span className="text-amber-400 font-bold">F</span> enter/exit vehicle · drive with <span className="text-amber-400 font-bold">WASD</span> · <span className="text-amber-400 font-bold">SPACE</span> drift</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-screen overflow-hidden bg-black select-none">
      <div ref={containerRef} className="absolute inset-0" />

      {/* Crosshair (hidden when scoped or rifle ADS) */}
      {!hud.scoped && !hud.rifleAds && !hud.inVehicle && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="relative w-6 h-6">
            <div className="absolute left-1/2 top-0 -translate-x-1/2 w-px h-2 bg-emerald-400" />
            <div className="absolute left-1/2 bottom-0 -translate-x-1/2 w-px h-2 bg-emerald-400" />
            <div className="absolute top-1/2 left-0 -translate-y-1/2 h-px w-2 bg-emerald-400" />
            <div className="absolute top-1/2 right-0 -translate-y-1/2 h-px w-2 bg-emerald-400" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-emerald-400/60" />
          </div>
        </div>
      )}

      {/* Rifle (M4) holographic red-dot reticle — distinct from sniper scope */}
      {hud.rifleAds && !hud.scoped && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          {/* outer holo ring */}
          <div className="absolute w-56 h-56 rounded-full border border-red-500/30"
               style={{ boxShadow: "0 0 40px rgba(255,40,40,0.18) inset, 0 0 18px rgba(255,40,40,0.25)" }} />
          <div className="absolute w-40 h-40 rounded-full border border-red-500/40" />
          <svg className="absolute" width="200" height="200" viewBox="-100 -100 200 200">
            {/* chevron / T reticle */}
            <path d="M-12 8 L0 -4 L12 8" stroke="#ff2a2a" strokeWidth="1.6" fill="none" opacity="0.95" />
            <line x1="0" y1="-30" x2="0" y2="-12" stroke="#ff2a2a" strokeWidth="1" opacity="0.7" />
            <line x1="-30" y1="0" x2="-14" y2="0" stroke="#ff2a2a" strokeWidth="0.8" opacity="0.55" />
            <line x1="14" y1="0" x2="30" y2="0" stroke="#ff2a2a" strokeWidth="0.8" opacity="0.55" />
            <circle cx="0" cy="0" r="1.6" fill="#ff3030">
              <animate attributeName="opacity" values="1;0.55;1" dur="1.4s" repeatCount="indefinite" />
            </circle>
            {/* mil ticks */}
            {[-60, -40, 40, 60].map((v) => (
              <line key={v} x1={v} y1="0" x2={v + (v < 0 ? 8 : -8)} y2="0" stroke="#ff2a2a" strokeWidth="0.6" opacity="0.45" />
            ))}
          </svg>
          <div className="absolute bottom-[18vh] text-red-400 font-mono text-[10px] tracking-widest opacity-70">M4 · HOLO 1×</div>
        </div>
      )}

      {/* Vehicle HUD */}
      {hud.inVehicle && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
          {/* simple 3rd-person reticle */}
          <div className="w-2 h-2 rounded-full bg-amber-400/80" />
        </div>
      )}
      {hud.inVehicle && (
        <div className="pointer-events-none absolute bottom-28 left-1/2 -translate-x-1/2 px-6 py-3 rounded-2xl bg-black/70 border border-amber-500/40 text-white font-mono backdrop-blur">
          <div className="flex items-end gap-5">
            <div className="text-center">
              <div className="text-[10px] uppercase tracking-widest text-amber-400">Speed</div>
              <div className="text-3xl font-black">{hud.vehicleSpeed} <span className="text-xs text-zinc-400">km/h</span></div>
            </div>
            <div className="text-[10px] uppercase tracking-widest text-zinc-400 leading-5">
              <div><span className="text-amber-400 font-bold">W/S</span> gas/brake · <span className="text-amber-400 font-bold">A/D</span> steer</div>
              <div><span className="text-amber-400 font-bold">SPACE</span> drift · <span className="text-amber-400 font-bold">F</span> exit</div>
            </div>
          </div>
        </div>
      )}
      {hud.nearVehicle && !hud.inVehicle && (
        <div className="pointer-events-none absolute bottom-28 left-1/2 -translate-x-1/2 px-4 py-2 rounded-lg bg-black/70 border border-amber-500/40 text-amber-300 font-mono text-sm backdrop-blur">
          Press <span className="font-black text-amber-400">F</span> to enter vehicle
        </div>
      )}


      {/* Sniper scope overlay (CS-style) */}
      {hud.scoped && (
        <div className="pointer-events-none absolute inset-0 z-20">
          {/* black corners using radial gradient mask */}
          <div className="absolute inset-0 bg-black"
               style={{ WebkitMaskImage: "radial-gradient(circle at center, transparent 38vh, black 39vh)",
                        maskImage: "radial-gradient(circle at center, transparent 38vh, black 39vh)" }} />
          {/* scope ring */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black"
               style={{ width: "78vh", height: "78vh", boxShadow: "0 0 0 4px rgba(0,0,0,0.8) inset" }} />
          {/* horizontal & vertical thin scope lines spanning full screen */}
          <div className="absolute left-0 right-0 top-1/2 h-px bg-black/90" />
          <div className="absolute top-0 bottom-0 left-1/2 w-px bg-black/90" />
          {/* center crosshair */}
          <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" width="120" height="120" viewBox="-60 -60 120 120">
            <line x1="-50" y1="0" x2="-8" y2="0" stroke="black" strokeWidth="1" />
            <line x1="8" y1="0" x2="50" y2="0" stroke="black" strokeWidth="1" />
            <line x1="0" y1="-50" x2="0" y2="-8" stroke="black" strokeWidth="1" />
            <line x1="0" y1="8" x2="0" y2="50" stroke="black" strokeWidth="1" />
            <circle cx="0" cy="0" r="1.5" fill="black" />
            {/* mil-dot ticks */}
            {[-40,-30,-20,-10,10,20,30,40].map((v) => (
              <g key={v}>
                <line x1={v} y1="-2" x2={v} y2="2" stroke="black" strokeWidth="0.8" />
                <line x1="-2" y1={v} x2="2" y2={v} stroke="black" strokeWidth="0.8" />
              </g>
            ))}
          </svg>
          {/* range numbers */}
          <div className="absolute left-1/2 bottom-[12vh] -translate-x-1/2 text-black font-mono text-xs tracking-widest">10×  ZOOM</div>
        </div>
      )}

      {/* HUD bottom-left */}
      <div className="pointer-events-none absolute bottom-6 left-6 text-white font-mono">
        <div className="flex items-center gap-4">
          <div className="px-4 py-2 rounded-lg bg-black/60 backdrop-blur border border-emerald-500/30">
            <div className="text-[10px] uppercase tracking-wider text-emerald-400">Health</div>
            <div className="text-3xl font-black text-white">{hud.health}</div>
          </div>
          <div className="px-4 py-2 rounded-lg bg-black/60 backdrop-blur border border-sky-500/30">
            <div className="text-[10px] uppercase tracking-wider text-sky-400">Armor</div>
            <div className="text-3xl font-black text-white">{hud.armor}</div>
          </div>
        </div>
      </div>

      {/* HUD bottom-right */}
      <div className="pointer-events-none absolute bottom-6 right-6 text-white font-mono text-right flex items-end gap-2">
        <div className="px-2 py-1.5 rounded-lg bg-black/60 backdrop-blur border border-red-500/30 text-center">
          <div className="text-[9px] uppercase tracking-wider text-red-400">HE·6</div>
          <div className="text-lg font-black">💥 {hud.grenades}</div>
        </div>
        <div className="px-2 py-1.5 rounded-lg bg-black/60 backdrop-blur border border-sky-500/30 text-center">
          <div className="text-[9px] uppercase tracking-wider text-sky-400">SMK·7</div>
          <div className="text-lg font-black">💨 {hud.smokes}</div>
        </div>
        <div className="px-2 py-1.5 rounded-lg bg-black/60 backdrop-blur border border-yellow-300/40 text-center">
          <div className="text-[9px] uppercase tracking-wider text-yellow-300">FL·8</div>
          <div className="text-lg font-black">⚡ {hud.flashes}</div>
        </div>
        <div className="px-4 py-2 rounded-lg bg-black/60 backdrop-blur border border-orange-500/30">
          <div className="text-[10px] uppercase tracking-wider text-orange-400">{hud.weapon}</div>
          <div className="text-3xl font-black">
            {hud.weapon === "KNIFE" ? "∞" : hud.weapon === "C4" ? "1" : hud.ammo}
            <span className="text-zinc-400 text-lg"> / {hud.reserve}</span>
          </div>
        </div>
      </div>

      {/* Flashbang white blind overlay */}
      {hud.flashWhite > 0 && (
        <div className="pointer-events-none absolute inset-0 z-40 bg-white" style={{ opacity: hud.flashWhite }} />
      )}

      {/* Time-of-day toggle (in-game) */}
      <div className="absolute top-4 right-4 flex flex-col items-end gap-2 z-30">
        <div className="flex gap-1 bg-black/60 border border-white/10 rounded-lg p-1 font-mono text-xs pointer-events-auto">
          <button onClick={() => setTimeOfDay("day")}
            className={`px-3 py-1 rounded ${timeOfDay === "day" ? "bg-amber-400 text-black" : "text-zinc-300"}`}>☀ DAY</button>
          <button onClick={() => setTimeOfDay("night")}
            className={`px-3 py-1 rounded ${timeOfDay === "night" ? "bg-indigo-400 text-black" : "text-zinc-300"}`}>☾ NIGHT</button>
        </div>
        {/* Kill feed */}
        <div className="space-y-1 font-mono text-sm pointer-events-none">
          {killFeed.map((k) => (
            <div key={k.id} className="px-3 py-1 rounded bg-black/70 border-l-2 border-orange-500 text-white">{k.text}</div>
          ))}
        </div>
      </div>

      {/* Top center: bots remaining */}
      <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 font-mono">
        <div className="px-4 py-1 rounded bg-black/60 border border-red-500/40 text-red-300 text-sm tracking-widest">
          ENEMIES: {hud.alive} · KILLS: {hud.kills}
        </div>
      </div>

      {/* Planting progress */}
      {hud.planting > 0 && (
        <div className="pointer-events-none absolute left-1/2 top-2/3 -translate-x-1/2 w-64 font-mono">
          <div className="text-xs uppercase text-red-300 mb-1 text-center tracking-widest">Planting C4…</div>
          <div className="h-2 rounded bg-black/70 border border-red-500/40 overflow-hidden">
            <div className="h-full bg-red-500" style={{ width: `${hud.planting * 100}%` }} />
          </div>
        </div>
      )}

      {defeated && (
        <div className="absolute inset-0 bg-black/80 flex items-center justify-center text-white z-50">
          <div className="text-center">
            <div className="text-5xl font-black text-red-500 tracking-widest mb-3">DEFEAT</div>
            <div className="text-zinc-400 mb-6">MATCH LOST</div>
            <button onClick={() => { setDefeated(false); setVictory(false); setStarted(false); }}
              className="px-8 py-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-bold tracking-widest">
              REDEPLOY
            </button>
          </div>
        </div>
      )}

      {victory && (
        <div className="absolute inset-0 bg-black/80 flex items-center justify-center text-white z-50">
          <div className="text-center">
            <div className="text-5xl font-black text-emerald-400 tracking-widest mb-3">VICTORY</div>
            <div className="text-zinc-400 mb-6">ALL HOSTILES NEUTRALIZED</div>
            <button onClick={() => { setDefeated(false); setVictory(false); setStarted(false); }}
              className="px-8 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold tracking-widest">
              PLAY AGAIN
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
