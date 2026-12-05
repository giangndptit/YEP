import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, PerformanceMonitor, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { createSim, stepSim, removeBall } from './physics.js';
import { assignDrops } from './balls.js';
import { carryOverStates } from './carryOver.js';
import { canvasDpr } from './quality.js';

// ---------- layout (world units) ----------
const CAGE_C = new THREE.Vector3(0, 0.55, 0);
const CAGE_R = 1.3;
const BALL_R = 0.105;
const CAGE_YAW = -(Math.PI / 2 - 0.28); // axle runs almost left-right, slightly angled toward the camera
const FLOOR_Y = -1.5;
const TRAY_Y = -1.12; // height of the trough lips
const TRAY_Z = 1.55; // front-most point of the trough arc
const TRAY_ARC_R = 5.5;
const TRAY_W = 0.17; // trough half-width
const TRAY_DEPTH = 0.09; // shallow trough so the letters stay visible over the front rail
const TRAY_MAX_HALF = 2.5;
const CAM_BASE = { pos: new THREE.Vector3(0, 1.25, 7.5), look: new THREE.Vector3(0, -0.38, 0) };
const CAM_ZOOM = { pos: new THREE.Vector3(0, 0.9, 6.75), look: new THREE.Vector3(0, -0.5, 0.5) };

const FOV = 34;
const SPIN_IDLE = 0.5;
const SPIN_FAST = 6;
const FAST_PHASES = new Set(['spinning', 'dropping']);
const ARRANGED_PHASES = new Set(['arranging', 'celebrating', 'awaitingConfirm']);
const ZOOM_PHASES = new Set(['celebrating', 'awaitingConfirm']);

const GOLD = '#F5C451';

// Tube from the bottom of the cage to just behind the middle of the trough.
const TUBE_CURVE = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, CAGE_C.y - CAGE_R + 0.06, 0),
  new THREE.Vector3(0, CAGE_C.y - CAGE_R - 0.22, 0.12),
  new THREE.Vector3(0, TRAY_Y + 0.32, TRAY_Z - 0.62),
  new THREE.Vector3(0, TRAY_Y + 0.2, TRAY_Z - 0.2),
]);

