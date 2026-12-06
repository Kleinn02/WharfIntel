// src/pages/ManualCraneSim.jsx
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const CAMERA_MODES = [
  { id: 1, key: '1', label: 'ORBIT' },
  { id: 2, key: '2', label: 'CABIN' },
  { id: 3, key: '3', label: 'QUAY' },
  { id: 4, key: '4', label: 'DECK' }
];

const resolveDedicatedBaySpec = (category = '', cargoName = '', fallbackIdx = 0) => {
  const catLower = String(category).toLowerCase();
  const nameLower = String(cargoName).toLowerCase();

  if (
    !catLower.includes('electronic') &&
    !catLower.includes('raw') &&
    !catLower.includes('hazard') &&
    (catLower.includes('perishable') ||
      nameLower.includes('banana') ||
      nameLower.includes('pineapple') ||
      nameLower.includes('food'))
  ) {
    return {
      bayCode: 'BAY 04',
      bayTitle: 'BAY 04 • 440V REEFER PLUG DECK',
      targetX: 0,
      targetZ: -22,
      primaryHex: 0xf8fafc,
      stripeHex: 0x38bdf8,
      badgeColor: '#38bdf8'
    };
  }

  if (catLower.includes('electronic')) {
    return {
      bayCode: 'BAY 02',
      bayTitle: 'BAY 02 • MID-SHIP DRY CELL',
      targetX: -12,
      targetZ: -22,
      primaryHex: 0x1e3a8a,
      stripeHex: 0x60a5fa,
      badgeColor: '#82a0ff'
    };
  }

  if (catLower.includes('hazard')) {
    return {
      bayCode: 'BAY 06',
      bayTitle: 'BAY 06 • AFT IMDG ISOLATION BAY',
      targetX: 12,
      targetZ: -22,
      primaryHex: 0xb91c1c,
      stripeHex: 0xfacc15,
      badgeColor: '#facc15'
    };
  }

  const defaultSlots = [
    {
      bayCode: 'BAY 02',
      bayTitle: 'BAY 02 • LOWER HOLD DRY TRIM',
      targetX: -12,
      targetZ: -22,
      primaryHex: 0x059669,
      stripeHex: 0xfacc15,
      badgeColor: '#2ecc71'
    },
    {
      bayCode: 'BAY 06',
      bayTitle: 'BAY 06 • AFT BULK TRIM CELL',
      targetX: 12,
      targetZ: -22,
      primaryHex: 0x059669,
      stripeHex: 0xfacc15,
      badgeColor: '#2ecc71'
    }
  ];
  return defaultSlots[fallbackIdx % defaultSlots.length];
};

