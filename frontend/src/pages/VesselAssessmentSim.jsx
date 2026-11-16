// VesselAssessmentSim.jsx
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const API_BASE = 'http://127.0.0.1:8000/api';

const CAMERA_MODES = [
  { id: 1, key: '1', label: 'CHASE' },
  { id: 2, key: '2', label: 'BRIDGE' },
  { id: 3, key: '3', label: 'FLYBY' },
  { id: 4, key: '4', label: 'ORBIT' }
];

const normalizeWeatherKey = (raw = 'Nominal') => {
  const upper = String(raw).toUpperCase();
  if (upper.includes('CYCLONE') || upper.includes('STORM')) return 'CYCLONE IMMINENT';
  if (upper.includes('DETERIORATING') || upper.includes('ROUGH')) return 'DETERIORATING';
  return 'NOMINAL';
};

// Synthesize authentic 5-short-blast COLREGs Rule 34 ship horn via Web Audio API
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
      osc1.frequency.setValueAtTime(146.8, start); // Low marine horn D3
      osc2.frequency.setValueAtTime(185.0, start); // Harmonic F#3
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
    // Ignore audio context block if triggered before user gesture
  }
};

const VesselAssessmentSimContent = ({
  scenario,
  username = 'Student',
  onExit,
  onRetry
}) => {
  const mountRef = useRef(null);

  const cfg = scenario?.configuration || {};
  const scenarioName = scenario?.name || 'Vessel Helm Assessment';
  const weatherKey = normalizeWeatherKey(cfg.weather || 'Nominal');
  const timeLimitSec = Math.max(60, (Number(cfg.time_limit_minutes) || 6) * 60);
  const minHullHealth = Number(cfg.minimum_hull_health) || 80;
  const maxEntrySpeedKts = Number(cfg.max_breakwater_speed) || 8;
  const rawQuestions = Array.isArray(cfg.questions) ? cfg.questions : [];

  const weatherRef = useRef(weatherKey);

  // Default to Panoramic Bridge View (Mode 2)
  const [cameraMode, setCameraMode] = useState(2);
  const cameraModeRef = useRef(2);
  const switchCameraMode = (m) => {
    setCameraMode(m);
    cameraModeRef.current = m;
  };

  // Active Sequential Checkpoint Question Queue (All questions fire in Sector 2)
  const [activePrompt, setActivePrompt] = useState(null);
  const isPausedRef = useRef(false);
  const sector2TriggeredRef = useRef(false);

  // Interactive Console Control States
  const [thrusterInput, setThrusterInput] = useState(0); // -1 (Port) to +1 (Starboard)
  const [hornPulse, setHornPulse] = useState(false);
  const telegraphDraggingRef = useRef(false);
  const thrusterDraggingRef = useRef(false);

  const [hud, setHud] = useState({
    speed: 0,
    throttle: 0,
    rpm: 0,
    rudder: 0,
    thruster: 0,
    rollDeg: 0,
    headingDeg: 0,
    health: 100,
    maxHeelRecorded: 0,
    collisions: 0,
    progress: 0,
    remainingSec: timeLimitSec,
    elapsedSec: 0,
    status: 'ACTIVE', // 'ACTIVE' | 'PASSED' | 'FAILED'
    failReason: '',
    finalScore: 0,
    correctAnswers: 0,
    sectorBadge: 'SECTOR 1 • OPEN FAIRWAY',
    channelNotice: '🧭 SECTOR 1 (0–450m): OPEN FAIRWAY — TEST HELM, TELEGRAPHS & BOW THRUSTER',
    radarBlips: [],
    radarWaypoints: []
  });

  const WALKTHROUGH_STEPS = [
    {
      id: 'thruster',
      title: 'Bow Thruster & COLREGs Horn',
      desc: 'Drag the joystick left/right or hold [Q] / [E] to push the ship bow sideways during tight U-turns. Press [H] or click HORN to sound 5 danger blasts.'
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

  // null = closed, 0..3 = active spotlight step
  const [walkthroughStep, setWalkthroughStep] = useState(null);
  const activeTourId = walkthroughStep !== null ? WALKTHROUGH_STEPS[walkthroughStep]?.id : null;

  const startWalkthrough = () => {
    switchCameraMode(2); // Ensure Bridge POV is visible so all console instruments highlight
    setWalkthroughStep(0);
  };

  const keysRef = useRef({
    w: false,
    s: false,
    a: false,
    d: false,
    q: false,
    e: false,
    space: false
  });

  const camOrbitRef = useRef({
    isRightDown: false,
    lastX: 0,
    lastY: 0,
    yawOffset: 0.34,
    pitchOffset: 2.0,
    zoomDist: 48
  });

  const answersRecordRef = useRef(
    rawQuestions.map((q, idx) => ({
      index: idx,
      answeredCorrectly: false,
      question: q
    }))
  );

  // Compact 1,500m Course Geometry:
  // Sector 1: Z = 0 to -450 (Clean channel warm-up)
  // Sector 2: Z = -450 to -650 (All checkpoint questions trigger at Z = -460 + crossing vessel)
  // Sector 3: Z = -650 to -1500 (U-turn headland at Z = -980 + logs, containers, rocks -> Harbor at X = 0, Z = -1500)
  const simRef = useRef({
    speed: 0,
    throttle: 0,
    rudderAngle: 0,
    thrusterForce: 0, // -1 (Port) to +1 (Starboard)
    yawRate: 0,
    heading: 0,
    rollAngle: 0,
    rollVelocity: 0,
    health: 100,
    maxHeelRecorded: 0,
    collisions: 0,
    distance: 0,
    targetDistance: 1500,
    targetPortX: 0,
    remainingSec: timeLimitSec,
    elapsedSec: 0,
    isTerminated: false,
    dynamicWeightFactor: 0.95,
    maxSpeedCap: 55,
    cameraShake: 0,
    waveAmp: 0.38
  });

  const submittedRef = useRef(false);
  const CAPSIZE_DEG = 42;

  const triggerHornSignal = () => {
    playShipHornBlasts(5);
    setHornPulse(true);
    setTimeout(() => setHornPulse(false), 1400);
  };

  const setTelegraphLevel = (pct) => {
    const clamped = Math.max(-25, Math.min(100, pct));
    simRef.current.throttle = (clamped / 100) * simRef.current.maxSpeedCap;
  };

  const submitAssessmentToBackend = async ({
    passed,
    finalHealth,
    timeSeconds,
    maxHeel,
    collisions,
    correctCount
  }) => {
    if (submittedRef.current) return;
    submittedRef.current = true;

    const totalQ = Math.max(1, answersRecordRef.current.length);
    const quizScorePct = answersRecordRef.current.length > 0 ? (correctCount / totalQ) * 100 : 100;
    const handlingScorePct = Math.max(0, Math.min(100, finalHealth));
    const weightedScore = passed
      ? Math.round(quizScorePct * 0.6 + handlingScorePct * 0.4)
      : Math.min(59, Math.round(quizScorePct * 0.5 + handlingScorePct * 0.3));

    setHud((prev) => ({
      ...prev,
      finalScore: weightedScore,
      correctAnswers: correctCount
    }));

    try {
      const storedId = localStorage.getItem('user_id');
      const studentId = storedId ? `STU-${String(storedId).padStart(3, '0')}` : username;

      await fetch(`${API_BASE}/instructor/dashboard/assessment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student: username,
          studentId,
          scenario: scenarioName,
          score: weightedScore,
          result: passed ? 'Passed' : 'Failed',
          date: new Date().toISOString(),
          finalHealth: Math.round(finalHealth),
          timeSeconds: Math.round(timeSeconds),
          maxHeel: Number(maxHeel.toFixed(1)),
          collisions
        })
      });
    } catch (err) {
      console.error('Failed to record assessment telemetry:', err);
    }
  };

  const handleSelectAnswer = (optionLetter) => {
    if (!activePrompt || activePrompt.isAnswered) return;

    const isCorrect = optionLetter === activePrompt.question.correctAnswer;
    const rec = answersRecordRef.current[activePrompt.index];
    if (rec) {
      rec.answeredCorrectly = isCorrect;
    }

    if (!isCorrect) {
      simRef.current.health = Math.max(0, simRef.current.health - 10);
    }

    setActivePrompt({
      ...activePrompt,
      selectedOption: optionLetter,
      isAnswered: true,
      isCorrect
    });
  };

  // Advance to next Sector 2 question or release pause into Sector 3 Obstacle Gauntlet
  const handleAdvanceOrResume = () => {
    if (!activePrompt) return;
    const s = simRef.current;

    if (s.health < minHullHealth && !s.isTerminated) {
      setActivePrompt(null);
      isPausedRef.current = false;
      s.isTerminated = true;
      const reason = `HULL INTEGRITY BELOW MINIMUM (${Math.round(s.health)}% < ${minHullHealth}% REQUIRED).`;
      const correctCount = answersRecordRef.current.filter((c) => c.answeredCorrectly).length;
      setHud((prev) => ({
        ...prev,
        status: 'FAILED',
        health: Math.round(s.health),
        failReason: reason
      }));
      submitAssessmentToBackend({
        passed: false,
        finalHealth: s.health,
        timeSeconds: s.elapsedSec,
        maxHeel: s.maxHeelRecorded,
        collisions: s.collisions,
        correctCount
      });
      return;
    }

    const nextIdx = activePrompt.index + 1;
    if (nextIdx < answersRecordRef.current.length) {
      setActivePrompt({
        index: nextIdx,
        question: answersRecordRef.current[nextIdx].question,
        selectedOption: null,
        isAnswered: false,
        isCorrect: false
      });
    } else {
      setActivePrompt(null);
      isPausedRef.current = false;
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const initialW = weatherRef.current;
    const initCyclone = initialW === 'CYCLONE IMMINENT';
    const initDet = initialW === 'DETERIORATING';

    const skyHex = initCyclone ? 0x0f1a26 : initDet ? 0x3b4d5e : 0x5da9e9;
    scene.background = new THREE.Color(skyHex);
    scene.fog = new THREE.FogExp2(skyHex, initCyclone ? 0.0017 : initDet ? 0.0011 : 0.0007);

    const camera = new THREE.PerspectiveCamera(
      62,
      container.clientWidth / container.clientHeight,
      0.5,
      3000
    );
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

    const waterGeo = new THREE.PlaneGeometry(3200, 3200, 112, 112);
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

    const rainCount = 1800;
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

    for (let i = 0; i < 8; i++) {
      const cGroup = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(9 + (p % 2) * 4, 1), cloudMat);
        puff.scale.set(1.6, 0.62, 1.25);
        puff.position.set((p - 1) * 10, (p % 2) * 2.2, (p % 2) * 4);
        cGroup.add(puff);
      }
      const relX = -200 + i * 55;
      const relY = 66 + (i % 3) * 10;
      const relZ = -240 + ((i * 61) % 300);
      cGroup.position.set(relX, relY, relZ);
      scene.add(cGroup);
      clouds.push({
        group: cGroup,
        relX,
        relY,
        relZ,
        speedX: 1.4 + (i % 3) * 0.5,
        speedZ: 6.0 + (i % 3) * 1.6
      });
    }

    // Own-Ship Model (MV Wharf-Alpha)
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

    const isoColors = [0x0284c7, 0xd97706, 0x059669, 0x991b1b, 0x7c3aed];
    [-36, -24, -12, 0, 12, 24].forEach((bx, bIdx) => {
      [-6.5, 0, 6.5].forEach((rz, rIdx) => {
        for (let tier = 0; tier < 2; tier++) {
          const cMesh = new THREE.Mesh(
            new THREE.BoxGeometry(11.2, 3.2, 3.2),
            new THREE.MeshLambertMaterial({ color: isoColors[(bIdx + rIdx + tier) % isoColors.length] })
          );
          cMesh.position.set(bx, 10.1 + tier * 3.25, rz);
          shipModelGroup.add(cMesh);
        }
      });
    });

    const bridgeCamNode = new THREE.Object3D();
    bridgeCamNode.position.set(0, 8.1, 3.8);
    hullTiltGroup.add(bridgeCamNode);

    const foamStreakCount = 90;
    const foamStreaks = [];
    const streakGeo = new THREE.PlaneGeometry(0.45, 7.5);
    streakGeo.rotateX(-Math.PI / 2);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });

    for (let i = 0; i < foamStreakCount; i++) {
      const sMesh = new THREE.Mesh(streakGeo, streakMat);
      const side = i % 2 === 0 ? -1 : 1;
      const laneX = side * (6.2 + Math.random() * 95);
      const offsetZ = (Math.random() - 0.5) * 320;
      sMesh.position.set(laneX, 0.14, offsetZ);
      scene.add(sMesh);
      foamStreaks.push({ mesh: sMesh, baseX: laneX });
    }

    // Compact 1,500m Course Waypoints (Includes U-Detour around Sector 3 Big Land Promontory)
    const fairwayWaypoints = [
      { x: 0, z: 0 },
      { x: 0, z: -450 },    // Sector 2 Checkpoint Entry
      { x: 0, z: -720 },    // Sector 3 Entry
      { x: 145, z: -980 },  // Starboard U-Bypass around Big Land Headland
      { x: 0, z: -1240 },   // Re-enter Main Fairway
      { x: 0, z: -1500 }    // Harbor Breakwater Lighthouses
    ];

    const obstacles = [];
    const channelBuoys = [];
    const floatingLogs = [];

    const rockMat = new THREE.MeshLambertMaterial({ color: 0x475569, flatShading: true });
    const darkRockMat = new THREE.MeshLambertMaterial({ color: 0x334155, flatShading: true });
    const islandVegMat = new THREE.MeshLambertMaterial({ color: 0x1e4620, flatShading: true });
    const sandMat = new THREE.MeshLambertMaterial({ color: 0x92784e, flatShading: true });
    const logBarkMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });
    const buoyRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const buoyGreenMat = new THREE.MeshBasicMaterial({ color: 0x2ecc71 });

    const spawnChannelBuoyPair = (cx, cz, halfWidth = 48) => {
      [
        { side: -1, isGreen: true },
        { side: 1, isGreen: false }
      ].forEach((b) => {
        const bx = cx + halfWidth * b.side;
        const bGroup = new THREE.Group();
        bGroup.position.set(bx, 0, cz);
        const floatBase = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.4, 2.2, 10),
          b.isGreen ? buoyGreenMat : buoyRedMat
        );
        floatBase.position.y = 1.0;
        bGroup.add(floatBase);
        const topLamp = new THREE.Mesh(
          new THREE.SphereGeometry(0.75, 8, 8),
          b.isGreen ? buoyGreenMat : buoyRedMat
        );
        topLamp.position.y = 2.6;
        bGroup.add(topLamp);
        scene.add(bGroup);
        channelBuoys.push({ x: bx, z: cz, isPortGreen: b.isGreen, mesh: bGroup });
      });
    };

    // Sector 1 Buoys (Clean Open Channel: Z = -120, -260, -400)
    [-120, -260, -400].forEach((z) => spawnChannelBuoyPair(0, z, 52));

    // Sector 2 Crossing Steamer (Moves across fairway during Checkpoint zone)
    const steamer = new THREE.Group();
    steamer.position.set(-140, 0, -560);
    steamer.rotation.y = Math.PI / 2;
    const sRed = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.8, 38), redBootMat);
    sRed.position.y = 0.8;
    const sWhite = new THREE.Mesh(new THREE.BoxGeometry(9.0, 3.6, 40), whiteSuperMat);
    sWhite.position.y = 4.0;
    const sBridge = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.8, 22), whiteSuperMat);
    sBridge.position.set(0, 7.5, 2.5);
    steamer.add(sRed, sWhite, sBridge);
    [0, 6.5].forEach((fz) => {
      const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 4.8, 12), funnelAmberMat);
      funnel.position.set(0, 10.5, fz);
      steamer.add(funnel);
    });
    scene.add(steamer);
    obstacles.push({
      mesh: steamer,
      type: 'STEAMER',
      label: 'Crossing Vessel',
      radius: 18,
      vx: 11,
      triggerZ: -380,
      active: false,
      cooldown: 0
    });

    // =========================================================================
    // SECTOR 3 (Z = -650 to -1420): U-TURN BIG LAND PROMONTORY, ROCKS, LOGS & DRIFTED CARGO
    // =========================================================================

    // 1. BIG LAND HEADLAND JUTTING ACROSS MAIN CHANNEL (Forces wide "U" detour to Starboard +X)
    const bigLandGroup = new THREE.Group();
    bigLandGroup.position.set(-45, 0, -980);

    const beachBase = new THREE.Mesh(new THREE.CylinderGeometry(78, 92, 5, 14), sandMat);
    beachBase.scale.set(1.35, 1, 1.15);
    beachBase.position.y = 1.5;
    bigLandGroup.add(beachBase);

    const cliffMass1 = new THREE.Mesh(new THREE.DodecahedronGeometry(62, 1), rockMat);
    cliffMass1.scale.set(1.3, 0.75, 1.1);
    cliffMass1.position.set(-12, 14, 0);
    bigLandGroup.add(cliffMass1);

    const forestCrown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(48, 1), islandVegMat);
    forestCrown1.scale.set(1.25, 0.65, 1.05);
    forestCrown1.position.set(-14, 28, -4);
    bigLandGroup.add(forestCrown1);

    const cliffMass2 = new THREE.Mesh(new THREE.DodecahedronGeometry(42, 1), darkRockMat);
    cliffMass2.scale.set(1.2, 0.65, 1.0);
    cliffMass2.position.set(42, 9, 8);
    bigLandGroup.add(cliffMass2);

    // Warning Beacon on Eastern Tip of Big Land so the U-turn apex is clearly visible
    const tipPole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 12, 8), funnelAmberMat);
    tipPole.position.set(82, 7, 0);
    const tipLamp = new THREE.Mesh(
      new THREE.SphereGeometry(1.6, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    tipLamp.position.set(82, 14, 0);
    bigLandGroup.add(tipPole, tipLamp);

    scene.add(bigLandGroup);
    // Two overlapping collision circles covering the Big Land headland
    obstacles.push({
      mesh: { position: new THREE.Vector3(-65, 0, -980) },
      type: 'LAND',
      label: 'Headland Promontory',
      radius: 68,
      vx: 0,
      cooldown: 0
    });
    obstacles.push({
      mesh: { position: new THREE.Vector3(12, 0, -980) },
      type: 'LAND',
      label: 'Headland Shoal Tip',
      radius: 44,
      vx: 0,
      cooldown: 0
    });

    // U-Turn Channel Buoys guiding the Starboard bypass around Big Land
    spawnChannelBuoyPair(155, -840, 42);
    spawnChannelBuoyPair(175, -980, 42);
    spawnChannelBuoyPair(155, -1120, 42);

    // 2. Jagged Reef Rocks in Sector 3
    [
      { x: 38, z: -740, r: 14 },
      { x: -32, z: -810, r: 16 },
      { x: 195, z: -910, r: 13 },
      { x: 122, z: -1050, r: 12 },
      { x: -28, z: -1230, r: 15 },
      { x: 42, z: -1330, r: 14 }
    ].forEach((rk) => {
      const rockMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(rk.r, 0), darkRockMat);
      rockMesh.scale.set(1.2, 0.65, 1.1);
      rockMesh.position.set(rk.x, 1.8, rk.z);
      scene.add(rockMesh);
      obstacles.push({
        mesh: rockMesh,
        type: 'ROCK',
        label: 'Reef Outcrop',
        radius: rk.r * 0.9,
        vx: 0,
        cooldown: 0
      });
    });

    // 3. Floating Timber Logs drifting across Sector 3
    [
      { x: -18, z: -710, rotY: 0.4, driftVx: 2.2 },
      { x: 145, z: -890, rotY: 1.1, driftVx: -2.4 },
      { x: 165, z: -1080, rotY: 0.7, driftVx: -2.0 },
      { x: 15, z: -1270, rotY: 1.3, driftVx: 2.5 },
      { x: -22, z: -1360, rotY: 0.5, driftVx: 1.8 }
    ].forEach((lg, idx) => {
      const logGroup = new THREE.Group();
      logGroup.position.set(lg.x, 0.35, lg.z);
      logGroup.rotation.y = lg.rotY;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.3, 18, 8),
        logBarkMat
      );
      trunk.rotation.z = Math.PI / 2;
      logGroup.add(trunk);
      scene.add(logGroup);
      floatingLogs.push({ mesh: logGroup, phase: idx * 1.4, driftVx: lg.driftVx, originX: lg.x });
      obstacles.push({
        mesh: logGroup,
        type: 'LOG',
        label: 'Drifting Timber Log',
        radius: 8.5,
        vx: 0,
        cooldown: 0
      });
    });

    // 4. Lost / Drifted ISO Cargo Containers bobbing in Sector 3
    [
      { x: 24, z: -775, color: 0xd97706 },
      { x: 132, z: -945, color: 0x991b1b },
      { x: 182, z: -1025, color: 0x0284c7 },
      { x: -12, z: -1305, color: 0x059669 }
    ].forEach((ct, idx) => {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(12, 3.4, 3.6),
        new THREE.MeshLambertMaterial({ color: ct.color })
      );
      box.position.set(ct.x, 0.8, ct.z);
      box.rotation.y = 0.55 + idx * 0.6;
      box.rotation.z = 0.12;
      scene.add(box);
      floatingLogs.push({ mesh: box, phase: idx * 2.1 + 0.5, driftVx: 0, originX: ct.x });
      obstacles.push({
        mesh: box,
        type: 'CARGO',
        label: 'Adrift Cargo Container',
        radius: 7.5,
        vx: 0,
        cooldown: 0
      });
    });

    // Harbor Breakwater Lighthouses at Z = -1500
    const harborGroup = new THREE.Group();
    harborGroup.position.set(0, 0, -simRef.current.targetDistance);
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
      const lanternRoom = new THREE.Mesh(
        new THREE.CylinderGeometry(2.5, 2.5, 5, 12),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      lanternRoom.position.y = 32.5;
      lhGroup.add(lanternRoom);
      const beamGeo = new THREE.ConeGeometry(7, 55, 16, 1, true);
      beamGeo.translate(0, -27.5, 0);
      beamGeo.rotateX(Math.PI / 2);
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide
      });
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

    // Keyboard Controls (Includes [Q]/[E] Bow Thruster & [H] Ship Horn)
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
      camOrbitRef.current.pitchOffset = Math.max(
        -6,
        Math.min(26, camOrbitRef.current.pitchOffset + dy * 0.08)
      );
    };
    const onMouseUp = (e) => {
      if (e.button === 2) camOrbitRef.current.isRightDown = false;
    };
    const onWheel = (e) => {
      camOrbitRef.current.zoomDist = Math.max(
        18,
        Math.min(68, camOrbitRef.current.zoomDist + e.deltaY * 0.025)
      );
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

    const failRun = (reason) => {
      const s = simRef.current;
      if (s.isTerminated) return;
      s.isTerminated = true;
      const correctCount = answersRecordRef.current.filter((c) => c.answeredCorrectly).length;
      setHud((prev) => ({
        ...prev,
        status: 'FAILED',
        health: Math.round(s.health),
        failReason: reason
      }));
      submitAssessmentToBackend({
        passed: false,
        finalHealth: s.health,
        timeSeconds: s.elapsedSec,
        maxHeel: s.maxHeelRecorded,
        collisions: s.collisions,
        correctCount
      });
    };

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const rawDt = Math.min(clock.getDelta(), 0.05);
      const dt = isPausedRef.current ? 0 : rawDt;
      const elapsed = clock.getElapsedTime();
      const s = simRef.current;

      const isCyclone = weatherKey === 'CYCLONE IMMINENT';
      const isDeteriorating = weatherKey === 'DETERIORATING';
      const waveAmp = isCyclone ? 1.4 : isDeteriorating ? 0.8 : 0.4;
      s.waveAmp = waveAmp;

      searchlights.forEach((beam, idx) => {
        beam.rotation.y = elapsed * (idx === 0 ? 1.2 : -1.2);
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

      foamStreaks.forEach((fs) => {
        if (fs.mesh.position.z - shipWorldZ > 155) {
          fs.mesh.position.z = shipWorldZ - 165 - Math.random() * 35;
          const side = fs.baseX < 0 ? -1 : 1;
          fs.mesh.position.x = shipWorldX + side * (6.2 + Math.random() * 95);
        }
        fs.mesh.position.y =
          evaluateOceanSurfaceY(fs.mesh.position.x, fs.mesh.position.z, elapsed, waveAmp) + 0.12;
      });

      if (!isPausedRef.current) {
        clouds.forEach((cl) => {
          cl.relX += cl.speedX * dt;
          cl.relZ += cl.speedZ * dt;
          if (cl.relX > 260) cl.relX = -260;
          if (cl.relZ > 190) cl.relZ = -310;
          cl.group.position.set(shipWorldX + cl.relX, cl.relY, shipWorldZ + cl.relZ);
        });

        // Bob & drift floating logs and containers in Sector 3
        floatingLogs.forEach((fl) => {
          fl.mesh.position.y =
            evaluateOceanSurfaceY(fl.mesh.position.x, fl.mesh.position.z, elapsed, waveAmp) + 0.35;
          fl.mesh.rotation.z = Math.sin(elapsed * 2.1 + fl.phase) * 0.14;
          if (fl.driftVx !== 0) {
            fl.mesh.position.x = fl.originX + Math.sin(elapsed * 0.45 + fl.phase) * 18;
          }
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
      }

      if (!s.isTerminated && !isPausedRef.current) {
        s.elapsedSec += dt;
        s.remainingSec = Math.max(0, s.remainingSec - dt);
        if (s.remainingSec <= 0) {
          failRun('ASSESSMENT TIME EXPIRED (00:00) BEFORE REACHING HARBOR BREAKWATER.');
        }

        // Throttle & Engine Order Telegraph
        if (keysRef.current.space) {
          s.throttle = THREE.MathUtils.lerp(s.throttle, 0, 3.2 * dt);
          s.speed = THREE.MathUtils.lerp(s.speed, 0, 2.2 * dt);
          s.rollVelocity *= Math.pow(0.4, dt);
        } else {
          if (keysRef.current.w) {
            s.throttle = Math.min(s.maxSpeedCap, s.throttle + 24 * dt);
          }
          if (keysRef.current.s) {
            if (s.throttle > 0) {
              s.throttle = Math.max(0, s.throttle - 45 * dt);
            } else {
              s.throttle = Math.max(-14, s.throttle - 16 * dt);
            }
          }
        }
        if (s.throttle > s.maxSpeedCap) s.throttle = s.maxSpeedCap;
        s.speed += (s.throttle - s.speed) * 1.65 * dt;

        // Rudder Angle ([A]/[D])
        const rudderSpeed = 52;
        if (keysRef.current.a) {
          s.rudderAngle = Math.min(35, s.rudderAngle + rudderSpeed * dt);
        } else if (keysRef.current.d) {
          s.rudderAngle = Math.max(-35, s.rudderAngle - rudderSpeed * dt);
        } else {
          s.rudderAngle *= Math.pow(0.25, dt);
        }

        // Bow Thruster Joystick ([Q] Port = +1, [E] Starboard = -1, or mouse drag)
        if (keysRef.current.q) {
          s.thrusterForce = 1;
        } else if (keysRef.current.e) {
          s.thrusterForce = -1;
        } else if (!thrusterDraggingRef.current) {
          s.thrusterForce *= Math.pow(0.08, dt);
          if (Math.abs(s.thrusterForce) < 0.02) s.thrusterForce = 0;
        }

        // Combined Rudder + Bow Thruster Yaw & Lateral Bow Push
        const effectiveSpeedFactor =
          Math.max(0.24, Math.abs(s.speed) / 35) * (s.speed >= 0 ? 1 : -0.5);
        const rudderYaw = (s.rudderAngle / 35) * 0.72 * effectiveSpeedFactor;
        const thrusterYaw = s.thrusterForce * 0.38; // Works even at 0 knots for tight U-turns!
        const targetYawRate = rudderYaw + thrusterYaw;

        s.yawRate += (targetYawRate - s.yawRate) * (2.0 / s.dynamicWeightFactor) * dt;
        s.heading += s.yawRate * dt;

        // Roll / Heel Physics
        const speedRatio = Math.abs(s.speed) / 32;
        const centrifugalRollTorque = rudderYaw * speedRatio * 74 * s.dynamicWeightFactor;
        const rollAmp = isCyclone ? 9.8 : isDeteriorating ? 5.0 : 1.7;
        const swellTorque = Math.sin(elapsed * OMEGA_LONG) * (rollAmp * 0.62);

        s.rollVelocity +=
          (centrifugalRollTorque + swellTorque - s.rollAngle * 2.4 - s.rollVelocity * 1.65) * dt;
        s.rollAngle += s.rollVelocity * dt * 12;

        const absRoll = Math.abs(s.rollAngle);
        if (absRoll > s.maxHeelRecorded) s.maxHeelRecorded = absRoll;

        if (absRoll >= CAPSIZE_DEG) {
          s.health = 0;
          failRun(`VESSEL CAPSIZED (${Math.round(absRoll)}° HEEL EXCEEDED 42° LIMIT).`);
        }

        const forwardStep = s.speed * 0.68 * dt;
        const lateralBowPush = -s.thrusterForce * 4.2 * dt;
        playerGroup.position.x +=
          -Math.sin(s.heading) * forwardStep + Math.cos(s.heading) * lateralBowPush;
        playerGroup.position.z +=
          -Math.cos(s.heading) * forwardStep - Math.sin(s.heading) * lateralBowPush;
        playerGroup.rotation.y = s.heading;

        hullTiltGroup.rotation.z = THREE.MathUtils.degToRad(s.rollAngle);
        hullTiltGroup.position.y =
          Math.sin(elapsed * OMEGA_LONG + 0.4) * (waveAmp * 0.34) +
          Math.cos(elapsed * OMEGA_MID) * (waveAmp * 0.18);
        hullTiltGroup.rotation.x =
          Math.cos(elapsed * OMEGA_MID) * (isCyclone ? 3.5 : isDeteriorating ? 1.9 : 0.85) * 0.01;

        s.distance = Math.min(Math.abs(s.targetDistance), Math.abs(playerGroup.position.z));

        // SECTOR 2 TRIGGER: Pause 3D and fire ALL configured questions sequentially at Z <= -460
        if (
          !sector2TriggeredRef.current &&
          playerGroup.position.z <= -460 &&
          answersRecordRef.current.length > 0
        ) {
          sector2TriggeredRef.current = true;
          isPausedRef.current = true;
          keysRef.current = { w: false, s: false, a: false, d: false, q: false, e: false, space: false };
          setActivePrompt({
            index: 0,
            question: answersRecordRef.current[0].question,
            selectedOption: null,
            isAnswered: false,
            isCorrect: false
          });
        }

        // Obstacles & Collisions (Crossing Steamer, Big Land Headland, Rocks, Logs, Adrift Containers)
        obstacles.forEach((obs) => {
          if (obs.cooldown > 0) obs.cooldown = Math.max(0, obs.cooldown - dt);
          if (obs.type === 'STEAMER') {
            if (obs.triggerZ && !obs.active && playerGroup.position.z < obs.triggerZ) {
              obs.active = true;
            }
            if (obs.active && obs.vx !== 0) {
              obs.mesh.position.x += obs.vx * dt;
            }
          }

          const dx = playerGroup.position.x - obs.mesh.position.x;
          const dz = playerGroup.position.z - obs.mesh.position.z;
          const dist = Math.hypot(dx, dz);

          const minSep = obs.radius + 6.0;
          if (dist < minSep) {
            const nx = dx / (dist || 1);
            const nz = dz / (dist || 1);
            playerGroup.position.x += nx * (minSep - dist) * 0.9;
            playerGroup.position.z += nz * (minSep - dist) * 0.9;

            if (obs.cooldown <= 0) {
              obs.cooldown = 1.1;
              s.collisions += 1;
              const impactSpeed = Math.max(10, Math.abs(s.speed));
              const speedFactor = Math.min(2.0, impactSpeed / 20);
              const baseDmg = obs.type === 'LOG' || obs.type === 'CARGO' ? 18 : 30;
              const damage = Math.round(baseDmg * speedFactor);
              s.health = Math.max(0, s.health - damage);
              s.yawRate += (nx >= 0 ? -1 : 1) * 0.75 * speedFactor;
              s.rollVelocity += (nx >= 0 ? -1 : 1) * 14 * speedFactor;
              s.rollAngle += (nx >= 0 ? -1 : 1) * 12 * speedFactor;

              s.speed = -Math.max(5, impactSpeed * 0.35);
              s.throttle = Math.min(0, s.throttle);
              s.cameraShake = 1.5 + speedFactor * 1.1;

              if (s.health < minHullHealth) {
                failRun(
                  `COLLISION WITH ${obs.label.toUpperCase()}! Hull health (${Math.round(s.health)}%) dropped below ${minHullHealth}%.`
                );
              }
            }
          }
        });

        // Harbor Breakwater Gate Completion Check (Z = -1500)
        const distToGateCenter = Math.hypot(
          playerGroup.position.x - s.targetPortX,
          playerGroup.position.z - -s.targetDistance
        );
        if (playerGroup.position.z <= -s.targetDistance + 15 && distToGateCenter < 85) {
          const entryKnots = Math.abs(s.speed) * 0.54;
          const correctCount = answersRecordRef.current.filter((c) => c.answeredCorrectly).length;

          if (entryKnots > maxEntrySpeedKts) {
            failRun(
              `BREAKWATER SPEED BREACHED (${entryKnots.toFixed(1)} KTS > ${maxEntrySpeedKts} KTS MAX ENTRY SPEED).`
            );
          } else if (s.health < minHullHealth) {
            failRun(
              `HULL HEALTH BELOW THRESHOLD (${Math.round(s.health)}% < ${minHullHealth}% REQUIRED).`
            );
          } else {
            s.isTerminated = true;
            setHud((prev) => ({
              ...prev,
              status: 'PASSED',
              progress: 100,
              health: Math.round(s.health)
            }));
            submitAssessmentToBackend({
              passed: true,
              finalHealth: s.health,
              timeSeconds: s.elapsedSec,
              maxHeel: s.maxHeelRecorded,
              collisions: s.collisions,
              correctCount
            });
          }
        }
      }

      // Camera Director
      const mId = cameraModeRef.current;
      const orb = camOrbitRef.current;
      const isBridgeCam = mId === 2;

      if (isBridgeCam) {
        if (camera.fov !== 62) {
          camera.fov = 62;
          camera.updateProjectionMatrix();
        }
        exteriorBridgeGroup.visible = false;
        const camPos = new THREE.Vector3();
        const camQuat = new THREE.Quaternion();
        bridgeCamNode.getWorldPosition(camPos);
        bridgeCamNode.getWorldQuaternion(camQuat);
        camera.position.copy(camPos);
        camera.quaternion.copy(camQuat);
      } else {
        if (camera.fov !== 55) {
          camera.fov = 55;
          camera.updateProjectionMatrix();
        }
        exteriorBridgeGroup.visible = true;

        if (mId === 1) {
          const totalCamAngle = s.heading + orb.yawOffset;
          camera.position.lerp(
            new THREE.Vector3(
              playerGroup.position.x + Math.sin(totalCamAngle) * orb.zoomDist,
              Math.max(3.5, 15.5 + orb.pitchOffset),
              playerGroup.position.z + Math.cos(totalCamAngle) * orb.zoomDist
            ),
            8.0 * rawDt
          );
          camera.lookAt(playerGroup.position.x, 3.5, playerGroup.position.z);
        } else if (mId === 3) {
          const flyZ = ((elapsed * 12) % 72) - 36;
          camera.position.lerp(
            new THREE.Vector3(playerGroup.position.x + 22, 4.0, playerGroup.position.z - flyZ),
            6.0 * rawDt
          );
          camera.lookAt(playerGroup.position.x, 4.5, playerGroup.position.z - 4);
        } else {
          camera.position.lerp(
            new THREE.Vector3(
              playerGroup.position.x + Math.sin(orb.yawOffset) * orb.zoomDist,
              Math.max(4.0, 14.0 + orb.pitchOffset),
              playerGroup.position.z + Math.cos(orb.yawOffset) * orb.zoomDist
            ),
            8.0 * rawDt
          );
          camera.lookAt(playerGroup.position.x, 4.5, playerGroup.position.z);
        }
      }

      if (s.cameraShake > 0) {
        camera.position.x += (Math.random() - 0.5) * s.cameraShake * 2.2;
        camera.position.y += (Math.random() - 0.5) * s.cameraShake * 2.2;
        s.cameraShake = Math.max(0, s.cameraShake - 3.5 * rawDt);
      }

      // 10Hz HUD Telemetry
      hudTimer += rawDt;
      if (hudTimer > 0.1) {
        hudTimer = 0;
        const absRoll = Math.round(Math.abs(s.rollAngle));
        const pz = playerGroup.position.z;

        let sectorBadge = 'SECTOR 1 • OPEN FAIRWAY';
        let chanNotice = '🧭 SECTOR 1 (0–450m): OPEN FAIRWAY — TEST HELM, TELEGRAPHS & BOW THRUSTER';

        if (pz <= -450 && pz > -650) {
          sectorBadge = 'SECTOR 2 • CHECKPOINT ZONE';
          chanNotice = '📋 SECTOR 2 (450–650m): CHECKPOINT EVALUATION & CROSSING TRAFFIC';
        } else if (pz <= -650) {
          sectorBadge = 'SECTOR 3 • U-TURN GAUNTLET';
          chanNotice = `⚠️ SECTOR 3 (650–1,500m): STEER WIDE "U" AROUND HEADLAND, DODGE LOGS/CARGO & ENTER < ${maxEntrySpeedKts} KTS`;
        }

        const RADAR_RANGE = 750;
        const cosH = Math.cos(s.heading);
        const sinH = Math.sin(s.heading);
        const toRadarCoords = (wx, wz, color, size = 5) => {
          const dx = wx - playerGroup.position.x;
          const dz = wz - playerGroup.position.z;
          const rx = dx * cosH - dz * sinH;
          const rz = dx * sinH + dz * cosH;
          if (Math.hypot(rx, rz) > RADAR_RANGE) return null;
          return { x: (rx / RADAR_RANGE) * 72, y: (rz / RADAR_RANGE) * 72, color, size };
        };

        const blips = [];
        obstacles.forEach((obs) => {
          if (obs.type === 'STEAMER' && !obs.active) return;
          const col =
            obs.type === 'STEAMER'
              ? '#ef4444'
              : obs.type === 'LAND'
              ? '#f59e0b'
              : '#fb923c';
          const sz = obs.type === 'LAND' ? 11 : obs.type === 'STEAMER' ? 6.5 : 4.5;
          const b = toRadarCoords(obs.mesh.position.x, obs.mesh.position.z, col, sz);
          if (b) blips.push(b);
        });

        channelBuoys.forEach((cb) => {
          const b = toRadarCoords(cb.x, cb.z, cb.isPortGreen ? '#2ecc71' : '#f87171', 3.2);
          if (b) blips.push(b);
        });

        [-58, 0, 58].forEach((lx) => {
          const hb = toRadarCoords(lx, -s.targetDistance, '#38bdf8', lx === 0 ? 7 : 5.5);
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
          thruster: Number(s.thrusterForce.toFixed(2)),
          rollDeg: absRoll,
          headingDeg: normHeading,
          health: Math.round(s.health),
          maxHeelRecorded: s.maxHeelRecorded,
          collisions: s.collisions,
          progress: Math.min(100, Math.round((s.distance / Math.abs(s.targetDistance)) * 100)),
          remainingSec: Math.ceil(s.remainingSec),
          elapsedSec: Math.round(s.elapsedSec),
          sectorBadge,
          channelNotice: chanNotice,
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
      renderer.dispose();
    };
  }, []);

  const isCriticalHeel = hud.rollDeg >= 24;
  const isCautionHeel = hud.rollDeg >= 15 && hud.rollDeg < 24;
  const rollColor = isCriticalHeel ? '#ef4444' : isCautionHeel ? '#f1c40f' : '#2ecc71';
  const heelStatusTag = isCriticalHeel ? '[CRITICAL]' : isCautionHeel ? '[CAUTION]' : '[STABLE]';
  const speedKnots = (Math.abs(hud.speed) * 0.54).toFixed(1);

  const remMins = String(Math.floor(hud.remainingSec / 60)).padStart(2, '0');
  const remSecs = String(hud.remainingSec % 60).padStart(2, '0');

  // Dial needle angles
  const rpmNeedleAngle = -120 + (hud.rpm / 120) * 240; // -120deg (0 RPM) to +120deg (120 RPM)
  const rudderNeedleAngle = (-hud.rudder / 35) * 90; // -90deg (35 STBD) to +90deg (35 PORT)

  const navMetricsContent = (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <div style={{ fontSize: 9, color: '#94a3b8', fontWeight: 700, letterSpacing: 0.7 }}>
          SPEED / ENTRY LIMIT
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', whiteSpace: 'nowrap' }}>
          <span
            style={{
              fontFamily: "'Space Mono', monospace",
              fontSize: 15,
              fontWeight: 'bold',
              color: hud.speed < 0 ? '#ef4444' : '#38bdf8'
            }}
          >
            {hud.speed < 0 ? '-' : ''}
            {speedKnots} KTS
          </span>
          <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 10, color: '#64748b', fontWeight: 'bold' }}>
            MAX {maxEntrySpeedKts} KT
          </span>
        </div>
        <div style={{ width: '100%', height: 6, background: 'rgba(255, 255, 255, 0.08)', borderRadius: 4, overflow: 'hidden' }}>
          <div
            style={{
              width: `${Math.min(100, (Math.abs(hud.speed) / 55) * 100)}%`,
              height: '100%',
              background: hud.speed < 0 ? '#ef4444' : '#38bdf8',
              transition: 'width 0.1s linear'
            }}
          />
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
          borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
          borderRight: '1px solid rgba(255, 255, 255, 0.08)',
          padding: '0 14px'
        }}
      >
        <div style={{ fontSize: 9, color: '#94a3b8', fontWeight: 700, letterSpacing: 0.7 }}>HELM ANGLE</div>
        <div
          style={{
            fontFamily: "'Space Mono', monospace",
            fontSize: 13,
            fontWeight: 'bold',
            whiteSpace: 'nowrap',
            color: hud.rudder > 0 ? '#2ecc71' : hud.rudder < 0 ? '#f1c40f' : '#e2e8f0'
          }}
        >
          {hud.rudder > 0
            ? `PORT ${hud.rudder}°`
            : hud.rudder < 0
            ? `STBD ${Math.abs(hud.rudder)}°`
            : 'MIDSHIPS 0°'}
        </div>
        <div style={{ position: 'relative', width: '100%', height: 6, background: 'rgba(255, 255, 255, 0.08)', borderRadius: 4, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, background: '#ffffff', transform: 'translateX(-50%)', zIndex: 2 }} />
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: hud.rudder >= 0 ? `${50 - (hud.rudder / 35) * 50}%` : '50%',
              width: `${(Math.abs(hud.rudder) / 35) * 50}%`,
              background: hud.rudder >= 0 ? '#2ecc71' : '#f1c40f',
              transition: 'all 0.08s linear'
            }}
          />
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <div style={{ fontSize: 9, color: '#94a3b8', fontWeight: 700, letterSpacing: 0.7 }}>HEEL / LIMIT</div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', whiteSpace: 'nowrap' }}>
          <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 13, fontWeight: 'bold', color: rollColor }}>
            {hud.rollDeg}° / {CAPSIZE_DEG}°
          </span>
          <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 9.5, fontWeight: 'bold', color: rollColor }}>
            {heelStatusTag}
          </span>
        </div>
        <div
          style={{
            width: '100%',
            height: 6,
            background: 'rgba(255, 255, 255, 0.08)',
            border: `1px solid ${isCriticalHeel ? '#ef4444' : 'rgba(255, 255, 255, 0.08)'}`,
            borderRadius: 4,
            overflow: 'hidden'
          }}
        >
          <div
            style={{
              width: `${Math.min(100, (hud.rollDeg / CAPSIZE_DEG) * 100)}%`,
              height: '100%',
              background: rollColor,
              transition: 'width 0.08s linear, background 0.15s ease'
            }}
          />
        </div>
      </div>
    </>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 10060, background: '#050811', fontFamily: "'Inter', sans-serif", userSelect: 'none' }}>
      <style>{`
        @keyframes radarSweepSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>

      <div ref={mountRef} style={{ width: '100vw', height: '100vh' }} />

      {/* PANORAMIC WHEELHOUSE OVERLAY (MODE 2) WITH INTERACTIVE BRIDGE INSTRUMENTS */}
      {cameraMode === 2 && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 10012, pointerEvents: 'none', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Ceiling Visor */}
          <div style={{ width: '100%', height: '6%', background: 'linear-gradient(180deg, #060c16 0%, #0b121e 80%, #131f30 100%)', borderBottom: '2px solid #1e2d42' }} />

          {/* Triple Window Band */}
          <div style={{ flex: 1, display: 'flex', position: 'relative' }}>
            <div style={{ width: '2%', background: 'linear-gradient(90deg, #060c16 0%, #0d1826 60%, #111f30 100%)', borderRight: '1px solid rgba(255,255,255,0.06)' }} />
            <div style={{ flex: 1, background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.05) 0%, transparent 45%)', border: '1px solid rgba(255, 255, 255, 0.08)', borderTop: 'none', borderBottom: 'none' }} />
            <div style={{ width: 7, background: 'linear-gradient(90deg, #0d1826 0%, #1e293b 50%, #0d1826 100%)' }} />
            <div style={{ flex: 2.2, background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.05) 0%, transparent 45%)', border: '1px solid rgba(255, 255, 255, 0.08)', borderTop: 'none', borderBottom: 'none' }} />
            <div style={{ width: 7, background: 'linear-gradient(90deg, #0d1826 0%, #1e293b 50%, #0d1826 100%)' }} />
            <div style={{ flex: 1, background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.05) 0%, transparent 45%)', border: '1px solid rgba(255, 255, 255, 0.08)', borderTop: 'none', borderBottom: 'none' }} />
            <div style={{ width: '2%', background: 'linear-gradient(90deg, #111f30 0%, #0d1826 40%, #060c16 100%)', borderLeft: '1px solid rgba(255,255,255,0.06)' }} />
          </div>

          {/* LOWER CONSOLE LEDGE WITH ALL 3 FUNCTIONAL INSTRUMENT CLUSTERS */}
          <div style={{ width: '100%', height: '29%', background: 'linear-gradient(180deg, #1a2538 0%, #111827 100%)', borderTop: '3px solid #2a3d55', display: 'flex', justifyContent: 'space-between', alignItems: 'stretch', position: 'relative' }}>

            {/* ── LEFT WING (27%): RADAR SCOPE + BOW THRUSTER JOYSTICK & HORN ── */}
            <div style={{ width: '27%', height: '100%', background: 'linear-gradient(180deg, #0a1420 0%, #0d1826 100%)', borderRight: '2px solid #2a3d55', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', boxSizing: 'border-box', pointerEvents: 'auto' }}>
              {/* Radar Scope */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', height: '100%', flex: 1 }}>
                <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 8.5, color: '#38bdf8', fontWeight: 700 }}>RADAR / ARPA</span>
                  <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 8, color: '#64748b' }}>1.5 NM</span>
                </div>
                <div style={{ position: 'relative', height: '74%', aspectRatio: '1 / 1', background: 'radial-gradient(circle, rgba(14, 34, 56, 0.78) 0%, rgba(4, 10, 20, 0.96) 100%)', borderRadius: '50%', border: '1px solid rgba(56, 189, 248, 0.28)', overflow: 'hidden' }}>
                  <div style={{ position: 'absolute', inset: '18%', borderRadius: '50%', border: '1px dashed rgba(56, 189, 248, 0.2)' }} />
                  <div style={{ position: 'absolute', inset: '40%', borderRadius: '50%', border: '1px dashed rgba(56, 189, 248, 0.15)' }} />
                  <svg viewBox="0 0 150 150" preserveAspectRatio="xMidYMid meet" style={{ position: 'absolute', width: '100%', height: '100%', inset: 0 }}>
                    {hud.radarWaypoints.length > 1 && (
                      <polyline fill="none" stroke="rgba(56, 189, 248, 0.6)" strokeWidth="2" strokeDasharray="3 3" points={hud.radarWaypoints.map((p) => `${p.x},${p.y}`).join(' ')} />
                    )}
                  </svg>
                  <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'conic-gradient(from 0deg, rgba(56, 189, 248, 0.32) 0deg, transparent 55deg, transparent 360deg)', animation: 'radarSweepSpin 3.2s linear infinite' }} />
                  {hud.radarBlips.map((b, idx) => (
                    <div key={idx} style={{ position: 'absolute', left: `${(b.x / 150) * 100}%`, top: `${(b.y / 150) * 100}%`, width: b.size, height: b.size, borderRadius: '50%', background: b.color, transform: 'translate(-50%, -50%)' }} />
                  ))}
                  <div style={{ position: 'absolute', left: '50%', top: '50%', width: 6, height: 6, borderRadius: '50%', background: '#ffffff', transform: 'translate(-50%, -50%)' }} />
                </div>
                <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', fontFamily: "'Space Mono', monospace", fontSize: 8 }}>
                  <span style={{ color: '#64748b' }}>HDG <strong style={{ color: '#38bdf8' }}>{hud.headingDeg.toString().padStart(3, '0')}°</strong></span>
                  <span style={{ color: '#64748b' }}>DIST <strong style={{ color: '#2ecc71' }}>{hud.progress}%</strong></span>
                </div>
              </div>

              {/* CIRCLED CONTROL #1: BOW THRUSTER JOYSTICK & COLREGs HORN */}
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

                {/* Interactive Bow Thruster Pad & Stick */}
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
                  {/* Joystick Knob */}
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

                {/* Port/Stbd Quick Pulse + Horn [H] */}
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
                boxShadow: activeTourId === 'helm' ? '0 0 26px rgba(56, 189, 248, 0.75)' : 'none',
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

            {/* CENTER HELM WHEEL */}
            <div style={{ position: 'absolute', left: '47%', bottom: -56, transform: 'translateX(-50%)', width: 245, height: 245, zIndex: 10 }}>
              <svg viewBox="0 0 200 200" style={{ width: '100%', height: '100%', transform: `rotate(${-hud.rudder * 3.5}deg)`, transition: 'transform 0.1s linear' }}>
                <circle cx="100" cy="100" r="90" fill="none" stroke="#0d1420" strokeWidth="18" />
                <circle cx="100" cy="100" r="90" fill="none" stroke="#1e293b" strokeWidth="2" />
                <line x1="100" y1="14" x2="100" y2="186" stroke="#6b7280" strokeWidth="11" strokeLinecap="round" />
                <line x1="14" y1="100" x2="186" y2="100" stroke="#6b7280" strokeWidth="11" strokeLinecap="round" />
                <line x1="38" y1="38" x2="162" y2="162" stroke="#6b7280" strokeWidth="11" strokeLinecap="round" />
                <line x1="38" y1="162" x2="162" y2="38" stroke="#6b7280" strokeWidth="11" strokeLinecap="round" />
                <circle cx="100" cy="100" r="24" fill="#1e293b" />
                <circle cx="100" cy="100" r="17" fill="#111827" />
                <circle cx="100" cy="100" r="9" fill="none" stroke="#facc15" strokeWidth="2" />
              </svg>
            </div>

            {/* ── RIGHT WING (31%): CIRCLED CONTROL #2 (TWIN ENGINE TELEGRAPHS) + CIRCLED CONTROL #3 (RPM & RUDDER ANALOG DIALS) ── */}
            <div style={{ width: '31%', height: '100%', background: 'linear-gradient(180deg, #0a1420 0%, #0d1826 100%)', borderLeft: '2px solid #2a3d55', marginLeft: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 14px', boxSizing: 'border-box', pointerEvents: 'auto' }}>

              {/* CIRCLED CONTROL #2: INTERACTIVE TWIN ENGINE TELEGRAPHS */}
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
                  {/* Draggable Twin Telegraph Levers */}
                  <div
                    onMouseDown={(e) => {
                      telegraphDraggingRef.current = true;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = 1 - (e.clientY - rect.top) / rect.height; // 1 top (100%), 0 bottom (-25%)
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
                            {/* Zero Stop Line */}
                            <div style={{ position: 'absolute', bottom: '20%', left: 0, right: 0, height: 1.5, background: '#ef4444', opacity: 0.7 }} />
                            {/* Lever Handle */}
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

                  {/* Quick Telegraph Order Detents */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
                    {[
                      { label: 'FULL AHEAD', pct: 100, col: '#2ecc71' },
                      { label: 'SLOW (ENTRY)', pct: 25, col: '#38bdf8' },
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

              {/* CIRCLED CONTROL #3: STACKED ANALOG ENGINE RPM & RUDDER ANGLE DIALS */}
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
                {/* Top Dial: ENGINE RPM */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ position: 'relative', width: 58, height: 58, borderRadius: '50%', background: 'radial-gradient(circle, #111827 55%, #050811 100%)', border: '2px solid #334155', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ position: 'absolute', top: 4, fontSize: 6.5, fontFamily: "'Space Mono', monospace", color: '#94a3b8' }}>RPM</span>
                    <span style={{ position: 'absolute', bottom: 6, fontSize: 8.5, fontFamily: "'Space Mono', monospace", color: '#38bdf8', fontWeight: 700 }}>{hud.rpm}</span>
                    {/* Needle */}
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

                {/* Bottom Dial: RUDDER ANGLE INDICATOR */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ position: 'relative', width: 58, height: 58, borderRadius: '50%', background: 'radial-gradient(circle, #111827 55%, #050811 100%)', border: '2px solid #334155', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ position: 'absolute', top: 4, fontSize: 6.5, fontFamily: "'Space Mono', monospace", color: '#94a3b8' }}>RUD</span>
                    <span style={{ position: 'absolute', left: 5, fontSize: 7, fontFamily: "'Space Mono', monospace", color: '#2ecc71', fontWeight: 700 }}>P</span>
                    <span style={{ position: 'absolute', right: 5, fontSize: 7, fontFamily: "'Space Mono', monospace", color: '#facc15', fontWeight: 700 }}>S</span>
                    <span style={{ position: 'absolute', bottom: 5, fontSize: 8, fontFamily: "'Space Mono', monospace", color: '#f8fafc', fontWeight: 700 }}>{Math.abs(hud.rudder)}°</span>
                    {/* Needle */}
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

      {/* TOP LEFT ASSESSMENT BADGE */}
      <div style={{ position: 'absolute', top: 20, left: 20, background: 'rgba(10, 14, 23, 0.9)', backdropFilter: 'blur(12px)', border: '1px solid rgba(130, 160, 255, 0.35)', borderRadius: 12, padding: '10px 16px', zIndex: 10020 }}>
        <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 10, color: '#82a0ff', fontWeight: 700, letterSpacing: 0.6 }}>
          {hud.sectorBadge}
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc', marginTop: 2 }}>{scenarioName}</div>
        <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 10, color: '#94a3b8', marginTop: 4 }}>
          MIN HEALTH: <strong style={{ color: '#2ecc71' }}>{minHullHealth}%</strong> • MAX ENTRY:{' '}
          <strong style={{ color: '#facc15' }}>{maxEntrySpeedKts} KTS</strong>
        </div>
      </div>

      {/* TOP CENTER STATUS / PAUSED BANNER */}
      <div style={{ position: 'absolute', top: 20, left: '50%', transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, zIndex: 10020 }}>
        {activePrompt ? (
          <div style={{ background: 'rgba(15, 23, 42, 0.95)', border: '1px solid #facc15', borderRadius: 10, padding: '8px 24px', textAlign: 'center', boxShadow: '0 10px 30px rgba(0,0,0,0.65)' }}>
            <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 9.5, color: '#facc15', letterSpacing: 1 }}>ASSESSMENT</div>
            <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 17, fontWeight: 700, color: '#ffffff', letterSpacing: 1.5 }}>PAUSED</div>
          </div>
        ) : (
          <div style={{ background: 'rgba(10, 14, 23, 0.88)', backdropFilter: 'blur(12px)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: 999, padding: '6px 20px', color: '#38bdf8', fontFamily: "'Space Mono', monospace", fontSize: 11, fontWeight: 700 }}>
            {hud.channelNotice}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          <div style={{ background: 'rgba(10, 14, 23, 0.88)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 999, padding: '4px 16px', color: '#94a3b8', fontFamily: "'Space Mono', monospace", fontSize: 10, fontWeight: 'bold' }}>
            PROGRESS: <span style={{ color: '#38bdf8' }}>{hud.progress}%</span>
          </div>
          <div style={{ background: 'rgba(10, 14, 23, 0.88)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 999, padding: '4px 16px', color: '#94a3b8', fontFamily: "'Space Mono', monospace", fontSize: 10, fontWeight: 'bold' }}>
            HULL HEALTH:{' '}
            <span style={{ color: hud.health < minHullHealth ? '#ef4444' : '#2ecc71' }}>
              {hud.health}%
            </span>
          </div>
        </div>
      </div>

      {/* TOP RIGHT TIMER, EXIT & CAMERA MODES */}
      <div style={{ position: 'absolute', top: 20, right: 20, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10, zIndex: 10020 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ background: 'rgba(10, 14, 23, 0.9)', border: `1px solid ${hud.remainingSec <= 30 ? '#ef4444' : 'rgba(255,255,255,0.12)'}`, borderRadius: 10, padding: '6px 14px', textAlign: 'right' }}>
            <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 16, fontWeight: 700, color: hud.remainingSec <= 30 ? '#ef4444' : '#f8fafc', lineHeight: 1.1 }}>
              {remMins}:{remSecs}
            </div>
            <div style={{ fontSize: 9, color: '#94a3b8', fontFamily: "'Space Mono', monospace" }}>REMAINING</div>
          </div>

          <button
            type="button"
            onClick={() => (walkthroughStep !== null ? setWalkthroughStep(null) : startWalkthrough())}
            title="Bridge Controls Walkthrough"
            style={{
              height: 36,
              padding: '0 12px',
              borderRadius: 10,
              background: walkthroughStep !== null ? '#38bdf8' : 'rgba(10, 14, 23, 0.88)',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              color: walkthroughStep !== null ? '#060a13' : '#38bdf8',
              fontFamily: "'Space Mono', monospace",
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
          >
            [?] GUIDE
          </button>

          <button
            type="button"
            onClick={onExit}
            style={{ height: 36, padding: '0 14px', borderRadius: 10, background: 'rgba(10, 14, 23, 0.85)', border: '1px solid rgba(239, 68, 68, 0.45)', color: '#ef4444', fontFamily: "'Space Mono', monospace", fontSize: 11, fontWeight: 'bold', cursor: 'pointer' }}
          >
            [✕ EXIT]
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, width: 220, background: 'rgba(11, 17, 32, 0.9)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 12, padding: 6 }}>
          {CAMERA_MODES.map((cam) => {
            const active = cameraMode === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => switchCameraMode(cam.id)}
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
              {/* Progress Dots */}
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

      {/* FLOATING DASHBOARD FOR NON-BRIDGE MODES */}
      {cameraMode !== 2 && hud.status === 'ACTIVE' && (
        <div style={{ position: 'absolute', bottom: 20, left: '50%', transform: 'translateX(-50%)', background: 'rgba(10, 14, 23, 0.85)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 16, padding: '14px 26px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', alignItems: 'center', gap: 24, width: 660, zIndex: 10015 }}>
          {navMetricsContent}
        </div>
      )}

      {/* SECTOR 2 PAUSED SEQUENTIAL QUESTION MODAL */}
      {activePrompt && hud.status === 'ACTIVE' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(5, 8, 17, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10040,
            padding: '20px'
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '580px',
              background: 'rgba(13, 20, 34, 0.95)',
              backdropFilter: 'blur(16px)',
              border: '1px solid rgba(245, 158, 11, 0.55)',
              borderRadius: '14px',
              padding: '22px 26px',
              color: '#f8fafc',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.75)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontFamily: "'Space Mono', monospace", fontSize: '11px', fontWeight: 700, color: '#facc15' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
                SECTOR 2 CHECKPOINT — QUESTION {activePrompt.index + 1} OF {answersRecordRef.current.length}
              </span>
              <span style={{ fontFamily: "'Space Mono', monospace", fontSize: '10px', color: '#94a3b8' }}>
                3D HELM PAUSED
              </span>
            </div>

            <p style={{ fontSize: '14.5px', lineHeight: 1.55, color: '#ffffff', margin: '12px 0 18px', fontWeight: 500 }}>
              {activePrompt.question.prompt}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {['A', 'B', 'C', 'D'].map((opt) => {
                const choiceText = activePrompt.question.options?.[opt];
                if (!choiceText) return null;

                const isSelected = activePrompt.selectedOption === opt;
                const isCorrectChoice = opt === activePrompt.question.correctAnswer;

                let borderCol = 'rgba(255, 255, 255, 0.14)';
                let bgCol = 'rgba(255, 255, 255, 0.04)';
                if (activePrompt.isAnswered) {
                  if (isCorrectChoice) {
                    borderCol = '#10b981';
                    bgCol = 'rgba(16, 185, 129, 0.18)';
                  } else if (isSelected && !isCorrectChoice) {
                    borderCol = '#ef4444';
                    bgCol = 'rgba(239, 68, 68, 0.18)';
                  }
                }

                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={activePrompt.isAnswered}
                    onClick={() => handleSelectAnswer(opt)}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '8px',
                      border: `1px solid ${borderCol}`,
                      background: bgCol,
                      color: '#f8fafc',
                      fontSize: '13px',
                      lineHeight: 1.45,
                      cursor: activePrompt.isAnswered ? 'default' : 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "'Space Mono', monospace",
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: '4px',
                        border: '1px solid rgba(255,255,255,0.25)',
                        color: '#38bdf8',
                        flexShrink: 0
                      }}
                    >
                      {opt}
                    </span>
                    <span>{choiceText}</span>
                  </button>
                );
              })}
            </div>

            {activePrompt.isAnswered && (
              <div style={{ marginTop: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                <span style={{ fontFamily: "'Space Mono', monospace", fontSize: '12px', fontWeight: 700, color: activePrompt.isCorrect ? '#10b981' : '#fda4af' }}>
                  {activePrompt.isCorrect
                    ? '✓ CORRECT DECISION — NO HULL PENALTY'
                    : `✕ INCORRECT (CORRECT: ${activePrompt.question.correctAnswer}) — -10% INTEGRITY PENALTY`}
                </span>
                <button
                  type="button"
                  onClick={handleAdvanceOrResume}
                  style={{
                    padding: '10px 20px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#38bdf8',
                    color: '#060a13',
                    fontFamily: "'Space Mono', monospace",
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {activePrompt.index + 1 < answersRecordRef.current.length
                    ? 'NEXT QUESTION ➔'
                    : 'ENTER SECTOR 3 GAUNTLET ➔'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* FINAL ASSESSMENT DEBRIEF MODAL */}
      {hud.status !== 'ACTIVE' && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(5, 8, 17, 0.85)', backdropFilter: 'blur(14px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10050 }}>
          <div style={{ background: 'rgba(13, 20, 34, 0.95)', border: `1px solid ${hud.status === 'PASSED' ? '#10b981' : '#ef4444'}`, borderRadius: 16, padding: '32px 40px', textAlign: 'center', maxWidth: 460, color: '#fff', boxShadow: '0 24px 60px rgba(0, 0, 0, 0.75)' }}>
            <h2 style={{ margin: '0 0 10px 0', fontFamily: "'Space Mono', monospace", fontSize: 22, color: hud.status === 'PASSED' ? '#10b981' : '#ef4444' }}>
              {hud.status === 'PASSED' ? '✅ ASSESSMENT PASSED' : '❌ ASSESSMENT FAILED'}
            </h2>
            <p style={{ color: '#94a3b8', fontSize: 13, lineHeight: 1.6, marginBottom: 20 }}>
              {hud.status === 'PASSED'
                ? `Completed ${scenarioName} and cleared the Sector 3 U-turn obstacle gauntlet. Results recorded to Instructor Dashboard.`
                : hud.failReason}
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 24, textAlign: 'left', fontFamily: "'Space Mono', monospace", fontSize: 11 }}>
              <div style={{ background: 'rgba(255,255,255,0.04)', padding: '10px 12px', borderRadius: 8 }}>
                <div style={{ color: '#64748b', fontSize: 9 }}>FINAL SCORE</div>
                <div style={{ color: '#38bdf8', fontSize: 16, fontWeight: 700 }}>{hud.finalScore}%</div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.04)', padding: '10px 12px', borderRadius: 8 }}>
                <div style={{ color: '#64748b', fontSize: 9 }}>QUESTIONS</div>
                <div style={{ color: '#f8fafc', fontSize: 16, fontWeight: 700 }}>
                  {hud.correctAnswers} / {answersRecordRef.current.length}
                </div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.04)', padding: '10px 12px', borderRadius: 8 }}>
                <div style={{ color: '#64748b', fontSize: 9 }}>FINAL HEALTH</div>
                <div style={{ color: hud.health >= minHullHealth ? '#10b981' : '#ef4444', fontSize: 16, fontWeight: 700 }}>
                  {hud.health}%
                </div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.04)', padding: '10px 12px', borderRadius: 8 }}>
                <div style={{ color: '#64748b', fontSize: 9 }}>TIME ELAPSED</div>
                <div style={{ color: '#f8fafc', fontSize: 16, fontWeight: 700 }}>
                  {Math.floor(hud.elapsedSec / 60)}m {hud.elapsedSec % 60}s
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
              <button
                type="button"
                onClick={onRetry}
                style={{ background: 'rgba(255, 255, 255, 0.06)', color: '#fff', border: '1px solid #64748b', padding: '12px 16px', borderRadius: 8, cursor: 'pointer', fontFamily: "'Space Mono', monospace", fontSize: 11, fontWeight: 'bold', flex: 1 }}
              >
                🔄 RETRY RUN
              </button>
              <button
                type="button"
                onClick={onExit}
                style={{ background: hud.status === 'PASSED' ? '#10b981' : '#ef4444', color: '#060a13', fontWeight: 700, border: 'none', padding: '12px 16px', borderRadius: 8, cursor: 'pointer', fontFamily: "'Space Mono', monospace", fontSize: 11, flex: 1.4 }}
              >
                RETURN TO COMMAND MAP
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const VesselAssessmentSim = (props) => {
  const [simKey, setSimKey] = useState(0);
  return <VesselAssessmentSimContent key={simKey} onRetry={() => setSimKey((k) => k + 1)} {...props} />;
};

export default VesselAssessmentSim;