// ---------- ball label textures (cached per character) ----------
const labelCache = new Map();
function labelTexture(char) {
  if (labelCache.has(char)) return labelCache.get(char);
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.clearRect(0, 0, size, size);
  // thin Samsung-blue ring like a printed lottery ball
  g.strokeStyle = '#1428A0';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#0a0a14';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (char === '.') {
    g.beginPath();
    g.arc(size / 2, size / 2 + 6, 13, 0, Math.PI * 2);
    g.fill();
  } else {
    g.font = `800 ${/[mw]/.test(char) ? 70 : 80}px "Be Vietnam Pro", "Arial Black", Arial, sans-serif`;
    g.fillText(char, size / 2, size / 2 + 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  labelCache.set(char, tex);
  return tex;
}

// ---------- tray geometry ----------
function trayHalfWidthFor(aspect, fov) {
  // visible width at the trough depth from the resting camera position
  const d = CAM_BASE.pos.distanceTo(new THREE.Vector3(0, TRAY_Y, TRAY_Z));
  const h = 2 * d * Math.tan(THREE.MathUtils.degToRad(fov / 2));
  return Math.min(TRAY_MAX_HALF, h * aspect * 0.42);
}

function arcPoint(s, out = new THREE.Vector3()) {
  // s = arc length from the centre (negative = left)
  const th = s / TRAY_ARC_R;
  return out.set(TRAY_ARC_R * Math.sin(th), TRAY_Y, TRAY_Z - TRAY_ARC_R * (1 - Math.cos(th)));
}

function slotLayout(n, halfW) {
  const count = Math.max(1, n);
  const spacing = Math.min(0.29, (halfW * 2) / count);
  const radius = Math.min(0.12, spacing * 0.46);
  const restY = -TRAY_DEPTH + radius * 0.92;
  const slots = [];
  for (let i = 0; i < count; i++) {
    const s = (i - (count - 1) / 2) * spacing;
    const p = arcPoint(s);
    p.y += restY;
    slots.push(p);
  }
  return { slots, radius, spacing };
}

function buildTroughGeometry(halfW) {
  const segs = 64;
  const prof = 10;
  const pos = [];
  const idx = [];
  const len = halfW + 0.25;
  for (let i = 0; i <= segs; i++) {
    const s = -len + (2 * len * i) / segs;
    const th = s / TRAY_ARC_R;
    const base = arcPoint(s);
    const nx = Math.sin(th), nz = Math.cos(th);
    for (let j = 0; j <= prof; j++) {
      const phi = (Math.PI * j) / prof;
      const off = TRAY_W * Math.cos(phi);
      pos.push(base.x + nx * off, base.y - TRAY_DEPTH * Math.sin(phi), base.z + nz * off);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < prof; j++) {
      const a = i * (prof + 1) + j;
      const b = a + prof + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function railCurve(halfW, side) {
  const pts = [];
  const len = halfW + 0.25;
  for (let i = 0; i <= 40; i++) {
    const s = -len + (2 * len * i) / 40;
    const th = s / TRAY_ARC_R;
    const p = arcPoint(s);
    p.x += Math.sin(th) * TRAY_W * side;
    p.z += Math.cos(th) * TRAY_W * side;
    pts.push(p);
  }
  return new THREE.CatmullRomCurve3(pts);
}

// ---------- helpers ----------
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const easeIn = (t) => t * t;
const cageYawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), CAGE_YAW);
const cageYawInv = cageYawQ.clone().invert();

function simToWorld(p, out) {
  return out.set(p[0], p[1], p[2]).applyQuaternion(cageYawQ).add(CAGE_C);
}
function worldToSim(v) {
  const l = v.clone().sub(CAGE_C).applyQuaternion(cageYawInv);
  return [l.x, l.y, l.z];
}

function ballKeys(balls) {
  const seen = {};
  const map = new Map();
  for (const b of balls) {
    const k = seen[b.char] = (seen[b.char] ?? -1) + 1;
    map.set(b.id, `${b.char}#${k}`);
  }
  return map;
}

// ---------- static pieces ----------
function Cage({ spinGroup }) {
  const gold = useMemo(
    () => new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.22, envMapIntensity: 1.4 }),
    [],
  );
  const meridians = 10;
  const parallels = [-0.62, -0.3, 0.3, 0.62];
  return (
    <group position={CAGE_C} quaternion={cageYawQ}>
      <group ref={spinGroup}>
        {Array.from({ length: meridians }, (_, k) => (
          <group key={`m${k}`} rotation={[0, 0, (k * Math.PI) / meridians]}>
            <mesh rotation={[0, Math.PI / 2, 0]} material={gold}>
              <torusGeometry args={[CAGE_R, 0.016, 8, 96]} />
            </mesh>
          </group>
        ))}
        {parallels.map((z) => (
          <mesh key={`p${z}`} position={[0, 0, z * CAGE_R]} material={gold}>
            <torusGeometry args={[CAGE_R * Math.sqrt(1 - z * z), 0.013, 8, 96]} />
          </mesh>
        ))}
        <mesh material={gold}>
          <torusGeometry args={[CAGE_R, 0.026, 10, 128]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[0, 0, s * CAGE_R * 0.99]} rotation={[Math.PI / 2, 0, 0]} material={gold}>
            <cylinderGeometry args={[0.16, 0.16, 0.06, 32]} />
          </mesh>
        ))}
      </group>
      {/* axle */}
      <mesh rotation={[Math.PI / 2, 0, 0]} material={gold}>
        <cylinderGeometry args={[0.045, 0.045, CAGE_R * 2 + 0.7, 16]} />
      </mesh>
    </group>
  );
}