const ManualCraneSimContent = ({
  shipmentBatch = [],
  weatherState = 'NOMINAL',
  onExit,
  onRetry
}) => {
  const mountRef = useRef(null);

  const PRACTICE_CARGO_PRESETS = [
    {
      id: 'TRK-101',
      cargo: 'Cavendish Bananas',
      category: 'Perishable (Food)',
      weightKg: 18000,
      teu_count: 1
    },
    {
      id: 'TRK-102',
      cargo: 'Consumer Electronics',
      category: 'Electronics — Secure Transit',
      weightKg: 12000,
      teu_count: 1
    },
    {
      id: 'TRK-103',
      cargo: 'Petrochemicals (IMDG-3)',
      category: 'Hazardous (Fuel)',
      weightKg: 21000,
      teu_count: 1
    }
  ];

  const incomingList = Array.isArray(shipmentBatch) ? shipmentBatch : [];
  const paddedBatch = [...incomingList];
  for (const preset of PRACTICE_CARGO_PRESETS) {
    if (paddedBatch.length >= 3) break;
    const presetBay = resolveDedicatedBaySpec(preset.category, preset.cargo).bayCode;
    const alreadyHasBay = paddedBatch.some(
      (existing, i) => resolveDedicatedBaySpec(existing.category, existing.cargo, i).bayCode === presetBay
    );
    if (!alreadyHasBay) {
      paddedBatch.push(preset);
    }
  }
  while (paddedBatch.length < 3) {
    paddedBatch.push(PRACTICE_CARGO_PRESETS[paddedBatch.length % PRACTICE_CARGO_PRESETS.length]);
  }

  const queueItems = paddedBatch.slice(0, 3).map((item, idx) => {
    const spec = resolveDedicatedBaySpec(item.category, item.cargo, idx);
    return {
      shipId: item.id || `TRK-${101 + idx}`,
      cargoName: item.cargo || 'Container Freight',
      category: item.category || 'Standard',
      weightKg: Number(item.weightKg) || 15000,
      ...spec
    };
  });

  const [cameraMode, setCameraMode] = useState(1);
  const cameraModeRef = useRef(1);
  const switchCamera = (id) => {
    cameraModeRef.current = id;
    setCameraMode(id);
  };

  // Interactive 4-Step Walkthrough Guide
  const WALKTHROUGH_STEPS = [
    {
      id: 'gantry',
      title: 'Gantry Bridge Travel [A / D]',
      desc: 'Move the entire yellow STS crane left or right along the quay rails to line up with BAY 02 (X = -12m), BAY 04 (X = 0m), or BAY 06 (X = +12m).'
    },
    {
      id: 'trolley',
      title: 'Trolley Outreach [W / S]',
      desc: 'Slide the overhead trolley from the landside truck chassis (Z = +15m) out over the moored feeder vessel MV Wharf-Alpha (Z = -22m).'
    },
    {
      id: 'hoist',
      title: 'Spreader Hoist & Twistlocks [Q / E] + [SPACE]',
      desc: 'Lower the spreader onto the container on the truck bed (Y ≈ 3.8m) and press [SPACE] to lock twistlocks. Lift high enough to clear deck stacks before traversing.'
    },
    {
      id: 'stowage',
      title: 'Dedicated Bay Stowage Rule',
      desc: 'Each cargo type has a mandatory bay (e.g. Reefers must go to BAY 04). Lower into the green laser cell guide and press [SPACE] to release.'
    }
  ];

  const [walkthroughStep, setWalkthroughStep] = useState(null);

  const [hud, setHud] = useState({
    currentIdx: 0,
    totalCount: queueItems.length,
    activeCargo: queueItems[0].cargoName,
    activeShipId: queueItems[0].shipId,
    targetBayCode: queueItems[0].bayCode,
    targetBayTitle: queueItems[0].bayTitle,
    badgeColor: queueItems[0].badgeColor,
    gantryX: '0.0',
    trolleyZ: '15.0',
    spreaderY: '16.0',
    isLatched: false,
    alignmentStatus: 'MOVE TO TRUCK LANE (X: 0m, Z: 15m)',
    alertBanner: '',
    isComplete: false
  });

  const keysRef = useRef({
    w: false,
    s: false,
    a: false,
    d: false,
    q: false,
    e: false
  });

  const latchToggleRef = useRef(false);

  const orbitRef = useRef({
    isRightDown: false,
    lastX: 0,
    lastY: 0,
    yaw: 0.62,
    pitch: 0.36,
    distance: 66
  });

  const craneStateRef = useRef({
    gantryX: 0,
    trolleyZ: 15,
    spreaderY: 16.0,
    isLatched: false,
    activeIdx: 0,
    containerX: 0,
    containerY: 2.3,
    containerZ: 15,
    alertTimer: 0,
    alertText: '',
    isFinished: false
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const isCyc = weatherState === 'CYCLONE IMMINENT';
    const isDet = weatherState === 'DETERIORATING';
    const skyHex = isCyc ? 0x16202c : isDet ? 0x3b4d5e : 0x0f172a;
    scene.background = new THREE.Color(skyHex);
    scene.fog = new THREE.FogExp2(skyHex, 0.0022);

    const camera = new THREE.PerspectiveCamera(
      52,
      container.clientWidth / container.clientHeight,
      0.1,
      1500
    );
    camera.position.set(46, 28, 50);
    const camLookTarget = new THREE.Vector3(0, 9, -8);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Lighting
    const hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 1.15);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    sunLight.position.set(85, 140, 90);
    scene.add(sunLight);

    const apronLight = new THREE.PointLight(0x38bdf8, 1.2, 95);
    apronLight.position.set(0, 26, -8);
    scene.add(apronLight);

    // Wharf Apron & Sea Basin
    const concreteMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const darkAsphaltMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const safetyYellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const railSteelMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
    const seaWaterMat = new THREE.MeshLambertMaterial({ color: 0x093145 });

    const quayDeck = new THREE.Mesh(new THREE.BoxGeometry(300, 4, 300), concreteMat);
    quayDeck.position.set(0, -2, 150);
    scene.add(quayDeck);

    const transferLane = new THREE.Mesh(new THREE.PlaneGeometry(300, 24), darkAsphaltMat);
    transferLane.rotation.x = -Math.PI / 2;
    transferLane.position.set(0, 0.02, 15);
    scene.add(transferLane);

    const edgeBeam = new THREE.Mesh(new THREE.BoxGeometry(300, 0.5, 1.6), safetyYellowMat);
    edgeBeam.position.set(0, 0.25, 0.8);
    scene.add(edgeBeam);

    [6, 24].forEach((rz) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(280, 0.22, 0.45), railSteelMat);
      rail.position.set(0, 0.11, rz);
      scene.add(rail);
    });

    const seaBasin = new THREE.Mesh(new THREE.PlaneGeometry(900, 600), seaWaterMat);
    seaBasin.rotation.x = -Math.PI / 2;
    seaBasin.position.set(0, -1.5, -300);
    scene.add(seaBasin);

    // Staged Flatbed Truck on Apron (Z = 15, X = 0)
    const truckGroup = new THREE.Group();
    truckGroup.position.set(0, 0, 15);
    scene.add(truckGroup);

    const truckCab = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 4.0, 3.2),
      new THREE.MeshLambertMaterial({ color: 0xf8fafc })
    );
    truckCab.position.set(-8.2, 2.2, 0);
    truckGroup.add(truckCab);

    const truckBed = new THREE.Mesh(
      new THREE.BoxGeometry(13.5, 0.7, 3.3),
      new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    truckBed.position.set(0, 0.7, 0);
    truckGroup.add(truckBed);

    // Moored Feeder Vessel MV Wharf-Alpha (Z = -22)
    const shipGroup = new THREE.Group();
    shipGroup.position.set(0, -1.5, -22);
    scene.add(shipGroup);

    const navyHullMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const redBootMat = new THREE.MeshLambertMaterial({ color: 0x991b1b });
    const deckGreyMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const whiteSuperMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const bridgeGlassMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(118, 3.2, 22), redBootMat);
    lowerHull.position.set(0, 1.4, 0);
    shipGroup.add(lowerHull);

    const upperHull = new THREE.Mesh(new THREE.BoxGeometry(122, 5.2, 24), navyHullMat);
    upperHull.position.set(0, 5.4, 0);
    shipGroup.add(upperHull);

    const bowBlock = new THREE.Mesh(new THREE.BoxGeometry(18, 3.2, 23.5), navyHullMat);
    bowBlock.position.set(-55, 9.2, 0);
    shipGroup.add(bowBlock);

    const cargoDeck = new THREE.Mesh(new THREE.BoxGeometry(92, 0.6, 21.5), deckGreyMat);
    cargoDeck.position.set(-2, 8.2, 0);
    shipGroup.add(cargoDeck);

    const bridgeTower = new THREE.Mesh(new THREE.BoxGeometry(16, 15, 20), whiteSuperMat);
    bridgeTower.position.set(46, 15.5, 0);
    shipGroup.add(bridgeTower);

    const bridgeHelm = new THREE.Mesh(new THREE.BoxGeometry(17.5, 3.2, 22), whiteSuperMat);
    bridgeHelm.position.set(45.5, 23.5, 0);
    shipGroup.add(bridgeHelm);

    const bridgeWindows = new THREE.Mesh(new THREE.BoxGeometry(17.7, 1.3, 21.2), bridgeGlassMat);
    bridgeWindows.position.set(45.3, 23.6, 0);
    shipGroup.add(bridgeWindows);

    // Pre-loaded Outer Bays (-28 and +28) + Base Tier under BAY 02 (-12), BAY 04 (0), BAY 06 (+12)
    const isoColors = [0x0284c7, 0xd97706, 0x059669, 0x991b1b, 0x4f46e5];
    [-28, 28].forEach((bx, bIdx) => {
      [-6.5, 0, 6.5].forEach((rz, rIdx) => {
        for (let tier = 0; tier < 2; tier++) {
          const cMesh = new THREE.Mesh(
            new THREE.BoxGeometry(11.5, 3.2, 3.2),
            new THREE.MeshLambertMaterial({ color: isoColors[(bIdx + rIdx + tier) % isoColors.length] })
          );
          cMesh.position.set(bx, 10.1 + tier * 3.25, rz);
          shipGroup.add(cMesh);
        }
      });
    });

    [-12, 0, 12].forEach((bayX) => {
      const bayBase = new THREE.Mesh(
        new THREE.BoxGeometry(11.5, 3.2, 3.2),
        new THREE.MeshLambertMaterial({ color: 0x0284c7 })
      );
      bayBase.position.set(bayX, 10.1, 0);
      shipGroup.add(bayBase);
    });

    // Dedicated Target Bay Wireframe Guide (Moves to active item's dedicated bayX)
    const targetWireMat = new THREE.MeshBasicMaterial({ color: 0x2ecc71, wireframe: true });
    const targetSlotWire = new THREE.Mesh(new THREE.BoxGeometry(11.8, 3.35, 3.35), targetWireMat);
    targetSlotWire.position.set(queueItems[0].targetX, 13.35, 0);
    shipGroup.add(targetSlotWire);

    // Decoy Bay Wireframes on the other two bays so the user sees all 3 bays
    const decoyBays = [-12, 0, 12].map((bx) => {
      const w = new THREE.Mesh(
        new THREE.BoxGeometry(11.6, 3.3, 3.3),
        new THREE.MeshBasicMaterial({ color: 0x64748b, wireframe: true, transparent: true, opacity: 0.35 })
      );
      w.position.set(bx, 13.35, 0);
      shipGroup.add(w);
      return { bayX: bx, mesh: w };
    });

    // STS Gantry Crane Assembly
    const craneYellowMat = new THREE.MeshLambertMaterial({ color: 0xeab308 });
    const craneDarkMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

    const craneGroup = new THREE.Group();
    scene.add(craneGroup);

    [-9, 9].forEach((lx) => {
      [6, 24].forEach((lz) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.8, 30, 1.8), craneYellowMat);
        leg.position.set(lx, 15, lz);
        craneGroup.add(leg);
      });
      const portalCross = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 20), craneYellowMat);
      portalCross.position.set(lx, 12, 15);
      craneGroup.add(portalCross);

      const boomBeam = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 68), craneYellowMat);
      boomBeam.position.set(lx, 29.5, -1);
      craneGroup.add(boomBeam);

      const apexPillar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 13, 1.5), craneYellowMat);
      apexPillar.position.set(lx, 36, 15);
      craneGroup.add(apexPillar);
    });

    [-28, 6, 15, 24].forEach((gz) => {
      const crossGirder = new THREE.Mesh(new THREE.BoxGeometry(20, 1.6, 1.6), craneYellowMat);
      crossGirder.position.set(0, 29.5, gz);
      craneGroup.add(crossGirder);
    });

    const trolleyGroup = new THREE.Group();
    trolleyGroup.position.set(0, 28.2, 15);
    scene.add(trolleyGroup);

    const trolleyCarriage = new THREE.Mesh(new THREE.BoxGeometry(13, 1.2, 5.2), craneDarkMat);
    trolleyGroup.add(trolleyCarriage);

    const operatorCabin = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 2.8, 3.4),
      new THREE.MeshLambertMaterial({ color: 0xf8fafc })
    );
    operatorCabin.position.set(5.2, -1.8, 0);
    trolleyGroup.add(operatorCabin);

    const spreaderGroup = new THREE.Group();
    spreaderGroup.position.set(0, 16.0, 15);
    scene.add(spreaderGroup);

    const spreaderBeam = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.85, 3.2), craneYellowMat);
    spreaderGroup.add(spreaderBeam);

    const twistlockMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    [
      [-5.4, -1.3],
      [5.4, -1.3],
      [-5.4, 1.3],
      [5.4, 1.3]
    ].forEach(([cx, cz]) => {
      const lockLight = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), twistlockMat);
      lockLight.position.set(cx, -0.45, cz);
      spreaderGroup.add(lockLight);
    });

    // Vertical Laser Plumb-Line beneath Spreader for Easy Alignment
    const plumbLineMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45
    });
    const plumbLine = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 22, 6), plumbLineMat);
    plumbLine.position.set(0, -11, 0);
    spreaderGroup.add(plumbLine);

    const cableMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
    const hoistCables = [];
    [
      [-4.8, -1.1],
      [4.8, -1.1],
      [-4.8, 1.1],
      [4.8, 1.1]
    ].forEach(([cx, cz]) => {
      const cableMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 6), cableMat);
      scene.add(cableMesh);
      hoistCables.push({ mesh: cableMesh, ox: cx, oz: cz });
    });

    // Active Container Mesh on Truck Chassis
    const activeContainerGroup = new THREE.Group();
    activeContainerGroup.position.set(0, 2.3, 15);
    scene.add(activeContainerGroup);

    const activeContainerMat = new THREE.MeshLambertMaterial({ color: queueItems[0].primaryHex });
    const activeContainerMesh = new THREE.Mesh(
      new THREE.BoxGeometry(11.5, 3.2, 3.2),
      activeContainerMat
    );
    activeContainerGroup.add(activeContainerMesh);

    const activeStripeMat = new THREE.MeshBasicMaterial({ color: queueItems[0].stripeHex });
    const activeStripeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(11.55, 0.45, 3.26),
      activeStripeMat
    );
    activeStripeMesh.position.set(0, 0.9, 0);
    activeContainerGroup.add(activeStripeMesh);

    // Keyboard & Orbit Controls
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
      if ((e.code === 'Space' || e.key === ' ') && !e.repeat) {
        latchToggleRef.current = true;
      }

      if (k === '1') switchCamera(1);
      if (k === '2') switchCamera(2);
      if (k === '3') switchCamera(3);
      if (k === '4') switchCamera(4);
    };

    const onKeyUp = (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || e.key === 'ArrowUp') keysRef.current.w = false;
      if (k === 's' || e.key === 'ArrowDown') keysRef.current.s = false;
      if (k === 'a' || e.key === 'ArrowLeft') keysRef.current.a = false;
      if (k === 'd' || e.key === 'ArrowRight') keysRef.current.d = false;
      if (k === 'q') keysRef.current.q = false;
      if (k === 'e') keysRef.current.e = false;
    };

    const onContextMenu = (e) => e.preventDefault();
    const onMouseDown = (e) => {
      if (e.button === 2 || e.button === 0) {
        orbitRef.current.isRightDown = true;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
      }
    };
    const onMouseMove = (e) => {
      if (!orbitRef.current.isRightDown) return;
      const dx = e.clientX - orbitRef.current.lastX;
      const dy = e.clientY - orbitRef.current.lastY;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      orbitRef.current.yaw -= dx * 0.006;
      orbitRef.current.pitch = Math.max(0.12, Math.min(1.35, orbitRef.current.pitch + dy * 0.006));
    };
    const onMouseUp = () => {
      orbitRef.current.isRightDown = false;
    };
    const onWheel = (e) => {
      orbitRef.current.distance = Math.max(
        28,
        Math.min(125, orbitRef.current.distance + e.deltaY * 0.04)
      );
    };

    container.addEventListener('contextmenu', onContextMenu);
    container.addEventListener('mousedown', onMouseDown);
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

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const cs = craneStateRef.current;

      shipGroup.position.y = -1.5 + Math.sin(elapsed * 1.6) * 0.1;

      if (cs.alertTimer > 0) {
        cs.alertTimer = Math.max(0, cs.alertTimer - dt);
        if (cs.alertTimer === 0) cs.alertText = '';
      }

      const currentItem = queueItems[Math.min(cs.activeIdx, queueItems.length - 1)];
      targetSlotWire.position.set(currentItem.targetX, 13.35, 0);
      decoyBays.forEach((d) => {
        d.mesh.visible = !cs.isFinished && d.bayX !== currentItem.targetX;
      });

      if (!cs.isFinished) {
        // 1. Gantry Bridge Travel [A / D] (X: -18 to +18)
        const gantrySpeed = 12.0;
        if (keysRef.current.a) cs.gantryX = Math.max(-18, cs.gantryX - gantrySpeed * dt);
        if (keysRef.current.d) cs.gantryX = Math.min(18, cs.gantryX + gantrySpeed * dt);

        // 2. Trolley Outreach [W / S] (Z: -25 over vessel to +18 over truck)
        const trolleySpeed = 14.0;
        if (keysRef.current.w) cs.trolleyZ = Math.max(-25, cs.trolleyZ - trolleySpeed * dt);
        if (keysRef.current.s) cs.trolleyZ = Math.min(18, cs.trolleyZ + trolleySpeed * dt);

        // 3. Spreader Hoist [Q = Up, E = Down] (Y: 4.3m to 24.5m)
        const hoistSpeed = 9.5;
        if (keysRef.current.q) cs.spreaderY = Math.min(24.5, cs.spreaderY + hoistSpeed * dt);
        if (keysRef.current.e) cs.spreaderY = Math.max(4.3, cs.spreaderY - hoistSpeed * dt);

        // Update attached container position if latched
        if (cs.isLatched) {
          cs.containerX = cs.gantryX;
          cs.containerZ = cs.trolleyZ;
          cs.containerY = cs.spreaderY - 2.0;
        }

        // 4. Twistlock Latch / Release Action [SPACE]
        if (latchToggleRef.current) {
          latchToggleRef.current = false;

          if (!cs.isLatched) {
            // Attempt to pick up container from apron truck (X ≈ 0, Z ≈ 15, Spreader Y ≈ 4.3–5.4)
            const dx = Math.abs(cs.gantryX - cs.containerX);
            const dz = Math.abs(cs.trolleyZ - cs.containerZ);
            const dy = Math.abs(cs.spreaderY - (cs.containerY + 2.0));

            if (dx <= 2.2 && dz <= 2.2 && dy <= 1.6) {
              cs.isLatched = true;
              twistlockMat.color.setHex(0x2ecc71);
              plumbLineMat.color.setHex(0x2ecc71);
              cs.alertText = '';
            } else {
              cs.alertText = `ALIGN SPREADER OVER CONTAINER (ΔX: ${dx.toFixed(1)}m, ΔZ: ${dz.toFixed(1)}m, ΔY: ${dy.toFixed(1)}m)`;
              cs.alertTimer = 3.0;
            }
          } else {
            // Attempt to stow container into dedicated bay on MV Wharf-Alpha
            const targetWorldY = shipGroup.position.y + 13.35; // ~11.85m
            const dxTarget = Math.abs(cs.containerX - currentItem.targetX);
            const dzTarget = Math.abs(cs.containerZ - currentItem.targetZ);
            const dyTarget = Math.abs(cs.containerY - targetWorldY);

            // Check if user tried dropping into the WRONG bay!
            const wrongBay = [-12, 0, 12].find(
              (bx) =>
                bx !== currentItem.targetX &&
                Math.abs(cs.containerX - bx) <= 3.0 &&
                dzTarget <= 3.0 &&
                dyTarget <= 2.5
            );

            if (wrongBay !== undefined) {
              cs.alertText = `STOWAGE LOCKOUT: ${currentItem.cargoName.toUpperCase()} MUST BE STOWED IN ${currentItem.bayCode} (X = ${currentItem.targetX}m)!`;
              cs.alertTimer = 4.0;
            } else if (dxTarget <= 2.2 && dzTarget <= 2.2 && dyTarget <= 2.0) {
              // Valid Stowage! Weld permanent container onto MV Wharf-Alpha
              const stowedClone = new THREE.Group();
              const cloneBox = new THREE.Mesh(
                new THREE.BoxGeometry(11.5, 3.2, 3.2),
                new THREE.MeshLambertMaterial({ color: currentItem.primaryHex })
              );
              const cloneStripe = new THREE.Mesh(
                new THREE.BoxGeometry(11.55, 0.45, 3.26),
                new THREE.MeshBasicMaterial({ color: currentItem.stripeHex })
              );
              cloneStripe.position.set(0, 0.9, 0);
              stowedClone.add(cloneBox, cloneStripe);
              stowedClone.position.set(currentItem.targetX, 13.35, 0);
              shipGroup.add(stowedClone);

              cs.isLatched = false;
              twistlockMat.color.setHex(0xfacc15);
              plumbLineMat.color.setHex(0x38bdf8);

              if (cs.activeIdx + 1 < queueItems.length) {
                cs.activeIdx += 1;
                const nextItem = queueItems[cs.activeIdx];
                activeContainerMat.color.setHex(nextItem.primaryHex);
                activeStripeMat.color.setHex(nextItem.stripeHex);
                cs.containerX = 0;
                cs.containerY = 2.3;
                cs.containerZ = 15;
              } else {
                cs.isFinished = true;
                activeContainerGroup.visible = false;
                targetSlotWire.visible = false;
              }
            } else {
              cs.alertText = `ALIGN WITH ${currentItem.bayCode} GREEN GUIDE (ΔX: ${dxTarget.toFixed(1)}m, ΔZ: ${dzTarget.toFixed(1)}m, ΔY: ${dyTarget.toFixed(1)}m)`;
              cs.alertTimer = 3.0;
            }
          }
        }
      }

      // Apply Transforms
      craneGroup.position.x = cs.gantryX;
      trolleyGroup.position.set(cs.gantryX, 28.2, cs.trolleyZ);
      spreaderGroup.position.set(cs.gantryX, cs.spreaderY, cs.trolleyZ);
      activeContainerGroup.position.set(cs.containerX, cs.containerY, cs.containerZ);

      const cableTopY = 28.2;
      const cableLen = Math.max(0.5, cableTopY - cs.spreaderY);
      const cableMidY = cs.spreaderY + cableLen / 2;
      hoistCables.forEach((hc) => {
        hc.mesh.scale.set(1, cableLen, 1);
        hc.mesh.position.set(cs.gantryX + hc.ox, cableMidY, cs.trolleyZ + hc.oz);
      });

      // Camera Director
      const mode = cameraModeRef.current;
      if (mode === 1) {
        const orb = orbitRef.current;
        const cx = Math.sin(orb.yaw) * Math.cos(orb.pitch) * orb.distance;
        const cy = Math.sin(orb.pitch) * orb.distance + 6;
        const cz = Math.cos(orb.yaw) * Math.cos(orb.pitch) * orb.distance - 4;
        camera.position.lerp(new THREE.Vector3(cx, cy, cz), 7.0 * dt);
        camLookTarget.lerp(new THREE.Vector3(cs.gantryX * 0.4, 9, cs.trolleyZ * 0.35), 7.0 * dt);
        camera.lookAt(camLookTarget);
      } else if (mode === 2) {
        camera.position.lerp(new THREE.Vector3(cs.gantryX + 4.8, 26.2, cs.trolleyZ + 2.5), 9.0 * dt);
        camLookTarget.lerp(new THREE.Vector3(cs.gantryX, cs.spreaderY - 3, cs.trolleyZ), 10.0 * dt);
        camera.lookAt(camLookTarget);
      } else if (mode === 3) {
        camera.position.lerp(new THREE.Vector3(-26, 9.5, 28), 7.0 * dt);
        camLookTarget.lerp(new THREE.Vector3(cs.containerX, cs.containerY + 1, cs.containerZ), 8.0 * dt);
        camera.lookAt(camLookTarget);
      } else {
        camera.position.lerp(new THREE.Vector3(36, 22, -12), 7.0 * dt);
        camLookTarget.lerp(new THREE.Vector3(currentItem.targetX, 12, -22), 8.0 * dt);
        camera.lookAt(camLookTarget);
      }

      // 10Hz HUD Sync
      hudTimer += dt;
      if (hudTimer >= 0.1) {
        hudTimer = 0;
        const item = queueItems[Math.min(cs.activeIdx, queueItems.length - 1)];
        let statusHint = '';
        if (!cs.isLatched) {
          statusHint = '1. LOWER SPREADER TO TRUCK (X: 0m, Z: 15m, Y: ~4.5m) & PRESS [SPACE]';
        } else {
          statusHint = `2. HOIST & ALIGN WITH ${item.bayCode} (X: ${item.targetX}m, Z: -22m, Y: ~13.8m) & PRESS [SPACE]`;
        }

        setHud({
          currentIdx: cs.activeIdx,
          totalCount: queueItems.length,
          activeCargo: item.cargoName,
          activeShipId: item.shipId,
          targetBayCode: item.bayCode,
          targetBayTitle: item.bayTitle,
          badgeColor: item.badgeColor,
          gantryX: cs.gantryX.toFixed(1),
          trolleyZ: cs.trolleyZ.toFixed(1),
          spreaderY: cs.spreaderY.toFixed(1),
          isLatched: cs.isLatched,
          alignmentStatus: statusHint,
          alertBanner: cs.alertText,
          isComplete: cs.isFinished
        });
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      container.removeEventListener('contextmenu', onContextMenu);
      container.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, []);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10070,
        background: '#060a13',
        fontFamily: "'Inter', sans-serif",
        color: '#f8fafc',
        userSelect: 'none'
      }}
    >
      <div ref={mountRef} style={{ width: '100vw', height: '100vh' }} />

      {/* TOP CENTER OBJECTIVE PILL */}
      <div
        style={{
          position: 'absolute',
          top: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(11, 17, 32, 0.92)',
          backdropFilter: 'blur(14px)',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          borderRadius: 12,
          padding: '9px 20px',
          zIndex: 10075,
          fontFamily: "'Space Mono', monospace",
          fontSize: 11,
          fontWeight: 700,
          color: hud.isLatched ? '#2ecc71' : '#38bdf8',
          whiteSpace: 'nowrap'
        }}
      >
        {hud.alignmentStatus}
      </div>

      {/* STOWAGE LOCKOUT / ALIGNMENT WARNING BANNER */}
      {hud.alertBanner && !hud.isComplete && (
        <div
          style={{
            position: 'absolute',
            top: 66,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(239, 68, 68, 0.92)',
            border: '1px solid #ffffff',
            borderRadius: 999,
            padding: '7px 20px',
            fontFamily: "'Space Mono', monospace",
            fontSize: 11,
            fontWeight: 700,
            color: '#ffffff',
            zIndex: 10080,
            whiteSpace: 'nowrap'
          }}
        >
          ⚠️ {hud.alertBanner}
        </div>
      )}

      {/* LEFT TELEMETRY & DEDICATED BAY CARD */}
      <div
        style={{
          position: 'absolute',
          top: 20,
          left: 20,
          width: 330,
          background: 'rgba(11, 17, 32, 0.92)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: 14,
          padding: '16px 18px',
          zIndex: 10075
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 10, fontWeight: 700, color: '#facc15' }}>
            MANUAL STS CRANE TRAINING
          </span>
          <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 10, color: '#94a3b8' }}>
            {hud.currentIdx + 1} / {hud.totalCount}
          </span>
        </div>

        <div style={{ fontSize: 15, fontWeight: 700, textTransform: 'uppercase', marginBottom: 4 }}>
          {hud.activeCargo}
        </div>
        <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 11, color: '#94a3b8', marginBottom: 12 }}>
          {hud.activeShipId} • DEDICATED SLOT: <strong style={{ color: hud.badgeColor }}>{hud.targetBayCode}</strong>
        </div>

        <div
          style={{
            background: 'rgba(15, 23, 42, 0.9)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 10,
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 11.5,
            marginBottom: 12
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#94a3b8' }}>Required Vessel Bay</span>
            <strong style={{ fontFamily: "'Space Mono', monospace", color: '#2ecc71' }}>
              {hud.targetBayTitle}
            </strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#94a3b8' }}>Gantry Bridge [A/D]</span>
            <strong style={{ fontFamily: "'Space Mono', monospace", color: '#38bdf8' }}>
              X: {hud.gantryX} m
            </strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#94a3b8' }}>Trolley Outreach [W/S]</span>
            <strong style={{ fontFamily: "'Space Mono', monospace", color: '#38bdf8' }}>
              Z: {hud.trolleyZ} m
            </strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#94a3b8' }}>Spreader Height [Q/E]</span>
            <strong style={{ fontFamily: "'Space Mono', monospace", color: '#facc15' }}>
              Y: {hud.spreaderY} m
            </strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#94a3b8' }}>Twistlocks [SPACE]</span>
            <strong style={{ fontFamily: "'Space Mono', monospace", color: hud.isLatched ? '#2ecc71' : '#facc15' }}>
              {hud.isLatched ? 'LOCKED (CARRYING)' : 'UNLOCKED'}
            </strong>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            latchToggleRef.current = true;
          }}
          style={{
            width: '100%',
            padding: '11px',
            borderRadius: 8,
            border: 'none',
            background: hud.isLatched ? '#2ecc71' : '#38bdf8',
            color: '#060a13',
            fontFamily: "'Space Mono', monospace",
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          {hud.isLatched ? '[SPACE] RELEASE INTO VESSEL BAY' : '[SPACE] LOCK SPREADER TWISTLOCKS'}
        </button>
      </div>

      {/* TOP RIGHT: [?] GUIDE, EXIT & 4-MODE CAMERA */}
      <div
        style={{
          position: 'absolute',
          top: 20,
          right: 20,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 10,
          zIndex: 10075
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => setWalkthroughStep(walkthroughStep !== null ? null : 0)}
            style={{
              height: 36,
              padding: '0 12px',
              borderRadius: 10,
              background: walkthroughStep !== null ? '#38bdf8' : 'rgba(11, 17, 32, 0.9)',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              color: walkthroughStep !== null ? '#060a13' : '#38bdf8',
              fontFamily: "'Space Mono', monospace",
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            [?] GUIDE
          </button>

          <button
            type="button"
            onClick={onExit}
            style={{
              height: 36,
              padding: '0 14px',
              borderRadius: 10,
              background: 'rgba(11, 17, 32, 0.9)',
              border: '1px solid rgba(239, 68, 68, 0.45)',
              color: '#ef4444',
              fontFamily: "'Space Mono', monospace",
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            [✕ RETURN TO AUTO CRANE]
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 6,
            width: 220,
            background: 'rgba(11, 17, 32, 0.9)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 12,
            padding: 6
          }}
        >
          {CAMERA_MODES.map((cam) => {
            const active = cameraMode === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => switchCamera(cam.id)}
                style={{
                  background: active ? 'rgba(56, 189, 248, 0.18)' : 'rgba(255, 255, 255, 0.02)',
                  border: `1px solid ${active ? '#38bdf8' : 'rgba(255, 255, 255, 0.06)'}`,
                  color: active ? '#38bdf8' : '#94a3b8',
                  borderRadius: 8,
                  padding: '7px 8px',
                  fontFamily: "'Space Mono', monospace",
                  fontSize: 10,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                [{cam.key}] {cam.label}
              </button>
            );
          })}
        </div>

        {walkthroughStep !== null && (
          <div
            style={{
              width: 340,
              background: 'rgba(10, 16, 28, 0.95)',
              backdropFilter: 'blur(16px)',
              border: '1px solid #38bdf8',
              borderRadius: 14,
              padding: '16px 18px',
              color: '#f8fafc',
              boxShadow: '0 18px 45px rgba(0, 0, 0, 0.75)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span
                style={{
                  fontFamily: "'Space Mono', monospace",
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '3px 9px',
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
            <h4 style={{ margin: '0 0 6px 0', fontSize: 14.5, fontWeight: 700 }}>
              {WALKTHROUGH_STEPS[walkthroughStep].title}
            </h4>
            <p style={{ margin: '0 0 14px 0', fontSize: 12, lineHeight: 1.55, color: '#cbd5e1' }}>
              {WALKTHROUGH_STEPS[walkthroughStep].desc}
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.1)' }}>
              <div style={{ display: 'flex', gap: 5 }}>
                {WALKTHROUGH_STEPS.map((st, i) => (
                  <span
                    key={st.id}
                    style={{
                      width: i === walkthroughStep ? 18 : 6,
                      height: 6,
                      borderRadius: 999,
                      background: i === walkthroughStep ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)'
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

      {/* ISOLATED TRAINING COMPLETION MODAL */}
      {hud.isComplete && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(5, 8, 17, 0.84)',
            backdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10090
          }}
        >
          <div
            style={{
              background: 'rgba(11, 17, 32, 0.95)',
              border: '1px solid #2ecc71',
              borderRadius: 16,
              padding: '32px 40px',
              textAlign: 'center',
              maxWidth: 440,
              color: '#fff',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.75)'
            }}
          >
            <h2 style={{ margin: '0 0 12px 0', fontFamily: "'Space Mono', monospace", fontSize: 20, color: '#2ecc71' }}>
              ✅ MANUAL STOWAGE COMPLETE
            </h2>
            <p style={{ color: '#94a3b8', fontSize: 13, lineHeight: 1.6, marginBottom: 24 }}>
              All {hud.totalCount} container(s) were stowed into their dedicated vessel bays aboard MV Wharf-Alpha. Returning to autonomous crane operations will run the standard automated cycle.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={onRetry}
                style={{
                  flex: 1,
                  padding: '12px 16px',
                  borderRadius: 8,
                  border: '1px solid #64748b',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#fff',
                  fontFamily: "'Space Mono', monospace",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                🔄 RETRY PRACTICE
              </button>
              <button
                type="button"
                onClick={onExit}
                style={{
                  flex: 1.5,
                  padding: '12px 16px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#2ecc71',
                  color: '#060a13',
                  fontFamily: "'Space Mono', monospace",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                [ RETURN TO AUTO CRANE ]
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ManualCraneSim = (props) => {
  const [simKey, setSimKey] = useState(0);
  return <ManualCraneSimContent key={simKey} onRetry={() => setSimKey((k) => k + 1)} {...props} />;
};

export default ManualCraneSim;