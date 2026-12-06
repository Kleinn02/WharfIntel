// ManualVesselSim.jsx
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const CAMERA_MODES = [
  { id: 1, key: '1', label: 'CHASE' },
  { id: 2, key: '2', label: 'BRIDGE' },
  { id: 3, key: '3', label: 'FLYBY' },
  { id: 4, key: '4', label: 'ORBIT' }
];

const playShipHornBlasts = (blastCount = 5) => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    for (let i = 0; i < blastCount; i++) {
      const start = now + i * 0.28;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(146.8, start);
      osc2.frequency.setValueAtTime(185.0, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start(start);
      osc2.start(start);
      osc1.stop(start + 0.21);
      osc2.stop(start + 0.21);
    }
  } catch {
    // Ignore audio context block before user gesture
  }
};

const ManualVesselSimContent = ({
  weatherState = 'NOMINAL',
  cargo = 'Container Cargo',
  weightKg = 2500,
  initialHealth = 100,
  onComplete,
  onExit,
  onRetry
}) => {
  const mountRef = useRef(null);

  const [liveWeather, setLiveWeather] = useState(weatherState || 'NOMINAL');
  const weatherRef = useRef(weatherState || 'NOMINAL');

  useEffect(() => {
    if (weatherState) {
      weatherRef.current = weatherState;
      setLiveWeather(weatherState);
    }
  }, [weatherState]);

  // SET CAMERA MODE 2 (BRIDGE) AS DEFAULT ENTRY PERSPECTIVE
  const [cameraMode, setCameraMode] = useState(2);
  const cameraModeRef = useRef(2);
  const switchCameraMode = (m) => {
    setCameraMode(m);
    cameraModeRef.current = m;
  };

  const [thrusterInput, setThrusterInput] = useState(0);
  const [hornPulse, setHornPulse] = useState(false);
  const telegraphDraggingRef = useRef(false);
  const thrusterDraggingRef = useRef(false);

  const [hud, setHud] = useState({
    speed: 0,
    throttle: 0,
    rpm: 0,
    rudder: 0,
    rollDeg: 0,
    signedRollDeg: 0,
    headingDeg: 0,
    health: Math.round(initialHealth),
    progress: 0,
    status: 'ACTIVE',
    failReason: '',
    channelNotice: '🧭 SECTOR 1: COASTAL DEPARTURE — FOLLOW FAIRWAY BUOYS',
    radarBlips: [],
    radarWaypoints: []
  });

  const WALKTHROUGH_STEPS = [
    {
      id: 'thruster',
      title: 'Bow Thruster & COLREGs Horn',
      desc: 'Drag the joystick left/right or hold [Q] / [E] to push the ship bow sideways during tight maneuvers. Press [H] or click HORN to sound 5 danger blasts.'
    },
    {
      id: 'helm',
      title: 'Main Helm Wheel & Inclinometer',
      desc: 'Use [A] / [D] to steer the rudder. Watch the Heel Limit bar—turning too fast above 42° will capsize the vessel.'
    },
    {
      id: 'telegraph',
      title: 'Twin Engine Order Telegraphs',
      desc: 'Use [W] / [S], drag the yellow levers, or click quick orders to control ahead/astern thrust. Press [SPACE] for emergency all-stop.'
    },
    {
      id: 'dials',
      title: 'Engine RPM & Rudder Gauges',
      desc: 'Top dial monitors propeller shaft RPM (0–120). Bottom dial shows live rudder angle deflection in degrees.'
    }
  ];

  const [walkthroughStep, setWalkthroughStep] = useState(null);
  const activeTourId = walkthroughStep !== null ? WALKTHROUGH_STEPS[walkthroughStep]?.id : null;

  const startWalkthrough = () => {
    switchCameraMode(2);
    setWalkthroughStep(0);
  };

  const triggerHornSignal = () => {
    playShipHornBlasts(5);
    setHornPulse(true);
    setTimeout(() => setHornPulse(false), 1400);
  };

  const setTelegraphLevel = (pct) => {
    const clamped = Math.max(-25, Math.min(100, pct));
    simRef.current.throttle = (clamped / 100) * simRef.current.maxSpeedCap;
  };

  const keysRef = useRef({ w: false, s: false, a: false, d: false, q: false, e: false, space: false });
  const camOrbitRef = useRef({
    isRightDown: false,
    lastX: 0,
    lastY: 0,
    yawOffset: 0.34,
    pitchOffset: 2.0,
    zoomDist: 48
  });

  const simRef = useRef({
    speed: 0,
    throttle: 0,
    rudderAngle: 0,
    thrusterForce: 0,
    yawRate: 0,
    heading: 0,
    rollAngle: 0,
    rollVelocity: 0,
    health: Number(initialHealth) || 100,
    distance: 0,
    targetDistance: 3600,
    targetPortX: 840,
    isCapsized: false,
    isFinished: false,
    dynamicWeightFactor: 0.65 + (Number(weightKg || 2500) / 5000) * 0.8,
    maxSpeedCap: 55,
    cameraShake: 0,
    waveAmp: 0.38
  });

  const CAPSIZE_DEG = 42;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const initialW = weatherRef.current;
    const initCyclone = initialW === 'CYCLONE IMMINENT';
    const initDet = initialW === 'DETERIORATING';

    const skyHex = initCyclone ? 0x0f1a26 : initDet ? 0x3b4d5e : 0x5da9e9;
    scene.background = new THREE.Color(skyHex);
    scene.fog = new THREE.FogExp2(skyHex, initCyclone ? 0.0016 : initDet ? 0.0011 : 0.00065);

    const camera = new THREE.PerspectiveCamera(68, container.clientWidth / container.clientHeight, 0.5, 4000);
    scene.add(camera);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x1e3a5f, initCyclone ? 0.65 : 1.05);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfffdf5, initCyclone ? 0.75 : 1.35);
    dirLight.position.set(90, 180, 75);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const waterGeo = new THREE.PlaneGeometry(4200, 4200, 128, 128);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhongMaterial({
      color: initCyclone ? 0x0f293d : initDet ? 0x244c66 : 0x1570bf,
      emissive: initCyclone ? 0x040d17 : 0x061e33,
      specular: 0x99d6ff,
      shininess: 85,
      flatShading: true
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    scene.add(waterMesh);

    const rainCount = 2000;
    const rainGeo = new THREE.BufferGeometry();
    const rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount * 3; i += 3) {
      rainPositions[i] = (Math.random() - 0.5) * 200;
      rainPositions[i + 1] = Math.random() * 65;
      rainPositions[i + 2] = (Math.random() - 0.5) * 200;
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.45,
      transparent: true,
      opacity: initCyclone ? 0.7 : initDet ? 0.35 : 0.0
    });
    const rainSystem = new THREE.Points(rainGeo, rainMat);
    scene.add(rainSystem);

    const clouds = [];
    const cloudMat = new THREE.MeshLambertMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.86,
      flatShading: true
    });

    for (let i = 0; i < 9; i++) {
      const cGroup = new THREE.Group();
      const puffCount = 3 + (i % 3);
      for (let p = 0; p < puffCount; p++) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(9 + (p % 2) * 4, 1), cloudMat);
        puff.scale.set(1.6, 0.62, 1.25);
        puff.position.set((p - 1) * 10, (p % 2) * 2.2, (p % 2) * 4);
        cGroup.add(puff);
      }
      const relX = -220 + i * 55 + (i % 2) * 18;
      const relY = 68 + (i % 4) * 11;
      const relZ = -260 + ((i * 67) % 340);
      cGroup.position.set(relX, relY, relZ);
      scene.add(cGroup);
      clouds.push({ group: cGroup, relX, relY, relZ, speedX: 1.4 + (i % 3) * 0.55, speedZ: 6.5 + (i % 4) * 1.8 });
    }

    const playerGroup = new THREE.Group();
    const hullTiltGroup = new THREE.Group();
    playerGroup.add(hullTiltGroup);
    scene.add(playerGroup);

    const shipModelGroup = new THREE.Group();
    shipModelGroup.rotation.y = -Math.PI / 2;
    shipModelGroup.scale.setScalar(0.34);
    shipModelGroup.position.y = -0.55;
    hullTiltGroup.add(shipModelGroup);

    const navyHullMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const redBootMat = new THREE.MeshLambertMaterial({ color: 0x991b1b });
    const deckGreyMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const whiteSuperMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const bridgeGlassMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const funnelAmberMat = new THREE.MeshLambertMaterial({ color: 0xeab308 });

    const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(118, 3.2, 22), redBootMat);
    lowerHull.position.set(0, 1.4, 0);
    shipModelGroup.add(lowerHull);

    const upperHull = new THREE.Mesh(new THREE.BoxGeometry(122, 5.2, 24), navyHullMat);
    upperHull.position.set(0, 5.4, 0);
    shipModelGroup.add(upperHull);

    const bowBlock = new THREE.Mesh(new THREE.BoxGeometry(18, 3.2, 23.5), navyHullMat);
    bowBlock.position.set(-55, 9.2, 0);
    shipModelGroup.add(bowBlock);

    const cargoDeck = new THREE.Mesh(new THREE.BoxGeometry(92, 0.6, 21.5), deckGreyMat);
    cargoDeck.position.set(-2, 8.2, 0);
    shipModelGroup.add(cargoDeck);

    const exteriorBridgeGroup = new THREE.Group();
    shipModelGroup.add(exteriorBridgeGroup);

    const bridgeTower = new THREE.Mesh(new THREE.BoxGeometry(16, 15, 20), whiteSuperMat);
    bridgeTower.position.set(46, 15.5, 0);
    exteriorBridgeGroup.add(bridgeTower);

    const bridgeHelm = new THREE.Mesh(new THREE.BoxGeometry(17.5, 3.2, 22), whiteSuperMat);
    bridgeHelm.position.set(45.5, 23.5, 0);
    exteriorBridgeGroup.add(bridgeHelm);

    const bridgeWindows = new THREE.Mesh(new THREE.BoxGeometry(17.7, 1.3, 21.2), bridgeGlassMat);
    bridgeWindows.position.set(45.3, 23.6, 0);
    exteriorBridgeGroup.add(bridgeWindows);

    const radarScannerBar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 6.5), funnelAmberMat);
    radarScannerBar.position.set(45.5, 25.8, 0);
    exteriorBridgeGroup.add(radarScannerBar);

    const exhaustPlumes = [];
    const exhaustMat = new THREE.MeshBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.38 });
    [-4.5, 4.5].forEach((fz) => {
      const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 5.5, 10), funnelAmberMat);
      funnel.position.set(50, 26.5, fz);
      shipModelGroup.add(funnel);

      for (let pIdx = 0; pIdx < 3; pIdx++) {
        const plume = new THREE.Mesh(new THREE.CylinderGeometry(1.1 + pIdx * 0.65, 0.8 + pIdx * 0.4, 2.6, 8), exhaustMat);
        plume.position.set(50 + pIdx * 1.5, 30.2 + pIdx * 2.4, fz);
        shipModelGroup.add(plume);
        exhaustPlumes.push({ mesh: plume, baseY: 30.2 + pIdx * 2.4, baseX: 50 + pIdx * 1.5, phase: pIdx * 1.3 });
      }
    });

    const isoColors = [0x0284c7, 0xd97706, 0x059669, 0x991b1b, 0x7c3aed];
    const bayPositions = [-36, -24, -12, 12, 24]; 
    bayPositions.forEach((bx, bIdx) => {
      [-6.5, 0, 6.5].forEach((rz, rIdx) => {
        for (let tier = 0; tier < 2; tier++) {
          const cMat = new THREE.MeshLambertMaterial({ color: isoColors[(bIdx + rIdx + tier) % isoColors.length] });
          const cMesh = new THREE.Mesh(new THREE.BoxGeometry(11.2, 3.2, 3.2), cMat);
          cMesh.position.set(bx, 10.1 + tier * 3.25, rz);
          shipModelGroup.add(cMesh);
        }
      });
    });

    [-6.5, 6.5].forEach((rz, rIdx) => {
      for (let tier = 0; tier < 2; tier++) {
        const sideMesh = new THREE.Mesh(new THREE.BoxGeometry(11.2, 3.2, 3.2), new THREE.MeshLambertMaterial({ color: isoColors[(rIdx + tier) % isoColors.length] }));
        sideMesh.position.set(0, 10.1 + tier * 3.25, rz);
        shipModelGroup.add(sideMesh);
      }
    });

    const bay04Base = new THREE.Mesh(new THREE.BoxGeometry(11.2, 3.2, 3.2), new THREE.MeshLambertMaterial({ color: 0x0284c7 }));
    bay04Base.position.set(0, 10.1, 0);
    shipModelGroup.add(bay04Base);

    const catLower = String(cargo || '').toLowerCase();
    const isPerishable = catLower.includes('perishable') || catLower.includes('banana') || catLower.includes('food');
    const isElectronics = catLower.includes('electronic');
    const activeContainerColor = isPerishable ? 0xf8fafc : isElectronics ? 0x1e3a8a : 0x059669;
    const activeStripeColor = isPerishable ? 0x38bdf8 : isElectronics ? 0x60a5fa : 0xfacc15;

    const userBay04Container = new THREE.Mesh(new THREE.BoxGeometry(11.4, 3.25, 3.25), new THREE.MeshLambertMaterial({ color: activeContainerColor }));
    userBay04Container.position.set(0, 13.35, 0);
    shipModelGroup.add(userBay04Container);
    const userBay04Stripe = new THREE.Mesh(new THREE.BoxGeometry(11.46, 0.48, 3.3), new THREE.MeshBasicMaterial({ color: activeStripeColor }));
    userBay04Stripe.position.set(0, 14.2, 0);
    shipModelGroup.add(userBay04Stripe);

    // --- DIEGETIC CAMERA ANCHORS (Attached to Hull for Accurate Motion Tracking) ---
    const bridgeCamNode = new THREE.Object3D();
    // Lowered Y so foredeck and container stacks sit naturally below the sill line
    bridgeCamNode.position.set(0, 8.1, 3.8);
    hullTiltGroup.add(bridgeCamNode);

    // Look-at slightly below eye-level so horizon bisects the centre window pane
    const bridgeLookAtNode = new THREE.Object3D();
    bridgeLookAtNode.position.set(0, 7.2, -48);
    hullTiltGroup.add(bridgeLookAtNode);

    const foamStreakCount = 110;
    const foamStreaks = [];
    const streakGeo = new THREE.PlaneGeometry(0.45, 7.5);
    streakGeo.rotateX(-Math.PI / 2);
    const streakMat = new THREE.MeshBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.42, depthWrite: false });

    for (let i = 0; i < foamStreakCount; i++) {
      const sMesh = new THREE.Mesh(streakGeo, streakMat);
      const side = i % 2 === 0 ? -1 : 1;
      const laneX = side * (6.2 + Math.random() * 95);
      const offsetZ = (Math.random() - 0.5) * 320;
      sMesh.position.set(laneX, 0.14, offsetZ);
      scene.add(sMesh);
      foamStreaks.push({ mesh: sMesh, baseX: laneX });
    }

    const sprayCount = 160;
    const sprayGeo = new THREE.BufferGeometry();
    const sprayPositions = new Float32Array(sprayCount * 3);
    const sprayVelocities = [];
    for (let i = 0; i < sprayCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      sprayPositions[i * 3] = side * (0.8 + Math.random() * 2.2);
      sprayPositions[i * 3 + 1] = Math.random() * 2.5;
      sprayPositions[i * 3 + 2] = -18.5 + Math.random() * 6.0;
      sprayVelocities.push({
        side, vx: side * (2.5 + Math.random() * 4.5), vy: 3.5 + Math.random() * 4.5, vz: 4.5 + Math.random() * 6.5, life: Math.random()
      });
    }
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPositions, 3));
    const sprayMat = new THREE.PointsMaterial({ color: 0xf0f9ff, size: 0.65, transparent: true, opacity: 0.78 });
    const bowSpraySystem = new THREE.Points(sprayGeo, sprayMat);
    playerGroup.add(bowSpraySystem);

    const wakeTrailCount = 48;
    const wakeTrailParticles = [];
    const wakeRingGeo = new THREE.PlaneGeometry(4.8, 3.6);
    wakeRingGeo.rotateX(-Math.PI / 2);

    const wakeGroup = new THREE.Group();
    const wakePlanes = [];
    [{ z: 19, w: 5.2, l: 10, baseOp: 0.55 }, { z: 29, w: 6.8, l: 12, baseOp: 0.34 }, { z: 41, w: 8.4, l: 14, baseOp: 0.16 }].forEach((seg) => {
      const wGeo = new THREE.PlaneGeometry(seg.w, seg.l);
      wGeo.rotateX(-Math.PI / 2);
      const wMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: seg.baseOp });
      const wMesh = new THREE.Mesh(wGeo, wMat);
      wMesh.position.set(0, 0.16, seg.z);
      wakeGroup.add(wMesh);
      wakePlanes.push({ mesh: wMesh, mat: wMat, baseOp: seg.baseOp });
    });
    playerGroup.add(wakeGroup);

    for (let i = 0; i < wakeTrailCount; i++) {
      const wMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.0,
        depthWrite: false
      });
      const wMesh = new THREE.Mesh(wakeRingGeo, wMat);
      const initialAge = i / wakeTrailCount;
      wMesh.position.set(0, 0.18, 16.5 + initialAge * 135);
      wMesh.scale.set(1 + initialAge * 2.8, 1, 1 + initialAge * 1.6);
      scene.add(wMesh);
      wakeTrailParticles.push({
        mesh: wMesh,
        mat: wMat,
        age: initialAge,
        driftX: (i % 2 === 0 ? 1 : -1) * (0.4 + (i % 5) * 0.18)
      });
    }

    const fairwayWaypoints = [
      { x: 0, z: 0 },
      { x: 0, z: -800 },
      { x: 0, z: -1600 },
      { x: 290, z: -2400 },
      { x: 580, z: -3200 },
      { x: 727, z: -3600 }
    ];

    const obstacles = [];
    const channelBuoys = [];
    const yellowBeaconMaterials = [];

    const rockMat = new THREE.MeshLambertMaterial({ color: 0x475569, flatShading: true });
    const islandVegMat = new THREE.MeshLambertMaterial({ color: 0x1e4620, flatShading: true });
    const buoyRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const buoyGreenMat = new THREE.MeshBasicMaterial({ color: 0x2ecc71 });

    const spawnChannelBuoyPair = (cx, cz, angle = 0, halfWidth = 48) => {
      [ { side: -1, isGreen: true }, { side: 1, isGreen: false } ].forEach((b) => {
        const dx = Math.cos(angle) * halfWidth * b.side;
        const dz = Math.sin(angle) * halfWidth * b.side;
        const bx = cx + dx;
        const bz = cz + dz;
        
        const bGroup = new THREE.Group();
        bGroup.position.set(bx, 0, bz);
        const floatBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 2.2, 10), b.isGreen ? buoyGreenMat : buoyRedMat);
        floatBase.position.y = 1.0;
        bGroup.add(floatBase);
        const topLamp = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 8), b.isGreen ? buoyGreenMat : buoyRedMat);
        topLamp.position.y = 2.6;
        bGroup.add(topLamp);
        scene.add(bGroup);
        channelBuoys.push({ x: bx, z: bz, isPortGreen: b.isGreen, mesh: bGroup });
      });
    };

    [ -200, -600, -1000, -1400 ].forEach((z) => spawnChannelBuoyPair(0, z, 0, 48));

    const rad20 = -0.349;
    spawnChannelBuoyPair(145, -2000, rad20, 52);
    spawnChannelBuoyPair(290, -2400, rad20, 52);
    spawnChannelBuoyPair(436, -2800, rad20, 52);
    spawnChannelBuoyPair(582, -3200, rad20, 52);

    const barrierCape = new THREE.Group();
    barrierCape.position.set(-150, 0, -1650);
    const capeBase = new THREE.Mesh(new THREE.DodecahedronGeometry(55, 1), rockMat);
    capeBase.scale.set(1.4, 0.65, 1.35);
    capeBase.position.y = 4;
    barrierCape.add(capeBase);
    const capeTop = new THREE.Mesh(new THREE.DodecahedronGeometry(36, 1), islandVegMat);
    capeTop.scale.set(1.25, 0.55, 1.2);
    capeTop.position.y = 14;
    barrierCape.add(capeTop);
    scene.add(barrierCape);
    obstacles.push({ mesh: barrierCape, type: 'ISLAND', radius: 65, vx: 0, cooldown: 0 });

    const beaconPole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 5.5, 8), funnelAmberMat);
    beaconPole.position.set(55, 6, 0);
    barrierCape.add(beaconPole);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xf1c40f });
    yellowBeaconMaterials.push(flashMat);
    const flashLamp = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 8), flashMat);
    flashLamp.position.set(55, 9, 0);
    barrierCape.add(flashLamp);

    const createSteamerObstacle = (x, z, vx, triggerZ) => {
      const steamer = new THREE.Group();
      steamer.position.set(x, 0, z);
      steamer.rotation.y = vx > 0 ? Math.PI / 2 : -Math.PI / 2;
      
      const sRed = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.8, 38), redBootMat);
      sRed.position.y = 0.8;
      steamer.add(sRed);
      const sWhite = new THREE.Mesh(new THREE.BoxGeometry(9.0, 3.6, 40), whiteSuperMat);
      sWhite.position.y = 4.0;
      steamer.add(sWhite);
      const sBridge = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.8, 22), whiteSuperMat);
      sBridge.position.set(0, 7.5, 2.5);
      steamer.add(sBridge);
      
      [0, 6.5].forEach((fz) => {
        const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 4.8, 12), funnelAmberMat);
        funnel.position.set(0, 10.5, fz);
        steamer.add(funnel);
      });
      scene.add(steamer);
      return { mesh: steamer, type: 'STEAMER', radius: 18.5, vx, triggerZ, active: false, cooldown: 0, vhfWarned: false };
    };

    obstacles.push(createSteamerObstacle(-350, -2400, 16, -2000));

    const harborGroup = new THREE.Group();
    harborGroup.position.set(simRef.current.targetPortX, 0, -simRef.current.targetDistance);
    harborGroup.rotation.y = rad20; 
    const searchlights = [];

    [-58, 58].forEach((lx) => {
      const lhGroup = new THREE.Group();
      lhGroup.position.set(lx, 0, 0);
      const baseRock = new THREE.Mesh(new THREE.DodecahedronGeometry(12, 1), rockMat);
      baseRock.scale.set(1.4, 0.5, 1.4);
      baseRock.position.y = 1.5;
      lhGroup.add(baseRock);
      const towerLower = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.6, 16, 12), whiteSuperMat);
      towerLower.position.y = 10;
      lhGroup.add(towerLower);
      const towerMid = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.6, 12, 12), redBootMat);
      towerMid.position.y = 24;
      lhGroup.add(towerMid);
      const lanternRoom = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 5, 12), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      lanternRoom.position.y = 32.5;
      lhGroup.add(lanternRoom);
      const beamGeo = new THREE.ConeGeometry(7, 55, 16, 1, true);
      beamGeo.translate(0, -27.5, 0);
      beamGeo.rotateX(Math.PI / 2);
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.22, side: THREE.DoubleSide });
      const beamMesh = new THREE.Mesh(beamGeo, beamMat);
      beamMesh.position.y = 32.5;
      lhGroup.add(beamMesh);
      searchlights.push(beamMesh);
      harborGroup.add(lhGroup);
    });

    for (let bx = -42; bx <= 42; bx += 14) {
      const buoy = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 8), buoyGreenMat);
      buoy.position.set(bx, 0.6, 0);
      harborGroup.add(buoy);
    }
    scene.add(harborGroup);

    const onKeyDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') keysRef.current.w = true;
      if (k === 's' || e.key === 'ArrowDown') keysRef.current.s = true;
      if (k === 'a' || e.key === 'ArrowLeft') keysRef.current.a = true;
      if (k === 'd' || e.key === 'ArrowRight') keysRef.current.d = true;
      if (k === 'q') keysRef.current.q = true;
      if (k === 'e') keysRef.current.e = true;
      if (k === 'h' && !e.repeat) triggerHornSignal();
      if (e.code === 'Space' || e.key === ' ') keysRef.current.space = true;
      
      if (k === '1') switchCameraMode(1);
      if (k === '2') switchCameraMode(2);
      if (k === '3') switchCameraMode(3);
      if (k === '4') switchCameraMode(4);
    };

    const onKeyUp = (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') keysRef.current.w = false;
      if (k === 's' || e.key === 'ArrowDown') keysRef.current.s = false;
      if (k === 'a' || e.key === 'ArrowLeft') keysRef.current.a = false;
      if (k === 'd' || e.key === 'ArrowRight') keysRef.current.d = false;
      if (k === 'q') keysRef.current.q = false;
      if (k === 'e') keysRef.current.e = false;
      if (e.code === 'Space' || e.key === ' ') keysRef.current.space = false;
    };

    const onContextMenu = (e) => e.preventDefault();
    const onMouseDown = (e) => {
      if (e.button === 2) {
        camOrbitRef.current.isRightDown = true;
        camOrbitRef.current.lastX = e.clientX;
        camOrbitRef.current.lastY = e.clientY;
      }
    };
    const onMouseMove = (e) => {
      if (!camOrbitRef.current.isRightDown) return;
      const dx = e.clientX - camOrbitRef.current.lastX;
      const dy = e.clientY - camOrbitRef.current.lastY;
      camOrbitRef.current.lastX = e.clientX;
      camOrbitRef.current.lastY = e.clientY;
      camOrbitRef.current.yawOffset -= dx * 0.007;
      camOrbitRef.current.pitchOffset = Math.max(-6, Math.min(26, camOrbitRef.current.pitchOffset + dy * 0.08));
    };
    const onMouseUp = (e) => {
      if (e.button === 2) camOrbitRef.current.isRightDown = false;
    };
    const onWheel = (e) => {
      camOrbitRef.current.zoomDist = Math.max(18, Math.min(68, camOrbitRef.current.zoomDist + e.deltaY * 0.025));
    };

    container.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    container.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let animId;
    let hudTimer = 0;

    const OMEGA_LONG = (Math.PI * 2) / 14.3;  
    const OMEGA_MID = (Math.PI * 2) / 5.7;    
    const OMEGA_CHOP = (Math.PI * 2) / 1.9;   
    const evaluateOceanSurfaceY = (worldX, worldZ, t, amp) => {
      const longWave = Math.sin(worldX * 0.024 + worldZ * 0.019 + t * OMEGA_LONG) * (amp * 0.62);
      const midWave = Math.cos(worldX * 0.041 - worldZ * 0.053 + t * OMEGA_MID) * (amp * 0.31);
      const microChop = Math.sin((worldX + worldZ) * 0.11 + t * OMEGA_CHOP) * (amp * 0.12);
      return longWave + midWave + microChop;
    };

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const s = simRef.current;

      const beaconFlashOn = Math.floor(elapsed * 4) % 2 === 0;
      yellowBeaconMaterials.forEach((m) => { m.color.setHex(beaconFlashOn ? 0xfacc15 : 0x422006); });

      const currentW = weatherRef.current;
      const isCyclone = currentW === 'CYCLONE IMMINENT';
      const isDeteriorating = currentW === 'DETERIORATING';

      const targetSkyHex = isCyclone ? 0x0f1a26 : isDeteriorating ? 0x3b4d5e : 0x5da9e9;
      scene.background.lerp(new THREE.Color(targetSkyHex), dt * 1.8);
      scene.fog.color.lerp(new THREE.Color(targetSkyHex), dt * 1.8);
      scene.fog.density = THREE.MathUtils.lerp(scene.fog.density, isCyclone ? 0.0016 : isDeteriorating ? 0.0011 : 0.00065, dt * 1.8);

      const targetWaterHex = isCyclone ? 0x0f293d : isDeteriorating ? 0x244c66 : 0x1570bf;
      waterMat.color.lerp(new THREE.Color(targetWaterHex), dt * 1.8);

      const targetRainOpacity = isCyclone ? 0.7 : isDeteriorating ? 0.35 : 0.0;
      rainMat.opacity = THREE.MathUtils.lerp(rainMat.opacity, targetRainOpacity, dt * 2.0);

      const targetWaveAmp = isCyclone ? 1.4 : isDeteriorating ? 0.8 : 0.4;
      s.waveAmp = THREE.MathUtils.lerp(s.waveAmp, targetWaveAmp, dt * 1.8);
      const waveAmp = s.waveAmp;

      searchlights.forEach((beam, idx) => {
        beam.rotation.y = elapsed * (idx === 0 ? 1.2 : -1.2);
      });

      channelBuoys.forEach((cb, i) => {
        cb.mesh.position.y = Math.sin(elapsed * 2.4 + i) * (waveAmp * 0.45);
      });

      const shipWorldX = playerGroup.position.x;
      const shipWorldZ = playerGroup.position.z;

      waterMesh.position.x = shipWorldX;
      waterMesh.position.z = shipWorldZ;

      const posAttr = waterGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const wx = posAttr.getX(i) + shipWorldX;
        const wz = posAttr.getZ(i) + shipWorldZ;
        posAttr.setY(i, evaluateOceanSurfaceY(wx, wz, elapsed, waveAmp));
      }
      posAttr.needsUpdate = true;

      wakeTrailParticles.forEach((wp) => {
        wp.age += dt * 0.26;
        if (wp.age >= 1.0) {
          wp.age %= 1.0;
          wp.mesh.position.x = shipWorldX + (Math.random() - 0.5) * 1.4 - Math.sin(THREE.MathUtils.degToRad(s.rollAngle)) * 0.8;
          wp.mesh.position.z = shipWorldZ + 16.0;
        }
        wp.mesh.position.x += wp.driftX * dt * 2.2;
        wp.mesh.position.y = evaluateOceanSurfaceY(wp.mesh.position.x, wp.mesh.position.z, elapsed, waveAmp) + 0.14;
        wp.mesh.scale.set(1 + wp.age * 3.6, 1, 1 + wp.age * 2.1);
        wp.mat.opacity = Math.sin(wp.age * Math.PI) * (1 - wp.age * 0.68) * 0.52;
      });

      streakMat.opacity = isCyclone ? 0.62 : isDeteriorating ? 0.48 : 0.36;
      foamStreaks.forEach((fs) => {
        if (fs.mesh.position.z - shipWorldZ > 155) {
          fs.mesh.position.z = shipWorldZ - 165 - Math.random() * 35;
          const side = fs.baseX < 0 ? -1 : 1;
          fs.mesh.position.x = shipWorldX + side * (6.2 + Math.random() * 95);
        }
        fs.mesh.position.y = evaluateOceanSurfaceY(fs.mesh.position.x, fs.mesh.position.z, elapsed, waveAmp) + 0.12;
      });

      clouds.forEach((cl) => {
        cl.relX += cl.speedX * dt;
        cl.relZ += cl.speedZ * dt;
        if (cl.relX > 260) cl.relX = -260;
        if (cl.relZ > 190) cl.relZ = -310;
        cl.group.position.set(shipWorldX + cl.relX, cl.relY, shipWorldZ + cl.relZ);
      });

      if (rainSystem && rainMat.opacity > 0.01) {
        rainSystem.position.copy(playerGroup.position);
        const rPos = rainSystem.geometry.attributes.position;
        for (let i = 1; i < rPos.count * 3; i += 3) {
          rPos.array[i] -= 58 * dt;
          if (rPos.array[i] < 0) rPos.array[i] = 65;
        }
        rPos.needsUpdate = true;
      }

      if (!s.isCapsized && !s.isFinished) {
        if (keysRef.current.space) {
          s.throttle = THREE.MathUtils.lerp(s.throttle, 0, 3.2 * dt);
          s.speed = THREE.MathUtils.lerp(s.speed, 0, 2.2 * dt);
          s.rollVelocity *= Math.pow(0.4, dt);
        } else {
          if (keysRef.current.w) {
            s.throttle = Math.min(s.maxSpeedCap, s.throttle + 22 * dt);
          }
          if (keysRef.current.s) {
            if (s.throttle > 0) {
              s.throttle = Math.max(0, s.throttle - 45 * dt);
            } else {
              s.throttle = Math.max(-12, s.throttle - 14 * dt);
            }
          }
        }
        if (s.throttle > s.maxSpeedCap) s.throttle = s.maxSpeedCap;
        s.speed += (s.throttle - s.speed) * 1.5 * dt;

        const rudderSpeed = 48;
        if (keysRef.current.a) {
          s.rudderAngle = Math.min(35, s.rudderAngle + rudderSpeed * dt);
        } else if (keysRef.current.d) {
          s.rudderAngle = Math.max(-35, s.rudderAngle - rudderSpeed * dt);
        } else {
          s.rudderAngle *= Math.pow(0.25, dt);
        }

        if (keysRef.current.q) {
          s.thrusterForce = 1;
        } else if (keysRef.current.e) {
          s.thrusterForce = -1;
        } else if (!thrusterDraggingRef.current) {
          s.thrusterForce *= Math.pow(0.08, dt);
          if (Math.abs(s.thrusterForce) < 0.02) s.thrusterForce = 0;
        }

        const effectiveSpeedFactor = Math.max(0.22, Math.abs(s.speed) / 35) * (s.speed >= 0 ? 1 : -0.5);
        const rudderYaw = (s.rudderAngle / 35) * 0.68 * effectiveSpeedFactor;
        const thrusterYaw = s.thrusterForce * 0.36;
        const targetYawRate = rudderYaw + thrusterYaw;
        s.yawRate += (targetYawRate - s.yawRate) * (1.8 / s.dynamicWeightFactor) * dt;
        s.heading += s.yawRate * dt;

        const speedRatio = Math.abs(s.speed) / 32;
        const centrifugalRollTorque = rudderYaw * speedRatio * 78 * s.dynamicWeightFactor;
        const rollAmp = isCyclone ? 9.8 : isDeteriorating ? 5.0 : 1.7;
        const swellTorque = Math.sin(elapsed * OMEGA_LONG) * (rollAmp * 0.62);
        
        s.rollVelocity += (centrifugalRollTorque + swellTorque - s.rollAngle * 2.4 - s.rollVelocity * 1.65) * dt;
        s.rollAngle += s.rollVelocity * dt * 12;

        if (Math.abs(s.rollAngle) >= CAPSIZE_DEG) {
          s.isCapsized = true;
          s.health = 0;
          setHud((prev) => ({
            ...prev, status: 'CAPSIZED', health: 0, rollDeg: Math.round(Math.abs(s.rollAngle)),
            failReason: 'VESSEL CAPSIZED! Turned too sharply at high speed for cargo weight.'
          }));
        }

        const forwardStep = s.speed * 0.65 * dt;
        const lateralBowPush = -s.thrusterForce * 4.2 * dt;
        playerGroup.position.x += -Math.sin(s.heading) * forwardStep + Math.cos(s.heading) * lateralBowPush;
        playerGroup.position.z += -Math.cos(s.heading) * forwardStep - Math.sin(s.heading) * lateralBowPush;
        playerGroup.rotation.y = s.heading;

        hullTiltGroup.rotation.z = THREE.MathUtils.degToRad(s.rollAngle);
        hullTiltGroup.position.y = Math.sin(elapsed * OMEGA_LONG + 0.4) * (waveAmp * 0.34) + Math.cos(elapsed * OMEGA_MID) * (waveAmp * 0.18);
        hullTiltGroup.rotation.x = Math.cos(elapsed * OMEGA_MID) * (isCyclone ? 3.5 : isDeteriorating ? 1.9 : 0.85) * 0.01;

        s.distance = Math.min(Math.abs(s.targetDistance), Math.abs(playerGroup.position.z));

        obstacles.forEach((obs) => {
          if (obs.type === 'STEAMER') {
             if (obs.triggerZ && !obs.active) {
                if (playerGroup.position.z < obs.triggerZ) {
                   obs.active = true;
                }
             }
             if (obs.active && obs.vx !== 0) {
                obs.mesh.position.x += obs.vx * dt;
             }
          }

          const dx = playerGroup.position.x - obs.mesh.position.x;
          const dz = playerGroup.position.z - obs.mesh.position.z;
          const dist = Math.hypot(dx, dz);

          if (obs.type === 'STEAMER' && obs.active && !obs.vhfWarned && dz > 0 && dz < 150 && Math.abs(dx) < 120) {
            obs.vhfWarned = true;
            s.vhfAlertTimer = 6.0;
            s.vhfMessage = '📻 CH-16 SECTOR ALERT: Commercial steamer crossing fairway. YIELD REQUIRED PER RULE 15.';
          }

          const minSep = obs.radius + 6.2;
          if (dist < minSep) {
            const nx = dx / (dist || 1);
            const nz = dz / (dist || 1);
            playerGroup.position.x += nx * (minSep - dist) * 0.85;
            playerGroup.position.z += nz * (minSep - dist) * 0.85;

            if (obs.cooldown <= 0) {
              obs.cooldown = 1.2;
              const impactSpeed = Math.max(10, Math.abs(s.speed));
              const speedFactor = Math.min(2.0, impactSpeed / 20);
              const damage = Math.round(35 * speedFactor);
              s.health = Math.max(0, s.health - damage);
              s.yawRate += (nx >= 0 ? -1 : 1) * 0.85 * speedFactor;
              s.rollVelocity += (nx >= 0 ? -1 : 1) * 16 * speedFactor;
              s.rollAngle += (nx >= 0 ? -1 : 1) * 14 * speedFactor;

              s.speed = -Math.max(6, impactSpeed * 0.4);
              s.throttle = Math.min(0, s.throttle);
              s.cameraShake = 1.6 + speedFactor * 1.2;

              if (s.health <= 0) {
                s.isCapsized = true;
                setHud((prev) => ({
                  ...prev,
                  status: 'SUNK',
                  health: 0,
                  failReason: obs.type === 'ISLAND'
                    ? 'VESSEL AGROUND! Catastrophic hull breach on Cape Reef.'
                    : 'COLLISION AT SEA! Hull integrity compromised.'
                }));
              }
            }
          }
        });

        const distToGateCenter = Math.hypot(playerGroup.position.x - s.targetPortX, playerGroup.position.z - s.targetDistance);
        if (playerGroup.position.z <= s.targetDistance + 15 && distToGateCenter < 80) {
          s.isFinished = true;
          setHud((prev) => ({ ...prev, status: 'CLEARED', progress: 100, health: Math.round(s.health) }));
        }
      } else if (s.isCapsized) {
        s.rollAngle += ((s.rollAngle >= 0 ? 115 : -115) - s.rollAngle) * 2.2 * dt;
        hullTiltGroup.rotation.z = THREE.MathUtils.degToRad(s.rollAngle);
        hullTiltGroup.position.y -= 1.8 * dt;
        s.speed *= 0.95;
      }

      // --- CAMERA DIRECTOR ---
      const mId = cameraModeRef.current;
      const orb = camOrbitRef.current;
      const isBridgeCam = mId === 2;

      if (isBridgeCam) {
        if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
        exteriorBridgeGroup.visible = false;

        // Full kinematic coupling: copy world position AND orientation from the hull-parented node
        // so the bow and sea horizon both tilt authentically with every roll/pitch of the vessel
        const camPos = new THREE.Vector3();
        const camQuat = new THREE.Quaternion();
        bridgeCamNode.getWorldPosition(camPos);
        bridgeCamNode.getWorldQuaternion(camQuat);
        camera.position.copy(camPos);
        camera.quaternion.copy(camQuat);
      } else {
        if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
        exteriorBridgeGroup.visible = true;

        if (mId === 1) { // CHASE
          const totalCamAngle = s.heading + orb.yawOffset;
          camera.position.lerp(new THREE.Vector3(
            playerGroup.position.x + Math.sin(totalCamAngle) * orb.zoomDist,
            Math.max(3.5, 15.5 + orb.pitchOffset),
            playerGroup.position.z + Math.cos(totalCamAngle) * orb.zoomDist
          ), 8.0 * dt);
          camera.lookAt(playerGroup.position.x, 3.5, playerGroup.position.z);
        } else if (mId === 3) { // FLYBY
          const flyZ = ((elapsed * 12) % 72) - 36;
          camera.position.lerp(new THREE.Vector3(playerGroup.position.x + 22, 4.0, playerGroup.position.z - flyZ), 6.0 * dt);
          camera.lookAt(playerGroup.position.x, 4.5, playerGroup.position.z - 4);
        } else { // ORBIT
          camera.position.lerp(new THREE.Vector3(
            playerGroup.position.x + Math.sin(orb.yawOffset) * orb.zoomDist,
            Math.max(4.0, 14.0 + orb.pitchOffset),
            playerGroup.position.z + Math.cos(orb.yawOffset) * orb.zoomDist
          ), 8.0 * dt);
          camera.lookAt(playerGroup.position.x, 4.5, playerGroup.position.z);
        }
      }

      if (s.cameraShake > 0) {
        camera.position.x += (Math.random() - 0.5) * s.cameraShake * 2.2;
        camera.position.y += (Math.random() - 0.5) * s.cameraShake * 2.2;
        s.cameraShake = Math.max(0, s.cameraShake - 3.5 * dt);
      }

      // --- 10Hz TELEMETRY ---
      hudTimer += dt;
      if (hudTimer > 0.1) {
        hudTimer = 0;
        const absRoll = Math.round(Math.abs(s.rollAngle));
        let warnMsg = '';
        if (absRoll >= 24) warnMsg = '🚨 CRITICAL HEEL: COUNTER-RUDDER OR REDUCE SPEED';
        else if (absRoll >= 16) warnMsg = '⚠️ ELEVATED HEEL ANGLE — EASE RUDDER INPUT';

        const pz = playerGroup.position.z;
        let chanNotice = '';
        if (pz > -1200) {
          chanNotice = '🧭 SECTOR 1: COASTAL DEPARTURE — FOLLOW FAIRWAY BUOYS';
        } else if (pz > -2000) {
          chanNotice = '↪️ SECTOR 2: REEF CAPE — PREPARE 20° STARBOARD HELM ADJUSTMENT';
        } else if (pz > -3200) {
          chanNotice = '⚠️ SECTOR 3: COLREGs RULE 15 — CROSSING VESSEL AHEAD, MAINTAIN SAFE PASSAGE';
        } else {
          chanNotice = '↩️ SECTOR 4: FINAL APPROACH — ALIGN FOR HARBOR BREAKWATER LIGHTHOUSES';
        }

        const RADAR_RANGE = 1200;
        const cosH = Math.cos(s.heading);
        const sinH = Math.sin(s.heading);
        
        const toRadarCoords = (wx, wz, color, size = 5) => {
          const dx = wx - playerGroup.position.x;
          const dz = wz - playerGroup.position.z;
          const rx = dx * cosH - dz * sinH;
          const rz = dx * sinH + dz * cosH;
          const dist = Math.hypot(rx, rz);
          if (dist > RADAR_RANGE) return null;
          return { x: (rx / RADAR_RANGE) * 72, y: (rz / RADAR_RANGE) * 72, color, size };
        };

        const blips = [];
        obstacles.forEach((obs) => {
          if (obs.type === 'STEAMER' && !obs.active) return;
          const b = toRadarCoords(obs.mesh.position.x, obs.mesh.position.z, obs.type === 'STEAMER' ? '#ef4444' : '#f1c40f', obs.type === 'STEAMER' ? 6 : 8.5);
          if (b) blips.push(b);
        });

        channelBuoys.forEach((cb) => {
          const b = toRadarCoords(cb.x, cb.z, cb.isPortGreen ? '#2ecc71' : '#f87171', 3.5);
          if (b) blips.push(b);
        });

        [-58, 0, 58].forEach((lx) => {
          const bx = s.targetPortX + Math.cos(rad20) * lx;
          const bz = s.targetDistance + Math.sin(rad20) * lx;
          const hb = toRadarCoords(bx, bz, '#38bdf8', lx === 0 ? 7 : 5.5);
          if (hb) blips.push(hb);
        });

        const radarWps = fairwayWaypoints.map((wp) => {
          const rx = (wp.x - playerGroup.position.x) * cosH - (wp.z - playerGroup.position.z) * sinH;
          const rz = (wp.x - playerGroup.position.x) * sinH + (wp.z - playerGroup.position.z) * cosH;
          return { x: 75 + (rx / RADAR_RANGE) * 72, y: 75 + (rz / RADAR_RANGE) * 72 };
        });

        const normHeading = ((Math.round(-THREE.MathUtils.radToDeg(s.heading)) % 360) + 360) % 360;
        const computedRpm = Math.min(120, Math.round((Math.abs(s.speed) / 55) * 120));
        setThrusterInput(s.thrusterForce);

        setHud((prev) => ({
          ...prev,
          speed: Math.round(s.speed),
          throttle: Math.round((s.throttle / s.maxSpeedCap) * 100),
          rpm: computedRpm,
          rudder: Math.round(s.rudderAngle),
          rollDeg: absRoll,
          signedRollDeg: Math.round(s.rollAngle),
          headingDeg: normHeading,
          health: Math.round(s.health),
          progress: Math.min(100, Math.round((s.distance / Math.abs(s.targetDistance)) * 100)),
          warning: warnMsg,
          channelNotice: chanNotice,
          vhfAlert: s.vhfAlertTimer > 0 ? s.vhfMessage : '',
          radarBlips: blips,
          radarWaypoints: radarWps
        }));
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      container.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      
      scene.traverse((object) => {
        if (object.isMesh) {
          if (object.geometry) object.geometry.dispose();
          if (object.material) {
            if (Array.isArray(object.material)) object.material.forEach((mat) => mat.dispose());
            else object.material.dispose();
          }
        }
      });
      renderer.dispose();
    };
  }, [weightKg]);

  const isCriticalHeel = hud.rollDeg >= 24;
  const isCautionHeel = hud.rollDeg >= 15 && hud.rollDeg < 24;
  const rollColor = isCriticalHeel ? '#ef4444' : isCautionHeel ? '#f1c40f' : '#2ecc71';
  const heelStatusTag = isCriticalHeel ? '[CRITICAL]' : isCautionHeel ? '[CAUTION]' : '[STABLE]';
  const speedKnots = (Math.abs(hud.speed) * 0.54).toFixed(1);
  const rpmNeedleAngle = -120 + (hud.rpm / 120) * 240;
  const rudderNeedleAngle = (-hud.rudder / 35) * 90;

  // Common Nav Metrics to share between floating and embedded states
  const navMetricsContent = (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: 9.5, color: '#94a3b8', fontWeight: 700, letterSpacing: 0.8 }}>PROPULSION / SPEED</div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', whiteSpace: 'nowrap' }}>
          <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 16, fontWeight: 'bold', color: hud.speed < 0 ? '#ef4444' : '#38bdf8' }}>
            {hud.speed < 0 ? '-' : ''}{speedKnots} KTS
          </span>
          <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 11, color: '#64748b', fontWeight: 'bold' }}>({hud.speed} KM/H)</span>
        </div>
        <div style={{ width: '100%', height: 7, background: 'rgba(255, 255, 255, 0.08)', borderRadius: 4, overflow: 'hidden' }}>
          <div style={{ width: `${Math.min(100, (Math.abs(hud.speed) / 55) * 100)}%`, height: '100%', background: hud.speed < 0 ? '#ef4444' : '#38bdf8', transition: 'width 0.1s linear' }} />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderLeft: '1px solid rgba(255, 255, 255, 0.08)', borderRight: '1px solid rgba(255, 255, 255, 0.08)', padding: '0 22px' }}>
        <div style={{ fontSize: 9.5, color: '#94a3b8', fontWeight: 700, letterSpacing: 0.8 }}>HELM ANGLE</div>
        <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 14, fontWeight: 'bold', whiteSpace: 'nowrap', color: hud.rudder > 0 ? '#2ecc71' : hud.rudder < 0 ? '#f1c40f' : '#e2e8f0' }}>
          {hud.rudder > 0 ? `PORT ${hud.rudder}°` : hud.rudder < 0 ? `STARBOARD ${Math.abs(hud.rudder)}°` : 'MIDSHIPS 0°'}
        </div>
        <div style={{ position: 'relative', width: '100%', height: 7, background: 'rgba(255, 255, 255, 0.08)', borderRadius: 4, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, background: '#ffffff', transform: 'translateX(-50%)', zIndex: 2 }} />
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: hud.rudder >= 0 ? `${50 - (hud.rudder / 35) * 50}%` : '50%', width: `${(Math.abs(hud.rudder) / 35) * 50}%`, background: hud.rudder >= 0 ? '#2ecc71' : '#f1c40f', transition: 'all 0.08s linear' }} />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: 9.5, color: '#94a3b8', fontWeight: 700, letterSpacing: 0.8 }}>HEEL / INCLINOMETER</div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', whiteSpace: 'nowrap' }}>
          <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 14, fontWeight: 'bold', color: rollColor }}>{hud.rollDeg}° / {CAPSIZE_DEG}° LIMIT</span>
          <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 10, fontWeight: 'bold', color: rollColor }}>{heelStatusTag}</span>
        </div>
        <div style={{ width: '100%', height: 7, background: 'rgba(255, 255, 255, 0.08)', border: `1px solid ${isCriticalHeel ? '#ef4444' : 'rgba(255, 255, 255, 0.08)'}`, borderRadius: 4, overflow: 'hidden' }}>
          <div style={{ width: `${Math.min(100, (hud.rollDeg / CAPSIZE_DEG) * 100)}%`, height: '100%', background: rollColor, transition: 'width 0.08s linear, background 0.15s ease' }} />
        </div>
      </div>
    </>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 10050, background: '#050811', fontFamily: "'Inter', sans-serif", userSelect: 'none' }}>
      <style>{`
        @keyframes radarSweepSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes criticalHeelPulse { 0%, 100% { opacity: 0.85; } 50% { opacity: 0.25; } }
        @keyframes criticalBannerPulse { 0%, 100% { transform: translateX(-50%) scale(1); box-shadow: 0 0 18px rgba(239, 68, 68, 0.45); } 50% { transform: translateX(-50%) scale(1.02); box-shadow: 0 0 32px rgba(239, 68, 68, 0.85); } }
      `}</style>

      <div ref={mountRef} style={{ width: '100vw', height: '100vh' }} />

      {/* DIEGETIC 2D PANORAMIC WHEELHOUSE OVERLAY (MODE 2) */}
      {cameraMode === 2 && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 10012, pointerEvents: 'none', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

          {/* CEILING VISOR — deep overhang with metallic drip edge */}
          <div style={{ width: '100%', height: '6%', background: 'linear-gradient(180deg, #060c16 0%, #0b121e 80%, #131f30 100%)', borderBottom: '2px solid #1e2d42' }} />

          {/* PANORAMIC WINDOW BAND + FRAMING */}
          <div style={{ flex: 1, display: 'flex', position: 'relative' }}>

            {/* PORT STRUCTURAL COLUMN */}
            <div style={{ width: '2%', background: 'linear-gradient(90deg, #060c16 0%, #0d1826 60%, #111f30 100%)', borderRight: '1px solid rgba(255,255,255,0.06)' }} />

            {/* PORT WINDOW PANE — glass reflection tint */}
            <div style={{
              flex: 1,
              background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.05) 0%, transparent 45%)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderTop: 'none',
              borderBottom: 'none',
              position: 'relative',
            }}>
              {/* subtle vertical glare streak */}
              <div style={{ position: 'absolute', top: 0, left: '30%', width: 1, height: '100%', background: 'linear-gradient(180deg, transparent 0%, rgba(255,255,255,0.04) 40%, transparent 100%)' }} />
            </div>

            {/* CENTER-PORT MULLION */}
            <div style={{ width: 7, background: 'linear-gradient(90deg, #0d1826 0%, #1e293b 50%, #0d1826 100%)', borderLeft: '1px solid rgba(255,255,255,0.07)', borderRight: '1px solid rgba(0,0,0,0.6)' }} />

            {/* CENTER (MAIN) WINDOW PANE */}
            <div style={{
              flex: 2.2,
              background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.05) 0%, transparent 45%)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderTop: 'none',
              borderBottom: 'none',
              position: 'relative',
            }}>
              <div style={{ position: 'absolute', top: 0, left: '28%', width: 1, height: '100%', background: 'linear-gradient(180deg, transparent 0%, rgba(255,255,255,0.045) 45%, transparent 100%)' }} />
            </div>

            {/* CENTER-STARBOARD MULLION */}
            <div style={{ width: 7, background: 'linear-gradient(90deg, #0d1826 0%, #1e293b 50%, #0d1826 100%)', borderLeft: '1px solid rgba(255,255,255,0.07)', borderRight: '1px solid rgba(0,0,0,0.6)' }} />

            {/* STARBOARD WINDOW PANE */}
            <div style={{
              flex: 1,
              background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.05) 0%, transparent 45%)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderTop: 'none',
              borderBottom: 'none',
              position: 'relative',
            }}>
              <div style={{ position: 'absolute', top: 0, left: '35%', width: 1, height: '100%', background: 'linear-gradient(180deg, transparent 0%, rgba(255,255,255,0.04) 40%, transparent 100%)' }} />
            </div>

            {/* STARBOARD STRUCTURAL COLUMN */}
            <div style={{ width: '2%', background: 'linear-gradient(90deg, #111f30 0%, #0d1826 40%, #060c16 100%)', borderLeft: '1px solid rgba(255,255,255,0.06)' }} />
          </div>

          {/* CONSOLE LEDGE — the physical dashboard surface */}
          <div style={{ width: '100%', height: '29%', background: 'linear-gradient(180deg, #1a2538 0%, #111827 100%)', borderTop: '3px solid #2a3d55', display: 'flex', justifyContent: 'space-between', alignItems: 'stretch', padding: '0', boxSizing: 'border-box', position: 'relative' }}>

            {/* ── LEFT WING (27%): RADAR SCOPE + BOW THRUSTER JOYSTICK & HORN ── */}
            <div style={{ width: '27%', height: '100%', background: 'linear-gradient(180deg, #0a1420 0%, #0d1826 100%)', borderRight: '2px solid #2a3d55', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', boxSizing: 'border-box', pointerEvents: 'auto' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', height: '100%', flex: 1 }}>
                <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 8.5, color: '#38bdf8', fontWeight: 700, letterSpacing: 1 }}>RADAR / ARPA</span>
                  <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 8, color: '#64748b' }}>3.0 NM</span>
                </div>
                <div style={{ position: 'relative', height: '74%', aspectRatio: '1 / 1', background: 'radial-gradient(circle, rgba(14, 34, 56, 0.78) 0%, rgba(4, 10, 20, 0.96) 100%)', borderRadius: '50%', border: '1px solid rgba(56, 189, 248, 0.28)', overflow: 'hidden' }}>
                  <div style={{ position: 'absolute', inset: '18%', borderRadius: '50%', border: '1px dashed rgba(56, 189, 248, 0.2)' }} />
                  <div style={{ position: 'absolute', inset: '40%', borderRadius: '50%', border: '1px dashed rgba(56, 189, 248, 0.15)' }} />
                  <svg viewBox="0 0 150 150" preserveAspectRatio="xMidYMid meet" style={{ position: 'absolute', width: '100%', height: '100%', inset: 0, pointerEvents: 'none' }}>
                    {hud.radarWaypoints.length > 1 && (
                      <polyline fill="none" stroke="rgba(56, 189, 248, 0.6)" strokeWidth="2" strokeDasharray="3 3" points={hud.radarWaypoints.map((p) => `${p.x},${p.y}`).join(' ')} />
                    )}
                  </svg>
                  <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'conic-gradient(from 0deg, rgba(56, 189, 248, 0.32) 0deg, transparent 55deg, transparent 360deg)', animation: 'radarSweepSpin 3.2s linear infinite' }} />
                  {hud.radarBlips.map((b, idx) => (
                    <div key={idx} style={{ position: 'absolute', left: `${(b.x / 150) * 100}%`, top: `${(b.y / 150) * 100}%`, width: b.size, height: b.size, borderRadius: '50%', background: b.color, boxShadow: `0 0 6px ${b.color}`, transform: 'translate(-50%, -50%)' }} />
                  ))}
                  <div style={{ position: 'absolute', left: '50%', top: '50%', width: 6, height: 6, borderRadius: '50%', background: '#ffffff', transform: 'translate(-50%, -50%)' }} />
                </div>
                <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', fontFamily: "'Space Mono', monospace", fontSize: 8 }}>
                  <span style={{ color: '#64748b' }}>HDG <strong style={{ color: '#38bdf8' }}>{hud.headingDeg.toString().padStart(3, '0')}°</strong></span>
                  <span style={{ color: '#64748b' }}>SPD <strong style={{ color: '#2ecc71' }}>{speedKnots}kt</strong></span>
                </div>
              </div>

              {/* BOW THRUSTER JOYSTICK & COLREGs HORN */}
              <div
                style={{
                  width: 112,
                  height: '100%',
                  background: '#070e18',
                  border: activeTourId === 'thruster' ? '2px solid #38bdf8' : '1px solid #1e293b',
                  boxShadow: activeTourId === 'thruster' ? '0 0 24px rgba(56, 189, 248, 0.75)' : 'none',
                  borderRadius: 10,
                  padding: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  transition: 'all 0.2s ease'
                }}
              >
                <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 8, color: '#38bdf8', fontWeight: 700, letterSpacing: 0.5, textAlign: 'center' }}>
                  BOW THRUSTER
                </div>

                <div
                  onMouseDown={(e) => {
                    thrusterDraggingRef.current = true;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const relX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                    simRef.current.thrusterForce = Math.max(-1, Math.min(1, -relX));
                  }}
                  onMouseMove={(e) => {
                    if (!thrusterDraggingRef.current) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const relX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                    simRef.current.thrusterForce = Math.max(-1, Math.min(1, -relX));
                  }}
                  onMouseUp={() => {
                    thrusterDraggingRef.current = false;
                    simRef.current.thrusterForce = 0;
                  }}
                  onMouseLeave={() => {
                    if (thrusterDraggingRef.current) {
                      thrusterDraggingRef.current = false;
                      simRef.current.thrusterForce = 0;
                    }
                  }}
                  title="Drag Left/Right or Hold [Q] / [E] for Bow Thruster"
                  style={{
                    position: 'relative',
                    width: 68,
                    height: 68,
                    borderRadius: '50%',
                    background: 'radial-gradient(circle, #1e293b 0%, #090f1a 100%)',
                    border: `2px solid ${Math.abs(thrusterInput) > 0.05 ? '#38bdf8' : '#334155'}`,
                    cursor: 'grab',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: 'inset 0 4px 10px rgba(0,0,0,0.85)'
                  }}
                >
                  <span style={{ position: 'absolute', left: 5, fontSize: 7.5, fontFamily: "'Space Mono', monospace", color: '#2ecc71', fontWeight: 700 }}>P</span>
                  <span style={{ position: 'absolute', right: 5, fontSize: 7.5, fontFamily: "'Space Mono', monospace", color: '#facc15', fontWeight: 700 }}>S</span>
                  <div
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: 'radial-gradient(circle at 35% 35%, #64748b, #0f172a)',
                      border: '2px solid #94a3b8',
                      boxShadow: '0 4px 8px rgba(0,0,0,0.8)',
                      transform: `translateX(${-thrusterInput * 18}px)`,
                      transition: thrusterDraggingRef.current ? 'none' : 'transform 0.1s ease'
                    }}
                  />
                </div>

                <div style={{ display: 'flex', gap: 4, width: '100%' }}>
                  <button
                    type="button"
                    onMouseDown={() => { keysRef.current.q = true; }}
                    onMouseUp={() => { keysRef.current.q = false; }}
                    onMouseLeave={() => { keysRef.current.q = false; }}
                    style={{ flex: 1, padding: '3px 0', borderRadius: 4, border: '1px solid #334155', background: '#0f172a', color: '#2ecc71', fontFamily: "'Space Mono', monospace", fontSize: 8, fontWeight: 700, cursor: 'pointer' }}
                  >
                    [Q]◄
                  </button>
                  <button
                    type="button"
                    onClick={triggerHornSignal}
                    title="Sound 5 Short Blasts [H]"
                    style={{
                      flex: 1.4,
                      padding: '3px 0',
                      borderRadius: 4,
                      border: `1px solid ${hornPulse ? '#facc15' : 'rgba(245, 158, 11, 0.45)'}`,
                      background: hornPulse ? 'rgba(250, 204, 21, 0.25)' : '#171923',
                      color: '#facc15',
                      fontFamily: "'Space Mono', monospace",
                      fontSize: 8,
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {hornPulse ? '5x BLAST' : 'HORN[H]'}
                  </button>
                  <button
                    type="button"
                    onMouseDown={() => { keysRef.current.e = true; }}
                    onMouseUp={() => { keysRef.current.e = false; }}
                    onMouseLeave={() => { keysRef.current.e = false; }}
                    style={{ flex: 1, padding: '3px 0', borderRadius: 4, border: '1px solid #334155', background: '#0f172a', color: '#facc15', fontFamily: "'Space Mono', monospace", fontSize: 8, fontWeight: 700, cursor: 'pointer' }}
                  >
                    ►[E]
                  </button>
                </div>
              </div>
            </div>

            {/* ── CENTER CONSOLE: NAV METRICS + HELM WHEEL ── */}
            <div
              style={{
                position: 'absolute',
                left: '47%',
                bottom: 0,
                transform: 'translateX(-50%)',
                width: 510,
                height: '90%',
                background: 'linear-gradient(180deg, #0d1826 0%, #0a1220 100%)',
                border: activeTourId === 'helm' ? '2px solid #38bdf8' : '2px solid #2a3d55',
                boxShadow: activeTourId === 'helm' ? '0 0 26px rgba(56, 189, 248, 0.75)' : 'inset 0 8px 28px rgba(0,0,0,0.6)',
                borderBottom: 'none',
                borderRadius: '14px 14px 0 0',
                padding: '12px 18px 0',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr',
                alignItems: 'flex-start',
                gap: 12,
                zIndex: 5,
                boxSizing: 'border-box',
                transition: 'all 0.2s ease'
              }}
            >
              {navMetricsContent}
            </div>

            {/* ── CENTER HELM WHEEL ── */}
            <div style={{
              position: 'absolute',
              left: '47%',
              bottom: -56,
              transform: 'translateX(-50%)',
              width: 245,
              height: 245,
              zIndex: 10,
            }}>
              <svg viewBox="0 0 200 200" style={{ width: '100%', height: '100%', transform: `rotate(${-hud.rudder * 3.5}deg)`, transition: 'transform 0.1s linear', filter: 'drop-shadow(0 18px 18px rgba(0,0,0,0.75))' }}>
                <circle cx="100" cy="100" r="90" fill="none" stroke="#0d1420" strokeWidth="18" />
                <circle cx="100" cy="100" r="90" fill="none" stroke="#1e293b" strokeWidth="2" />
                {[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => {
                  const rad = (a * Math.PI) / 180;
                  const x1 = 100 + 83 * Math.sin(rad);
                  const y1 = 100 - 83 * Math.cos(rad);
                  const x2 = 100 + 90 * Math.sin(rad);
                  const y2 = 100 - 90 * Math.cos(rad);
                  return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#374151" strokeWidth="5" strokeLinecap="round" />;
                })}
                <line x1="100" y1="14" x2="100" y2="186" stroke="#6b7280" strokeWidth="11" strokeLinecap="round" />
                <line x1="14" y1="100" x2="186" y2="100" stroke="#6b7280" strokeWidth="11" strokeLinecap="round" />
                <line x1="38" y1="38" x2="162" y2="162" stroke="#6b7280" strokeWidth="11" strokeLinecap="round" />
                <line x1="38" y1="162" x2="162" y2="38" stroke="#6b7280" strokeWidth="11" strokeLinecap="round" />
                <circle cx="100" cy="100" r="24" fill="#1e293b" />
                <circle cx="100" cy="100" r="17" fill="#111827" />
                <circle cx="100" cy="100" r="9" fill="none" stroke="#facc15" strokeWidth="2" />
              </svg>
            </div>

            {/* ── RIGHT WING (31%): TWIN ENGINE TELEGRAPHS + RPM & RUDDER ANALOG DIALS ── */}
            <div style={{ width: '31%', height: '100%', background: 'linear-gradient(180deg, #0a1420 0%, #0d1826 100%)', borderLeft: '2px solid #2a3d55', marginLeft: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 14px', boxSizing: 'border-box', pointerEvents: 'auto' }}>

              {/* INTERACTIVE TWIN ENGINE TELEGRAPHS */}
              <div
                style={{
                  flex: 1.25,
                  height: '100%',
                  background: '#070e18',
                  border: activeTourId === 'telegraph' ? '2px solid #38bdf8' : '1px solid #1e293b',
                  boxShadow: activeTourId === 'telegraph' ? '0 0 24px rgba(56, 189, 248, 0.75)' : 'none',
                  borderRadius: 10,
                  padding: '8px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  transition: 'all 0.2s ease'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 8, color: '#38bdf8', fontWeight: 700 }}>ENGINE TELEGRAPHS</span>
                  <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 8, color: hud.throttle > 0 ? '#2ecc71' : hud.throttle < 0 ? '#ef4444' : '#64748b', fontWeight: 700 }}>
                    {hud.throttle > 0 ? `AHEAD ${hud.throttle}%` : hud.throttle < 0 ? `ASTERN ${Math.abs(hud.throttle)}%` : 'STOP'}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flex: 1, paddingTop: 4 }}>
                  <div
                    onMouseDown={(e) => {
                      telegraphDraggingRef.current = true;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = 1 - (e.clientY - rect.top) / rect.height;
                      setTelegraphLevel(Math.round(ratio * 125 - 25));
                    }}
                    onMouseMove={(e) => {
                      if (!telegraphDraggingRef.current) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = 1 - (e.clientY - rect.top) / rect.height;
                      setTelegraphLevel(Math.round(ratio * 125 - 25));
                    }}
                    onMouseUp={() => { telegraphDraggingRef.current = false; }}
                    onMouseLeave={() => { telegraphDraggingRef.current = false; }}
                    title="Drag Levers Up/Down or Use [W] / [S] / [SPACE]"
                    style={{ display: 'flex', gap: 10, height: '100%', alignItems: 'center', cursor: 'ns-resize', padding: '0 4px' }}
                  >
                    {['PORT', 'STBD'].map((sideLabel) => {
                      const leverPct = Math.max(0, Math.min(100, ((hud.throttle + 25) / 125) * 100));
                      return (
                        <div key={sideLabel} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', gap: 2 }}>
                          <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 7, color: '#64748b', fontWeight: 700 }}>{sideLabel}</span>
                          <div style={{ position: 'relative', width: 22, flex: 1, background: '#0f172a', border: '1px solid #334155', borderRadius: 6, display: 'flex', justifyContent: 'center' }}>
                            <div style={{ position: 'absolute', bottom: '20%', left: 0, right: 0, height: 1.5, background: '#ef4444', opacity: 0.7 }} />
                            <div
                              style={{
                                position: 'absolute',
                                bottom: `calc(${leverPct}% - 9px)`,
                                width: 28,
                                height: 18,
                                borderRadius: 4,
                                background: 'linear-gradient(180deg, #facc15 0%, #ca8a04 100%)',
                                border: '1px solid #fef08a',
                                boxShadow: '0 2px 6px rgba(0,0,0,0.8)',
                                transition: telegraphDraggingRef.current ? 'none' : 'bottom 0.1s linear'
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
                    {[
                      { label: 'FULL AHEAD', pct: 100, col: '#2ecc71' },
                      { label: 'HALF AHEAD', pct: 50, col: '#38bdf8' },
                      { label: 'ALL STOP', pct: 0, col: '#facc15' },
                      { label: 'ASTERN', pct: -20, col: '#ef4444' }
                    ].map((ord) => (
                      <button
                        key={ord.label}
                        type="button"
                        onClick={() => setTelegraphLevel(ord.pct)}
                        style={{
                          padding: '3px 6px',
                          borderRadius: 4,
                          border: '1px solid rgba(255,255,255,0.1)',
                          background: '#0f172a',
                          color: ord.col,
                          fontFamily: "'Space Mono', monospace",
                          fontSize: 7.5,
                          fontWeight: 700,
                          textAlign: 'left',
                          cursor: 'pointer'
                        }}
                      >
                        {ord.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* STACKED ANALOG ENGINE RPM & RUDDER ANGLE DIALS */}
              <div
                style={{
                  width: 98,
                  height: '100%',
                  background: '#070e18',
                  border: activeTourId === 'dials' ? '2px solid #38bdf8' : '1px solid #1e293b',
                  boxShadow: activeTourId === 'dials' ? '0 0 24px rgba(56, 189, 248, 0.75)' : 'none',
                  borderRadius: 10,
                  padding: '6px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'space-around',
                  transition: 'all 0.2s ease'
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ position: 'relative', width: 58, height: 58, borderRadius: '50%', background: 'radial-gradient(circle, #111827 55%, #050811 100%)', border: '2px solid #334155', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ position: 'absolute', top: 4, fontSize: 6.5, fontFamily: "'Space Mono', monospace", color: '#94a3b8' }}>RPM</span>
                    <span style={{ position: 'absolute', bottom: 6, fontSize: 8.5, fontFamily: "'Space Mono', monospace", color: '#38bdf8', fontWeight: 700 }}>{hud.rpm}</span>
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '50%',
                        left: 'calc(50% - 1px)',
                        width: 2,
                        height: 21,
                        background: '#ef4444',
                        transformOrigin: 'bottom center',
                        transform: `rotate(${rpmNeedleAngle}deg)`,
                        transition: 'transform 0.12s ease'
                      }}
                    />
                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#cbd5e1', zIndex: 2 }} />
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ position: 'relative', width: 58, height: 58, borderRadius: '50%', background: 'radial-gradient(circle, #111827 55%, #050811 100%)', border: '2px solid #334155', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ position: 'absolute', top: 4, fontSize: 6.5, fontFamily: "'Space Mono', monospace", color: '#94a3b8' }}>RUD</span>
                    <span style={{ position: 'absolute', left: 5, fontSize: 7, fontFamily: "'Space Mono', monospace", color: '#2ecc71', fontWeight: 700 }}>P</span>
                    <span style={{ position: 'absolute', right: 5, fontSize: 7, fontFamily: "'Space Mono', monospace", color: '#facc15', fontWeight: 700 }}>S</span>
                    <span style={{ position: 'absolute', bottom: 5, fontSize: 8, fontFamily: "'Space Mono', monospace", color: '#f8fafc', fontWeight: 700 }}>{Math.abs(hud.rudder)}°</span>
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '50%',
                        left: 'calc(50% - 1px)',
                        width: 2,
                        height: 21,
                        background: '#38bdf8',
                        transformOrigin: 'bottom center',
                        transform: `rotate(${rudderNeedleAngle}deg)`,
                        transition: 'transform 0.1s linear'
                      }}
                    />
                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#cbd5e1', zIndex: 2 }} />
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {isCriticalHeel && hud.status === 'ACTIVE' && (
        <>
          <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle, transparent 48%, rgba(239, 68, 68, 0.42) 100%)', pointerEvents: 'none', zIndex: 10010, animation: 'criticalHeelPulse 0.65s infinite ease-in-out' }} />
          <div style={{ position: 'absolute', top: 24, left: '50%', transform: 'translateX(-50%)', background: 'rgba(239, 68, 68, 0.92)', backdropFilter: 'blur(14px)', border: '1px solid #ffffff', borderRadius: 999, padding: '9px 24px', color: '#ffffff', fontFamily: "'Space Mono', monospace", fontSize: 12.5, fontWeight: 'bold', letterSpacing: 0.6, zIndex: 10020, whiteSpace: 'nowrap', animation: 'criticalBannerPulse 0.65s infinite ease-in-out' }}>
            🚨 CRITICAL HEEL ({hud.rollDeg}°): COUNTER-RUDDER OR BACK ENGINE (S)
          </div>
        </>
      )}

      {/* SLEEK CENTERED TOP HUD PILL */}
      <div style={{ position: 'absolute', top: 20, left: '50%', transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, zIndex: 10015 }}>
        <div style={{ background: 'rgba(10, 14, 23, 0.88)', backdropFilter: 'blur(12px)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: 999, padding: '6px 20px', color: '#38bdf8', fontFamily: "'Space Mono', monospace", fontSize: 11, fontWeight: 700, letterSpacing: 0.4 }}>
          {hud.channelNotice}
        </div>
        
        <div style={{ display: 'flex', gap: 10 }}>
          <div style={{ background: 'rgba(10, 14, 23, 0.88)', backdropFilter: 'blur(12px)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 999, padding: '4px 16px', color: '#94a3b8', fontFamily: "'Space Mono', monospace", fontSize: 10, fontWeight: 'bold' }}>
            BREAKWATER PROGRESS: <span style={{ color: '#38bdf8' }}>{hud.progress}%</span>
          </div>
          <div style={{ background: 'rgba(10, 14, 23, 0.88)', backdropFilter: 'blur(12px)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 999, padding: '4px 16px', color: '#94a3b8', fontFamily: "'Space Mono', monospace", fontSize: 10, fontWeight: 'bold' }}>
            CARGO INTEGRITY: <span style={{ color: hud.health < 40 ? '#ef4444' : hud.health < 75 ? '#facc15' : '#2ecc71' }}>{hud.health}%</span>
          </div>
        </div>
        
        {hud.vhfAlert && (
          <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 6, background: 'rgba(239, 68, 68, 0.14)', border: '1px solid #ef4444', color: '#fca5a5', fontSize: 10, fontFamily: "'Space Mono', monospace", lineHeight: 1.4, fontWeight: 'bold' }}>
            {hud.vhfAlert}
          </div>
        )}
      </div>

      {/* TOP RIGHT RADAR & CAMERA CONTROLS — hidden in Bridge mode (radar embedded in console wing instead) */}
      <div style={{ position: 'absolute', top: 20, right: 20, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10, zIndex: 10020 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => (walkthroughStep !== null ? setWalkthroughStep(null) : startWalkthrough())}
            title="Bridge Controls Walkthrough"
            style={{
              height: 36,
              padding: '0 12px',
              borderRadius: 10,
              background: walkthroughStep !== null ? '#38bdf8' : 'rgba(10, 14, 23, 0.88)',
              backdropFilter: 'blur(14px)',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              color: walkthroughStep !== null ? '#060a13' : '#38bdf8',
              fontFamily: "'Space Mono', monospace",
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.2s ease'
            }}
          >
            [?] GUIDE
          </button>
          <button
            type="button"
            onClick={onExit}
            style={{ height: 36, padding: '0 14px', borderRadius: 10, background: 'rgba(10, 14, 23, 0.85)', backdropFilter: 'blur(14px)', border: '1px solid rgba(239, 68, 68, 0.45)', color: '#ef4444', fontFamily: "'Space Mono', monospace", fontSize: 11, fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s ease' }}
          >
            [ ✕ RETURN TO AUTO ]
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, width: 220, background: 'rgba(11, 17, 32, 0.9)', backdropFilter: 'blur(14px)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 12, padding: 6 }}>
          {CAMERA_MODES.map((cam) => {
            const active = cameraMode === cam.id;
            return (
              <button key={cam.id} type="button" onClick={() => switchCameraMode(cam.id)} style={{ background: active ? 'rgba(56, 189, 248, 0.18)' : 'rgba(255, 255, 255, 0.02)', border: `1px solid ${active ? '#38bdf8' : 'rgba(255, 255, 255, 0.06)'}`, boxShadow: active ? '0 0 12px rgba(56, 189, 248, 0.28)' : 'none', color: active ? '#38bdf8' : '#94a3b8', borderRadius: 8, padding: '7px 8px', fontFamily: "'Space Mono', monospace", fontSize: 10, fontWeight: 700, textAlign: 'center', cursor: 'pointer', transition: 'all 0.15s ease' }}>
                [{cam.key}] {cam.label}
              </button>
            );
          })}
        </div>

        {/* Floating radar scope — Modes 1, 3, 4 only; Bridge mode embeds it in the console wing */}
        {cameraMode !== 2 && (
          <div style={{ background: 'rgba(10, 14, 23, 0.85)', backdropFilter: 'blur(14px)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 16, padding: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 12px 32px rgba(0, 0, 0, 0.5)' }}>
            <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, fontSize: 9.5, fontFamily: "'Space Mono', monospace", color: '#94a3b8' }}>
              <span style={{ color: '#38bdf8', fontWeight: 'bold' }}>RADAR 3.0 NM</span>
              <span>HDG {hud.headingDeg.toString().padStart(3, '0')}°</span>
            </div>
            <div style={{ position: 'relative', width: 150, height: 150, borderRadius: '50%', background: 'radial-gradient(circle, rgba(14, 34, 56, 0.65) 0%, rgba(6, 12, 22, 0.92) 100%)', border: '1px solid rgba(56, 189, 248, 0.35)', overflow: 'hidden', boxShadow: 'inset 0 0 18px rgba(56, 189, 248, 0.15)' }}>
              <div style={{ position: 'absolute', inset: 24, borderRadius: '50%', border: '1px dashed rgba(56, 189, 248, 0.2)' }} />
              <div style={{ position: 'absolute', inset: 50, borderRadius: '50%', border: '1px dashed rgba(56, 189, 248, 0.18)' }} />
              <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, background: 'rgba(56, 189, 248, 0.15)' }} />
              <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'rgba(56, 189, 248, 0.15)' }} />
              <svg width="150" height="150" viewBox="0 0 150 150" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                {hud.radarWaypoints.length > 1 && (
                  <polyline fill="none" stroke="rgba(56, 189, 248, 0.55)" strokeWidth="1.8" strokeDasharray="3 3" points={hud.radarWaypoints.map((p) => `${p.x},${p.y}`).join(' ')} />
                )}
                {hud.radarWaypoints.map((p, i) => (
                  <circle key={i} cx={p.x} cy={p.y} r="2" fill="#38bdf8" opacity="0.8" />
                ))}
              </svg>
              <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'conic-gradient(from 0deg, rgba(56, 189, 248, 0.32) 0deg, transparent 55deg, transparent 360deg)', animation: 'radarSweepSpin 3.2s linear infinite' }} />
              {hud.radarBlips.map((b, idx) => (
                <div key={idx} style={{ position: 'absolute', left: 75 + b.x - b.size / 2, top: 75 + b.y - b.size / 2, width: b.size, height: b.size, borderRadius: '50%', background: b.color, boxShadow: `0 0 6px ${b.color}` }} />
              ))}
              <div style={{ position: 'absolute', left: 72, top: 72, width: 6, height: 6, borderRadius: '50%', background: '#ffffff', boxShadow: '0 0 6px #ffffff' }} />
            </div>
          </div>
        )}

        {walkthroughStep !== null && (
          <div
            style={{
              width: 340,
              background: 'rgba(10, 16, 28, 0.95)',
              backdropFilter: 'blur(16px)',
              border: '1px solid #38bdf8',
              boxShadow: '0 18px 45px rgba(0, 0, 0, 0.75), 0 0 20px rgba(56, 189, 248, 0.25)',
              borderRadius: 14,
              padding: '16px 18px',
              color: '#f8fafc',
              marginTop: 4
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span
                style={{
                  fontFamily: "'Space Mono', monospace",
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: 'rgba(56, 189, 248, 0.12)',
                  color: '#38bdf8'
                }}
              >
                STEP {walkthroughStep + 1} OF {WALKTHROUGH_STEPS.length} // WALKTHROUGH
              </span>
              <button
                type="button"
                onClick={() => setWalkthroughStep(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#94a3b8',
                  fontFamily: "'Space Mono', monospace",
                  fontSize: 10.5,
                  cursor: 'pointer'
                }}
              >
                [× Skip Tour]
              </button>
            </div>

            <h4 style={{ margin: '0 0 6px 0', fontSize: 15, fontWeight: 700, color: '#ffffff' }}>
              {WALKTHROUGH_STEPS[walkthroughStep].title}
            </h4>
            <p style={{ margin: '0 0 14px 0', fontSize: 12, lineHeight: 1.55, color: '#cbd5e1' }}>
              {WALKTHROUGH_STEPS[walkthroughStep].desc}
            </p>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.1)' }}>
              <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                {WALKTHROUGH_STEPS.map((st, i) => (
                  <span
                    key={st.id}
                    style={{
                      width: i === walkthroughStep ? 18 : 6,
                      height: 6,
                      borderRadius: 999,
                      background: i === walkthroughStep ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)',
                      transition: 'all 0.2s ease'
                    }}
                  />
                ))}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  disabled={walkthroughStep === 0}
                  onClick={() => setWalkthroughStep((s) => Math.max(0, s - 1))}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 7,
                    border: '1px solid rgba(255,255,255,0.14)',
                    background: 'rgba(255,255,255,0.04)',
                    color: walkthroughStep === 0 ? '#475569' : '#cbd5e1',
                    fontFamily: "'Space Mono', monospace",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: walkthroughStep === 0 ? 'not-allowed' : 'pointer'
                  }}
                >
                  [← Prev]
                </button>
                <button
                  type="button"
                  onClick={() =>
                    walkthroughStep + 1 < WALKTHROUGH_STEPS.length
                      ? setWalkthroughStep((s) => s + 1)
                      : setWalkthroughStep(null)
                  }
                  style={{
                    padding: '6px 14px',
                    borderRadius: 7,
                    border: 'none',
                    background: '#38bdf8',
                    color: '#060a13',
                    fontFamily: "'Space Mono', monospace",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {walkthroughStep + 1 < WALKTHROUGH_STEPS.length ? '[Next →]' : '[Finish ✓]'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* FLOATING DASHBOARD CLUSTER (MODES 1, 3, 4) */}
      {cameraMode !== 2 && hud.status === 'ACTIVE' && (
        <div style={{ position: 'absolute', bottom: 20, left: '50%', transform: 'translateX(-50%)', background: 'rgba(10, 14, 23, 0.85)', backdropFilter: 'blur(14px)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 16, padding: '14px 26px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', alignItems: 'center', gap: 24, boxShadow: '0 14px 36px rgba(0, 0, 0, 0.55)', width: 660, zIndex: 10015 }}>
          {navMetricsContent}
        </div>
      )}

      {/* END-OF-MANEUVER OVERLAY */}
      {hud.status !== 'ACTIVE' && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(5, 8, 17, 0.82)', backdropFilter: 'blur(14px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10030 }}>
          <div style={{ background: 'rgba(10, 14, 23, 0.92)', border: `1px solid ${hud.status === 'CLEARED' ? '#2ecc71' : '#ef4444'}`, borderRadius: 16, padding: '32px 40px', textAlign: 'center', maxWidth: 440, color: '#fff', boxShadow: '0 20px 50px rgba(0, 0, 0, 0.7)' }}>
            <h2 style={{ margin: '0 0 12px 0', fontFamily: "'Space Mono', monospace", fontSize: 22, color: hud.status === 'CLEARED' ? '#2ecc71' : '#ef4444' }}>
              {hud.status === 'CLEARED' ? '✅ HARBOR SECTOR REACHED' : hud.status === 'CAPSIZED' ? '⚠️ VESSEL CAPSIZED!' : '💥 HULL DESTROYED'}
            </h2>
            <p style={{ color: '#94a3b8', fontSize: 13, lineHeight: 1.6, marginBottom: 24 }}>
              {hud.status === 'CLEARED'
                ? `You successfully navigated the fairway and breakwater lighthouses. Final Cargo Integrity: ${hud.health}%.`
                : hud.failReason}
            </p>
            <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
              <button onClick={onRetry} style={{ background: 'rgba(255, 255, 255, 0.05)', color: '#fff', border: '1px solid #64748b', padding: '12px 20px', borderRadius: 8, cursor: 'pointer', fontFamily: "'Space Mono', monospace", fontSize: 12, fontWeight: 'bold', flex: 1 }}>
                🔄 RETRY CHALLENGE
              </button>
              <button onClick={onExit} style={{ background: hud.status === 'CLEARED' ? '#2ecc71' : '#ef4444', color: '#0a0e17', fontWeight: 700, border: 'none', padding: '12px 20px', borderRadius: 8, cursor: 'pointer', fontFamily: "'Space Mono', monospace", fontSize: 12, flex: 1.5 }}>
                [ 🤖 RETURN TO AUTONOMOUS ]
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ManualVesselSim = (props) => {
  const [simKey, setSimKey] = useState(0);
  return <ManualVesselSimContent key={simKey} onRetry={() => setSimKey((k) => k + 1)} {...props} />;
};

export default ManualVesselSim;