// Clearcoat is the most expensive part of MeshPhysicalMaterial: low quality drops it.
function Stand({ low }) {
  const navy = useMemo(
    () => (low
      ? new THREE.MeshStandardMaterial({ color: '#16206b', metalness: 0.3, roughness: 0.18, envMapIntensity: 1.2 })
      : new THREE.MeshPhysicalMaterial({
        color: '#16206b', metalness: 0.3, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2,
      })),
    [low],
  );
  const gold = useMemo(
    () => new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.25, envMapIntensity: 1.3 }),
    [],
  );
  const plinth = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#0c1450', metalness: 0.3, roughness: 0.45, envMapIntensity: 0.5 }),
    [],
  );
  const postH = CAGE_C.y - FLOOR_Y;
  const ends = [-1, 1].map((s) => new THREE.Vector3(0, 0, s * (CAGE_R + 0.3)).applyQuaternion(cageYawQ).add(CAGE_C));
  return (
    <group>
      {ends.map((e, i) => (
        <group key={i} position={[e.x, 0, e.z]} quaternion={cageYawQ}>
          <mesh position={[0, FLOOR_Y + postH / 2, 0]} material={navy}>
            <boxGeometry args={[0.2, postH, 0.16]} />
          </mesh>
          <mesh position={[0, CAGE_C.y, 0]} rotation={[Math.PI / 2, 0, 0]} material={gold}>
            <cylinderGeometry args={[0.11, 0.11, 0.2, 24]} />
          </mesh>
          <mesh position={[0, FLOOR_Y + 0.06, 0]} material={navy}>
            <boxGeometry args={[0.5, 0.12, 0.5]} />
          </mesh>
        </group>
      ))}
      {/* plinth */}
      <mesh position={[0, FLOOR_Y - 0.06, -0.1]} scale={[1, 1, 0.55]} material={plinth}>
        <cylinderGeometry args={[1.85, 1.95, 0.14, 64]} />
      </mesh>
      <mesh position={[0, FLOOR_Y + 0.01, -0.1]} scale={[1, 1, 0.55]} rotation={[Math.PI / 2, 0, 0]} material={gold}>
        <torusGeometry args={[1.85, 0.016, 8, 128]} />
      </mesh>
    </group>
  );
}

function ExitTube({ low }) {
  const glass = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: '#cfe3ff', metalness: 0, roughness: 0.05, transparent: true, opacity: 0.22,
      clearcoat: low ? 0 : 1, envMapIntensity: 1.5, side: THREE.DoubleSide, depthWrite: false,
    }),
    [low],
  );
  const gold = useMemo(
    () => new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.25 }),
    [],
  );
  const geo = useMemo(() => new THREE.TubeGeometry(TUBE_CURVE, 48, 0.15, 20, false), []);
  const end = TUBE_CURVE.getPoint(1);
  const endTan = TUBE_CURVE.getTangent(1);
  const endQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), endTan);
  return (
    <group>
      <mesh geometry={geo} material={glass} renderOrder={2} />
      <mesh position={end} quaternion={endQ} material={gold}>
        <torusGeometry args={[0.155, 0.022, 10, 40]} />
      </mesh>
    </group>
  );
}

function Tray({ halfW, glowRef, low }) {
  const geo = useMemo(() => buildTroughGeometry(halfW), [halfW]);
  const rails = useMemo(
    () => [-1, 1].map((s) => new THREE.TubeGeometry(railCurve(halfW, s), 64, 0.022, 8, false)),
    [halfW],
  );
  useEffect(() => () => { geo.dispose(); rails.forEach((r) => r.dispose()); }, [geo, rails]);
  const navy = useMemo(
    () => (low
      ? new THREE.MeshStandardMaterial({
        color: '#1428A0', metalness: 0.2, roughness: 0.25, side: THREE.DoubleSide, envMapIntensity: 1.1,
      })
      : new THREE.MeshPhysicalMaterial({
        color: '#1428A0', metalness: 0.2, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1,
        side: THREE.DoubleSide, envMapIntensity: 1.1,
      })),
    [low],
  );
  const gold = useMemo(
    () => new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.22, envMapIntensity: 1.4 }),
    [],
  );
  return (
    <group>
      <mesh geometry={geo} material={navy} />
      {rails.map((g, i) => <mesh key={i} geometry={g} material={gold} />)}
      <pointLight ref={glowRef} position={[0, TRAY_Y + 0.7, TRAY_Z + 0.4]} color={GOLD} intensity={0} distance={5} decay={1.5} />
    </group>
  );
}

function Lighting() {
  return (
    <>
      <ambientLight intensity={0.35} />
      <directionalLight position={[3, 5, 6]} intensity={1.6} color="#fff6e0" />
      <directionalLight position={[-5, 2, -3]} intensity={0.9} color="#7d8cff" />
      <spotLight position={[0, 6, 3]} angle={0.3} penumbra={0.9} intensity={22} color="#ffe8b0" />
      {/* local, procedurally rendered environment for metallic reflections (no remote HDRI) */}
      <Environment resolution={256} frames={1}>
        <color attach="background" args={['#0b1035']} />
        <Lightformer form="rect" intensity={4} color="#fff3d6" position={[0, 5, 2]} rotation-x={Math.PI / 2} scale={[8, 3, 1]} />
        <Lightformer form="rect" intensity={2.5} color="#ffffff" position={[-5, 1, 3]} rotation-y={Math.PI / 2.5} scale={[4, 6, 1]} />
        <Lightformer form="rect" intensity={2} color="#6f86ff" position={[5, 0, -2]} rotation-y={-Math.PI / 2} scale={[4, 6, 1]} />
        <Lightformer form="ring" intensity={3} color="#F5C451" position={[0, 1, -6]} scale={4} />
        <Lightformer form="rect" intensity={1.2} color="#1428A0" position={[0, -4, 0]} rotation-x={-Math.PI / 2} scale={[10, 10, 1]} />
      </Environment>
    </>
  );
}

// ---------- the animated part ----------
function Balls({ balls, phase, code, timeline, droppedOrder, halfW, low }) {
  const { camera } = useThree();
  const spinGroup = useRef();
  const glowRef = useRef();
  const spin = useRef(SPIN_IDLE);
  const zoom = useRef(ZOOM_PHASES.has(phase) ? 1 : 0);
  const meshes = useRef(new Map()); // id -> { ball, label }
  const states = useRef(new Map()); // id -> animation state
  const simRef = useRef(null);
  const keysRef = useRef(new Map());
  const props = useRef({});
  props.current = { phase, code, timeline, droppedOrder };

  const ballGeo = useMemo(() => new THREE.SphereGeometry(1, 32, 24), []);
  const ballMat = useMemo(
    () => (low
      ? new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.12, metalness: 0, envMapIntensity: 0.9 })
      : new THREE.MeshPhysicalMaterial({
        color: '#ffffff', roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.9,
      })),
    [low],
  );
  const labelMats = useMemo(() => {
    const m = new Map();
    for (const b of balls) {
      if (!m.has(b.char)) {
        m.set(b.char, new THREE.SpriteMaterial({ map: labelTexture(b.char), transparent: true, depthWrite: false }));
      }
    }
    return m;
  }, [balls]);

  // code index -> ball id
  const dropIds = useMemo(() => (code ? assignDrops(balls, code) : []), [balls, code]);
  const layout = useMemo(() => slotLayout(code ? code.length : 1, halfW), [code, halfW]);

  // (Re)build the simulation when the ball set changes, keeping positions of balls that persist.
  // Layout effect: must run before the next frame so ids never point at a stale simulation.
  useLayoutEffect(() => {
    const oldSim = simRef.current;
    const oldKeys = keysRef.current;
    const oldStates = states.current;
    const keys = ballKeys(balls);
    const sim = createSim(balls, { radius: CAGE_R, ballRadius: BALL_R });
    const newStates = carryOverStates({
      sim, keys, oldSim, oldKeys, oldStates,
      makeCageState: (b) => ({ mode: 'cage', radius: BALL_R, pos: simToWorld(b.pos, new THREE.Vector3()) }),
    });
    simRef.current = sim;
    keysRef.current = keys;
    states.current = newStates;
  }, [balls]);

  const tmpV = useMemo(() => new THREE.Vector3(), []);
  const camLook = useMemo(() => CAM_BASE.look.clone(), []);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30);
    const now = state.clock.elapsedTime;
    const sim = simRef.current;
    if (!sim) return;
    const { phase: ph, code: cd, droppedOrder: order, timeline: tl } = props.current;
    const sts = states.current;

    // spin speed eases toward the target for the phase
    const target = FAST_PHASES.has(ph) ? SPIN_FAST : SPIN_IDLE;
    spin.current += (target - spin.current) * Math.min(1, dt * (target > spin.current ? 1.6 : 0.9));
    if (spinGroup.current) spinGroup.current.rotation.z += spin.current * dt;
    stepSim(sim, dt, spin.current);

    // --- reconcile drops ---
    if (cd && order) {
      const interval = tl ? tl.dropIntervalMs : 600;
      const dropDur = Math.min(1.0, (interval + 550) / 1000);
      order.forEach((codeIdx, k) => {
        const id = dropIds[codeIdx];
        const st = sts.get(id);
        if (!st || st.mode !== 'cage') return;
        const simBall = sim.balls.find((b) => b.id === id);
        const start = simBall ? simToWorld(simBall.pos, new THREE.Vector3()) : st.pos.clone();
        removeBall(sim, id);
        if (ph === 'awaitingConfirm' || ph === 'celebrating') {
          // resumed: show the arranged result immediately
          sts.set(id, { mode: 'tray', slot: codeIdx, pos: layout.slots[codeIdx].clone(), radius: layout.radius });
          return;
        }
        const tubeEnd = TUBE_CURVE.getPoint(1);
        const slot = layout.slots[k];
        const pts = [
          start,
          new THREE.Vector3(0, CAGE_C.y - CAGE_R + BALL_R * 1.6, 0),
          ...[0.05, 0.35, 0.7, 1].map((u) => TUBE_CURVE.getPoint(u)),
          new THREE.Vector3((tubeEnd.x + slot.x) / 2, slot.y + 0.28, (tubeEnd.z + slot.z) / 2 + 0.05),
          slot.clone(),
        ];
        sts.set(id, {
          mode: 'drop', slot: k, t0: now, dur: dropDur,
          curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal'),
          r0: BALL_R, r1: layout.radius, pos: start.clone(), radius: BALL_R,
        });
      });
    }

    // --- arrange into the correct order ---
    if (cd && ARRANGED_PHASES.has(ph)) {
      const n = cd.length;
      const stagger = Math.min(0.045, 0.7 / n);
      dropIds.forEach((id, codeIdx) => {
        const st = sts.get(id);
        if (!st || st.mode !== 'tray' || st.slot === codeIdx) return;
        const from = st.pos.clone();
        const to = layout.slots[codeIdx].clone();
        sts.set(id, {
          mode: 'move', slot: codeIdx, t0: now + codeIdx * stagger, dur: 0.75,
          from, to, hop: 0.32 + Math.min(0.4, Math.abs(to.x - from.x) * 0.12), pos: from.clone(), radius: st.radius,
        });
      });
    }

    // --- back into the cage after confirmation ---
    if (!cd) {
      for (const [id, st] of sts) {
        if (st.mode === 'tray' || st.mode === 'move' || st.mode === 'drop') {
          const entry = new THREE.Vector3((Math.random() - 0.5) * 0.6, CAGE_C.y + 0.2, (Math.random() - 0.5) * 0.4);
          sts.set(id, {
            mode: 'return', t0: now + Math.random() * 0.4, dur: 1.1,
            from: st.pos.clone(), to: entry, pos: st.pos.clone(), r0: st.radius, radius: st.radius,
          });
        }
      }
    }

    // --- advance tweens & write transforms ---
    for (const [id, st] of sts) {
      if (st.mode === 'cage') {
        const b = sim.balls.find((x) => x.id === id);
        if (b) simToWorld(b.pos, st.pos);
        st.radius = BALL_R;
      } else if (st.mode === 'drop') {
        const t = Math.min(1, Math.max(0, (now - st.t0) / st.dur));
        st.curve.getPoint(easeIn(t) * 0.55 + t * 0.45, st.pos);
        st.radius = st.r0 + (st.r1 - st.r0) * Math.max(0, (t - 0.5) / 0.5);
        if (t >= 1) Object.assign(st, { mode: 'tray', pos: st.pos.clone(), radius: st.r1 });
      } else if (st.mode === 'move') {
        const t = Math.min(1, Math.max(0, (now - st.t0) / st.dur));
        const e = easeInOut(t);
        st.pos.lerpVectors(st.from, st.to, e);
        st.pos.y += Math.sin(Math.PI * e) * st.hop;
        st.pos.z += Math.sin(Math.PI * e) * 0.25;
        if (t >= 1) Object.assign(st, { mode: 'tray', pos: st.to.clone() });
      } else if (st.mode === 'return') {
        const t = Math.min(1, Math.max(0, (now - st.t0) / st.dur));
        const e = easeInOut(t);
        // arc up and over into the top of the cage
        st.pos.lerpVectors(st.from, st.to, e);
        st.pos.y += Math.sin(Math.PI * e) * 1.2;
        st.radius = st.r0 + (BALL_R - st.r0) * e;
        if (t >= 1) {
          sim.balls.push({ id, pos: worldToSim(st.to), vel: [0, -0.5, 0] });
          sts.set(id, { mode: 'cage', pos: st.to.clone(), radius: BALL_R });
        }
      }

      const m = meshes.current.get(id);
      if (!m || !m.ball) continue;
      m.ball.position.copy(st.pos);
      m.ball.scale.setScalar(st.radius);
      if (m.label) {
        tmpV.copy(camera.position).sub(st.pos).normalize().multiplyScalar(st.radius * 1.02);
        m.label.position.copy(st.pos).add(tmpV);
        m.label.scale.setScalar(st.radius * 1.5);
      }
    }

    // --- camera: gentle zoom onto the trough when celebrating ---
    const zt = ZOOM_PHASES.has(ph) ? 1 : 0;
    zoom.current += (zt - zoom.current) * Math.min(1, dt * 1.8);
    const z = easeInOut(zoom.current);
    camera.position.lerpVectors(CAM_BASE.pos, CAM_ZOOM.pos, z);
    // slow idle drift so the scene never looks frozen
    camera.position.x += Math.sin(now * 0.25) * 0.18 * (1 - z);
    camLook.lerpVectors(CAM_BASE.look, CAM_ZOOM.look, z);
    camera.lookAt(camLook);

    if (glowRef.current) {
      const on = ph === 'celebrating' ? 1 : ph === 'awaitingConfirm' ? 0.6 : 0;
      const pulse = on ? 0.75 + 0.25 * Math.sin(now * 6) : 0;
      glowRef.current.intensity += (on * 6 * pulse - glowRef.current.intensity) * Math.min(1, dt * 4);
    }
  });

  return (
    <>
      <Cage spinGroup={spinGroup} />
      <Tray halfW={halfW} glowRef={glowRef} low={low} />
      {balls.map((b) => (
        <group key={b.id}>
          <mesh
            geometry={ballGeo}
            material={ballMat}
            scale={BALL_R}
            position={CAGE_C}
            ref={(el) => {
              const e = meshes.current.get(b.id) || {};
              e.ball = el;
              meshes.current.set(b.id, e);
            }}
          />
          <sprite
            material={labelMats.get(b.char)}
            position={CAGE_C}
            scale={BALL_R}
            renderOrder={1}
            ref={(el) => {
              const e = meshes.current.get(b.id) || {};
              e.label = el;
              meshes.current.set(b.id, e);
            }}
          />
        </group>
      ))}
    </>
  );
}

function SceneContent({ low, ...props }) {
  const size = useThree((s) => s.size);
  const halfW = Math.round(trayHalfWidthFor(size.width / Math.max(1, size.height), FOV) * 20) / 20;
  return (
    <>
      <Lighting />
      <Stand low={low} />
      <ExitTube low={low} />
      <Balls {...props} halfW={halfW} low={low} />
      {!low && (
        <Sparkles count={60} scale={[6, 4, 3]} position={[0, 0.4, -0.5]} size={3} speed={0.35} color={GOLD} opacity={0.7} />
      )}
    </>
  );
}

/**
 * lite: start in low quality (`/draw?lite`). Otherwise drei's PerformanceMonitor
 * switches to low quality once — no clearcoat, no sparkles, dpr 1 — when the frame
 * rate stays below ~40 fps on a 60 Hz display; onDegrade lets the page simplify
 * its CSS background too. It never switches back (no flip-flopping mid-show).
 */
export default function LotteryScene({ balls, phase, code, timeline, droppedOrder, lite = false, onDegrade }) {
  const [degraded, setDegraded] = useState(false);
  const low = lite || degraded;
  const degrade = () => {
    if (degraded) return;
    setDegraded(true);
    onDegrade?.();
  };
  const [fontReady, setFontReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const done = () => alive && setFontReady(true);
    if (document.fonts?.load) {
      document.fonts.load('800 80px "Be Vietnam Pro"').then(done, done);
      setTimeout(done, 1500);
    } else done();
    return () => { alive = false; };
  }, []);
  if (!fontReady) return null;
  return (
    <Canvas
      className="lottery-canvas"
      dpr={canvasDpr(low)}
      gl={{ antialias: !lite, alpha: true, powerPreference: 'high-performance' }}
      camera={{ position: CAM_BASE.pos.toArray(), fov: FOV, near: 0.1, far: 50 }}
      resize={{ scroll: false, offsetSize: true }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      {!lite && <PerformanceMonitor onDecline={degrade} />}
      <SceneContent balls={balls} phase={phase} code={code} timeline={timeline} droppedOrder={droppedOrder} low={low} />
    </Canvas>
  );
}
