// VesselAssessmentSim.jsx
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import * as THREE from 'three';
import { RotateCcw, Ship } from 'lucide-react';
import './VesselAssessmentSim.css';

const MOCK_QUESTIONS = [
  {
    id: 1,
    title: 'COLREGs: Rule 15 Crossing Situation',
    description: 'A power-driven vessel is crossing your port bow at 2.4 NM, bearing steady. Radar indicates a CPA of 0.1 NM in 8 minutes. You are the stand-on vessel, but the give-way vessel has not altered course.',
    options: [
      { id: 'A', text: 'Maintain course and speed; wait 4 more minutes.' },
      { id: 'B', text: 'Sound 5 short blasts; prepare to alter course to starboard.' },
      { id: 'C', text: 'Alter course to port to increase CPA.' },
      { id: 'D', text: 'Reduce speed to 0 KTS immediately.' }
    ],
    correctIndex: 1,
    correctConsequence: 'CORRECT: Timely warning sound + 100 PTS',
    wrongConsequence: 'WRONG: Collision risk ignored - 25% Hull Integrity'
  },
  {
    id: 2,
    title: 'Shallow Reef Avoidance',
    description: 'Echo sounder indicates rapidly decreasing depth (UKC 2.1m). Chart shows an unmarked reef formation 0.5 NM directly ahead. Wind is NW 15 KTS.',
    options: [
      { id: 'A', text: 'Increase speed to clear the area quickly.' },
      { id: 'B', text: 'Execute emergency hard-to-starboard turn.' },
      { id: 'C', text: 'Order engines full astern immediately.' },
      { id: 'D', text: 'Switch off echo sounder to reset calibration.' }
    ],
    correctIndex: 2,
    correctConsequence: 'CORRECT: Emergency stop initiated + 100 PTS',
    wrongConsequence: 'WRONG / TIMEOUT: Hull impact - Grounding'
  },
  {
    id: 3,
    title: 'Harbor Entry: Fog Bank',
    description: 'Visibility drops to < 0.2 NM entering the fairway. Pilot boarding is scheduled in 15 minutes. VTS is attempting to contact you on VHF Ch 12.',
    options: [
      { id: 'A', text: 'Maintain speed to reach pilot on time.' },
      { id: 'B', text: 'Proceed visually from bridge wings.' },
      { id: 'C', text: 'Commence fog signals, reduce to safe speed, answer VTS.' },
      { id: 'D', text: 'Anchor immediately in the fairway.' }
    ],
    correctIndex: 2,
    correctConsequence: 'CORRECT: Safe fog procedures + 100 PTS',
    wrongConsequence: 'WRONG: Severe navigational hazard created'
  }
];

export default function VesselAssessmentSim() {
  const navigate = useNavigate();
  const location = useLocation();
  const mountRef = useRef(null);
  
  const [activeQuestions, setActiveQuestions] = useState(location.state?.scenario?.configuration?.questions || MOCK_QUESTIONS);
  const [scenarioConfig, setScenarioConfig] = useState({
    weather: location.state?.scenario?.configuration?.weather || 'Nominal',
    timeOfDay: location.state?.scenario?.configuration?.time_of_day || 'Night',
    name: location.state?.scenario?.name || 'Coastal Fairway Night Transit & Collision Avoidance'
  });

  useEffect(() => {
    if (!location.state?.scenario) {
      fetch('http://localhost:8000/api/instructor/scenarios')
        .then(res => res.json())
        .then(data => {
          if (data && data.configuration) {
            setActiveQuestions(data.configuration.questions || MOCK_QUESTIONS);
            setScenarioConfig({
              weather: data.configuration.weather || 'Nominal',
              timeOfDay: data.configuration.time_of_day || 'Night',
              name: data.name || 'Coastal Fairway Night Transit & Collision Avoidance'
            });
          }
        })
        .catch(err => console.error("Failed to fetch scenario", err));
    }
  }, [location.state]);

  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [score, setScore] = useState(850);
  const [timeLeft, setTimeLeft] = useState(15.0);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [consequence, setConsequence] = useState('');
  const [evaluationActive, setEvaluationActive] = useState(true);

  // Phase 4: Reactive Evasion & Collision State Machine
  const [maneuverState, setManeuverState] = useState('APPROACH'); // APPROACH, MANEUVER_SUCCESS, MANEUVER_FAILURE

  // Phase 5: Telemetry State Tracking
  const startTimeRef = useRef(Date.now());
  const maxHeelRecorded = useRef(0);
  const [hullHealth, setHullHealth] = useState(100);
  const [collisions, setCollisions] = useState(0);
  const [reactionTimes, setReactionTimes] = useState([]);
  const [legResults, setLegResults] = useState([]);
  const [showDebrief, setShowDebrief] = useState(false);

  // Throttled Telemetry State
  const [telemetry, setTelemetry] = useState({
    speed: 14.2,
    heading: 36.0,
    rudder: 0.0,
    heel: 1.2
  });

  const telemetryRef = useRef(telemetry);
  const maneuverStateRef = useRef(maneuverState);
  const lastUpdateRef = useRef(0);

  const currentQuestion = activeQuestions[currentQIndex] || activeQuestions[0];
  const formattedOptions = Array.isArray(currentQuestion.options) 
    ? currentQuestion.options 
    : Object.keys(currentQuestion.options).map(key => ({ id: key, text: currentQuestion.options[key] }));
  
  const correctIndex = Array.isArray(currentQuestion.options)
    ? currentQuestion.correctIndex
    : ['A', 'B', 'C', 'D'].indexOf(currentQuestion.correctAnswer);

  useEffect(() => {
    maneuverStateRef.current = maneuverState;
  }, [maneuverState]);

  // Phase 5: Telemetry Payload Dispatch on Completion
  useEffect(() => {
    if (showDebrief) {
      const sendPayload = async () => {
        const API_ENDPOINT = 'http://127.0.0.1:8000/api/instructor/dashboard/assessment';
        const isPassed = hullHealth >= 60 && score >= 700;
        const maxScore = 850 + (activeQuestions.length * 100);
        
        const payload = {
          student: localStorage.getItem('username') || 'Trainee Cadet',
          studentId: localStorage.getItem('student_id') || 'STU-CADET-01',
          scenario: scenarioConfig.name,
          score: Math.round((score / maxScore) * 100),
          result: isPassed ? 'Passed' : 'Failed',
          date: new Date().toISOString(),
          finalHealth: Math.max(0, Math.round(hullHealth)),
          timeSeconds: Math.round((Date.now() - startTimeRef.current) / 1000),
          maxHeel: Number(maxHeelRecorded.current.toFixed(1)),
          collisions: collisions,
          history: [
            {
              scenario: scenarioConfig.name,
              date: new Date().toLocaleDateString(),
              score: Math.round((score / maxScore) * 100),
              result: isPassed ? 'Passed' : 'Failed'
            }
          ]
        };

        try {
          await fetch(API_ENDPOINT, { 
            method: 'POST', 
            headers: { 
              'Content-Type': 'application/json', 
              Authorization: `Bearer ${localStorage.getItem('access_token') || ''}` 
            }, 
            body: JSON.stringify(payload) 
          });
        } catch (error) {
          console.error('Failed to dispatch telemetry payload to instructor dashboard:', error);
        }
      };

      sendPayload();
    }
  }, [showDebrief, hullHealth, score, collisions]);

  // Answer handler
  const handleAnswer = useCallback((index) => {
    if (selectedAnswer !== null || !evaluationActive) return;
    
    setSelectedAnswer(index);
    const latency = 15.0 - timeLeft;
    
    let legResult = '';
    let legPenalty = '';
    let isCorrect = (index === correctIndex);
    let selectedOption = index === -1 ? 'TIMEOUT' : formattedOptions[index].id;

    if (isCorrect) {
      setScore(prev => prev + 100);
      setConsequence(currentQuestion.correctConsequence || 'CORRECT: Tactical maneuver executed safely + 100 PTS');
      setManeuverState('MANEUVER_SUCCESS');
      legResult = 'PASSED';
      legPenalty = '-0%';
    } else {
      setScore(prev => Math.max(0, prev - 50));
      setConsequence(currentQuestion.wrongConsequence || 'WRONG: Collision risk ignored - 25% Hull Integrity');
      setManeuverState('MANEUVER_FAILURE');
      setHullHealth(prev => Math.max(0, prev - 25));
      setCollisions(prev => prev + 1);
      legResult = 'FAILED';
      legPenalty = '-25% Hull';
    }

    setReactionTimes(prev => [...prev, latency]);
    setLegResults(prev => [...prev, {
      leg: currentQIndex + 1,
      title: currentQuestion.title,
      choice: selectedOption,
      reaction: latency.toFixed(1) + 's',
      result: legResult,
      penalty: legPenalty
    }]);

    // Auto-advance after 5 seconds to allow animation to play out
    setTimeout(() => {
      if (currentQIndex < activeQuestions.length - 1) {
        setCurrentQIndex(prev => prev + 1);
        setSelectedAnswer(null);
        setConsequence('');
        setTimeLeft(15.0);
        setManeuverState('APPROACH');
      } else {
        setEvaluationActive(false);
        setConsequence('EVALUATION COMPLETE. AWAITING DEBRIEF.');
        setShowDebrief(true);
      }
    }, 5000);
  }, [currentQIndex, currentQuestion, correctIndex, formattedOptions, activeQuestions.length, selectedAnswer, evaluationActive, timeLeft]);

  // Timer logic
  useEffect(() => {
    if (selectedAnswer !== null || !evaluationActive) return;

    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 0.1) {
          clearInterval(timer);
          handleAnswer(-1); // Trigger timeout
          return 0;
        }
        return prev - 0.1;
      });
    }, 100);

    return () => clearInterval(timer);
  }, [selectedAnswer, evaluationActive, handleAnswer]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      const key = e.key.toLowerCase();
      const mapping = { 'a': 0, '1': 0, 'b': 1, '2': 1, 'c': 2, '3': 2, 'd': 3, '4': 3 };
      if (mapping[key] !== undefined) {
        handleAnswer(mapping[key]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleAnswer]);

  // Three.js High-Fidelity Scene Setup & Hydrodynamics Engine
  useEffect(() => {
    if (!mountRef.current) return;
    
    const container = mountRef.current;
    
    // Scene & Camera
    const isDay = scenarioConfig.timeOfDay === 'Day';
    let baseSky = 0x5da9e9, fogDen = 0.00065, waterColor = 0x1570bf;
    if (scenarioConfig.weather === 'Deteriorating') {
      baseSky = 0x3b4d5e; fogDen = 0.0011; waterColor = 0x244c66;
    } else if (scenarioConfig.weather === 'Cyclone Imminent') {
      baseSky = 0x0f1a26; fogDen = 0.0016; waterColor = 0x0f293d;
    }
    const currentSky = isDay ? baseSky : 0x0a101d;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(currentSky);
    scene.fog = new THREE.FogExp2(currentSky, fogDen);
    
    const camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 1000);
    // Updated to port-quarter (-X) so own-ship angles cleanly towards the upper-right decision console
    const cameraBasePos = new THREE.Vector3(-24, 18, -46);
    const cameraLookTarget = new THREE.Vector3(0, 5, 20);
    camera.position.copy(cameraBasePos);
    camera.lookAt(cameraLookTarget);

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // High-Fidelity Tactical Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, isDay ? 1.05 : 0.2);
    if (scenarioConfig.weather === 'Cyclone Imminent' && isDay) hemiLight.intensity = 0.65;
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfffdf5, isDay ? 1.35 : 0.05);
    if (scenarioConfig.weather === 'Cyclone Imminent' && isDay) dirLight.intensity = 0.75;
    dirLight.position.set(90, 180, 75);
    dirLight.castShadow = true;
    scene.add(dirLight);

    // Infinite Multi-Octave Ocean Plane
    const waterGeo = new THREE.PlaneGeometry(2400, 2400, 128, 128);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhongMaterial({
      color: isDay ? waterColor : 0x06111f,
      emissive: 0x040d17,
      specular: 0x99d6ff,
      shininess: 85,
      flatShading: true
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    scene.add(water);

    // MV Wharf-Alpha Group Assemblies
    const playerGroup = new THREE.Group();
    const hullTiltGroup = new THREE.Group();
    playerGroup.add(hullTiltGroup);
    scene.add(playerGroup);

    // Master container for the detailed ship geometry (matching VesselHelm3D)
    const shipModelGroup = new THREE.Group();
    shipModelGroup.rotation.y = Math.PI / 2; // Bow faces +Z for this chase-cam coordinate system
    shipModelGroup.scale.setScalar(0.34);
    shipModelGroup.position.y = -0.55;
    hullTiltGroup.add(shipModelGroup);

    // Ship Materials
    const navyHullMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const redBootMat = new THREE.MeshLambertMaterial({ color: 0x991b1b });
    const deckGreyMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const whiteSuperMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const bridgeGlassMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const funnelAmberMat = new THREE.MeshLambertMaterial({ color: 0xeab308 });

    // Lower Antifouling Hull
    const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(118, 3.2, 22), redBootMat);
    lowerHull.position.set(0, 1.4, 0);
    shipModelGroup.add(lowerHull);

    // Upper Hull
    const upperHull = new THREE.Mesh(new THREE.BoxGeometry(122, 5.2, 24), navyHullMat);
    upperHull.position.set(0, 5.4, 0);
    shipModelGroup.add(upperHull);

    // Forecastle Bow
    const bowBlock = new THREE.Mesh(new THREE.BoxGeometry(18, 3.2, 23.5), navyHullMat);
    bowBlock.position.set(-55, 9.2, 0);
    shipModelGroup.add(bowBlock);

    // Cargo Deck
    const cargoDeck = new THREE.Mesh(new THREE.BoxGeometry(92, 0.6, 21.5), deckGreyMat);
    cargoDeck.position.set(-2, 8.2, 0);
    shipModelGroup.add(cargoDeck);

    // Bridge Superstructure
    const bridgeTower = new THREE.Mesh(new THREE.BoxGeometry(16, 15, 20), whiteSuperMat);
    bridgeTower.position.set(46, 15.5, 0);
    shipModelGroup.add(bridgeTower);

    const bridgeHelm = new THREE.Mesh(new THREE.BoxGeometry(17.5, 3.2, 22), whiteSuperMat);
    bridgeHelm.position.set(45.5, 23.5, 0);
    shipModelGroup.add(bridgeHelm);

    const bridgeWindows = new THREE.Mesh(new THREE.BoxGeometry(17.7, 1.3, 21.2), bridgeGlassMat);
    bridgeWindows.position.set(45.3, 23.6, 0);
    shipModelGroup.add(bridgeWindows);

    // Radar Scanner Bar
    const radarScannerBar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 6.5), funnelAmberMat);
    radarScannerBar.position.set(45.5, 25.8, 0);
    shipModelGroup.add(radarScannerBar);

    // Funnels & Exhaust Particles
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

    // ISO Containers Array
    const isoColors = [0x0284c7, 0xd97706, 0x059669, 0x991b1b, 0x7c3aed];
    const bayPositions = [-36, -24, -12, 0, 12, 24]; // All active bays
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

    // Environmental Effects: Wake, Foam Streaks, Clouds
    const wakeTrailCount = 48;
    const wakeTrailParticles = [];
    const wakeRingGeo = new THREE.PlaneGeometry(4.8, 3.6);
    wakeRingGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < wakeTrailCount; i++) {
      const wMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.0, depthWrite: false });
      const wMesh = new THREE.Mesh(wakeRingGeo, wMat);
      const initialAge = i / wakeTrailCount;
      wMesh.position.set(0, 0.18, -16.0 - initialAge * 135);
      scene.add(wMesh);
      wakeTrailParticles.push({ mesh: wMesh, mat: wMat, age: initialAge, driftX: (i % 2 === 0 ? 1 : -1) * (0.4 + (i % 5) * 0.18) });
    }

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

    const clouds = [];
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.86, flatShading: true });
    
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

    // Procedural 3D Encounter Spawner
    const encounterGroup = new THREE.Group();
    scene.add(encounterGroup);

    let aiSteamer = null;
    let beaconSpheres = [];
    let harborLights = [];

    const spawnEncounter = (index) => {
      while(encounterGroup.children.length > 0){ 
          encounterGroup.remove(encounterGroup.children[0]); 
      }
      aiSteamer = null;
      beaconSpheres = [];
      harborLights = [];
      scene.fog.density = fogDen; 

      const activeHazard = activeQuestions[index]?.hazardType || 'Crossing Vessel';
      const flashOn = true; 

      if (['Crossing Vessel', 'Head-On Situation', 'Overtaking Situation', 'Restricted Maneuverability'].includes(activeHazard)) {
        aiSteamer = new THREE.Group();
        
        const aiHull = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 20), new THREE.MeshPhongMaterial({ color: 0x880000 }));
        aiHull.position.y = 1.5;
        const aiHullTop = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3, 20), new THREE.MeshPhongMaterial({ color: 0x0f172a }));
        aiHullTop.position.y = 4.5;
        const aiSuper = new THREE.Mesh(new THREE.BoxGeometry(4.8, 6, 4), new THREE.MeshPhongMaterial({ color: 0xffffff }));
        aiSuper.position.set(0, 9, -5);
        const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1, 4, 16), new THREE.MeshPhongMaterial({ color: 0xf59e0b }));
        funnel.position.set(0, 12, -7);

        aiSteamer.add(aiHull, aiHullTop, aiSuper, funnel);

        // Rule 23 Nav Lights
        const portLight = new THREE.PointLight(0xff0000, 2, 80);
        portLight.position.set(-2.8, 11, -5);
        const portBulb = new THREE.Mesh(new THREE.SphereGeometry(0.4), new THREE.MeshBasicMaterial({color: 0xff0000}));
        portBulb.position.copy(portLight.position);
        
        const stbdLight = new THREE.PointLight(0x00ff00, 2, 80);
        stbdLight.position.set(2.8, 11, -5);
        const stbdBulb = new THREE.Mesh(new THREE.SphereGeometry(0.4), new THREE.MeshBasicMaterial({color: 0x00ff00}));
        stbdBulb.position.copy(stbdLight.position);

        const mastLight = new THREE.PointLight(0xffffff, 2, 120);
        mastLight.position.set(0, 16, 2);
        const mastBulb = new THREE.Mesh(new THREE.SphereGeometry(0.5), new THREE.MeshBasicMaterial({color: 0xffffff}));
        mastBulb.position.copy(mastLight.position);

        aiSteamer.add(portLight, portBulb, stbdLight, stbdBulb, mastLight, mastBulb);
        
        if (activeHazard === 'Crossing Vessel') {
            aiSteamer.position.set(-55, 0, 135);
            aiSteamer.rotation.y = Math.PI / 4; 
        } else if (activeHazard === 'Head-On Situation') {
            aiSteamer.position.set(0, 0, 135);
            aiSteamer.rotation.y = Math.PI;
        } else if (activeHazard === 'Overtaking Situation') {
            aiSteamer.position.set(0, 0, 110); // Closer so we catch up
            aiSteamer.rotation.y = 0;
        } else if (activeHazard === 'Restricted Maneuverability') {
            aiSteamer.position.set(25, 0, 125);
            aiSteamer.rotation.y = Math.PI / 8;
            const r1 = new THREE.PointLight(0xff0000, 2, 60); r1.position.set(0, 19, 0);
            const w1 = new THREE.PointLight(0xffffff, 2, 60); w1.position.set(0, 21, 0);
            const r2 = new THREE.PointLight(0xff0000, 2, 60); r2.position.set(0, 23, 0);
            aiSteamer.add(r1, w1, r2);
        }
        
        encounterGroup.add(aiSteamer);

      } else if (activeHazard === 'Shallow Reef') {
        // Encounter 1: Shallow Reef Shoal (Spawns directly ahead to match 15s timing)
        const reefGroup = new THREE.Group();
        const rockGeo = new THREE.DodecahedronGeometry(8, 0);
        const rockMat = new THREE.MeshPhongMaterial({ color: 0x1e293b, flatShading: true });
        
        for(let i=0; i<5; i++) {
           const rock = new THREE.Mesh(rockGeo, rockMat);
           rock.position.set((Math.random() - 0.5) * 30, -2, (Math.random() - 0.5) * 10);
           rock.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
           reefGroup.add(rock);
        }

        const poleGeo = new THREE.CylinderGeometry(0.2, 0.2, 8);
        const poleMat = new THREE.MeshPhongMaterial({ color: 0x94a3b8 });
        const lampGeo = new THREE.SphereGeometry(0.8);
        const lampMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

        for(let i of [-1, 1]) {
            const beacon = new THREE.Group();
            const pole = new THREE.Mesh(poleGeo, poleMat);
            pole.position.y = 4;
            const lamp = new THREE.Mesh(lampGeo, lampMat.clone());
            lamp.position.y = 8;
            
            const light = new THREE.PointLight(0xf59e0b, 2, 60);
            lamp.add(light);
            lamp.userData.light = light;

            beacon.add(pole, lamp);
            beacon.position.set(i * 12, 0, 0);
            reefGroup.add(beacon);
            beaconSpheres.push(lamp);
        }

        reefGroup.position.set(0, 0, 130);
        encounterGroup.add(reefGroup);

      } else if (activeHazard === 'Harbor Breakwaters') {
        // Encounter 2: Harbor Entry Fog & Breakwater (15s closing distance)
        if (scenarioConfig.weather === 'Deteriorating' || scenarioConfig.weather === 'Cyclone Imminent') {
            scene.fog.density = 0.006; 
        }
        const breakwaterGroup = new THREE.Group();
        const moleGeo = new THREE.BoxGeometry(40, 6, 10);
        const moleMat = new THREE.MeshPhongMaterial({ color: 0x334155 });
        
        const portMole = new THREE.Mesh(moleGeo, moleMat);
        portMole.position.set(-35, 2, 0);
        const stbdMole = new THREE.Mesh(moleGeo, moleMat);
        stbdMole.position.set(35, 2, 0);

        const towerGeo = new THREE.CylinderGeometry(2, 3, 15);
        const towerMat = new THREE.MeshPhongMaterial({ color: 0xf8fafc });
        
        const portTower = new THREE.Mesh(towerGeo, towerMat);
        portTower.position.set(-15, 9, 0);
        const stbdTower = new THREE.Mesh(towerGeo, towerMat);
        stbdTower.position.set(15, 9, 0);

        breakwaterGroup.add(portMole, stbdMole, portTower, stbdTower);
        
        // Navigation Lanterns
        const pLantern = new THREE.PointLight(0xff0000, 2, 80);
        pLantern.position.set(-15, 17.5, 0);
        const pMesh = new THREE.Mesh(new THREE.SphereGeometry(0.8), new THREE.MeshBasicMaterial({color: 0xff0000}));
        pMesh.position.copy(pLantern.position);
        breakwaterGroup.add(pLantern, pMesh);
        harborLights.push({ light: pLantern, mesh: pMesh, colorHex: 0xff0000 });

        const sLantern = new THREE.PointLight(0x00ff00, 2, 80);
        sLantern.position.set(15, 17.5, 0);
        const sMesh = new THREE.Mesh(new THREE.SphereGeometry(0.8), new THREE.MeshBasicMaterial({color: 0x00ff00}));
        sMesh.position.copy(sLantern.position);
        breakwaterGroup.add(sLantern, sMesh);
        harborLights.push({ light: sLantern, mesh: sMesh, colorHex: 0x00ff00 });

        breakwaterGroup.position.set(0, 0, 145);
        encounterGroup.add(breakwaterGroup);
      }
    };

    spawnEncounter(currentQIndex);

    // Animation Loop Variables
    let clock = new THREE.Clock();
    let frameId;
    let baseSpeed = 14.2;
    let baseHeading = 36.0;
    
    // Kinematics State
    let currentSpeed = baseSpeed;
    let targetSpeed = baseSpeed;
    let currentRudder = 0;
    let targetRudder = 0;
    let currentHeadingDelta = 0;
    let currentHeel = 0;
    let waveOffsetZ = 0; // Treadmill displacement for waves
    
    let cameraShake = 0;

    // Ocean Equations Frequencies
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
      const rawDt = Math.min(clock.getDelta(), 0.05);
      const time = clock.getElapsedTime();
      const currentMs = performance.now();

      if (mountRef.current && mountRef.current.dataset.qindex != currentQIndex) {
          spawnEncounter(currentQIndex);
          mountRef.current.dataset.qindex = currentQIndex;
      }

      const state = maneuverStateRef.current;

      // State Machine Logic
      if (state === 'APPROACH') {
          targetSpeed = baseSpeed;
          targetRudder = 0;
      } else if (state === 'MANEUVER_SUCCESS') {
          if (currentQIndex === 0 || currentQIndex === 1) {
              targetRudder = 25; 
              targetSpeed = baseSpeed;
          } else if (currentQIndex === 2) {
              targetSpeed = 4.0; 
              targetRudder = 0;
          }
      } else if (state === 'MANEUVER_FAILURE') {
           targetSpeed = -3.0; 
           if (currentSpeed > 0 && currentSpeed < 2) targetSpeed = 0; 
           targetRudder = 0;
           
           if (cameraShake === 0 && currentSpeed > 5) {
               cameraShake = 2.4;
           }
      }

      // Smooth Kinematics Transitions
      currentSpeed += (targetSpeed - currentSpeed) * 0.05;
      currentRudder += (targetRudder - currentRudder) * 0.05;
      currentHeadingDelta -= currentRudder * 0.002; 
      const heading = baseHeading + currentHeadingDelta;

      // Delta-Time Normalized Virtual Treadmill Logic
      const movementZ = currentSpeed * rawDt; 
      waveOffsetZ += movementZ;
      
      let waveAmp = 0.4;
      if (scenarioConfig.weather === 'Deteriorating') waveAmp = 0.8;
      else if (scenarioConfig.weather === 'Cyclone Imminent') waveAmp = 1.4;

      // Multi-Octave Water Surface Update
      const positions = waterGeo.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        const wx = positions.getX(i);
        const wz = positions.getZ(i);
        positions.setY(i, evaluateOceanSurfaceY(wx, wz + waveOffsetZ, time, waveAmp));
      }
      positions.needsUpdate = true;

      // Ship Analytics & Rotations
      radarScannerBar.rotation.y = time * 4.2;
      exhaustPlumes.forEach((ep) => {
        const cycle = ((time * 2.0 + ep.phase) % 3.0) / 3.0;
        ep.mesh.position.y = ep.baseY + cycle * 6.0;
        ep.mesh.position.x = ep.baseX + cycle * 4.5;
        const sScale = 1.0 + cycle * 0.85;
        ep.mesh.scale.set(sScale, 1.0 + cycle * 0.45, sScale);
      });

      const swellRoll = Math.sin(time * OMEGA_LONG) * 1.2;
      const turnRoll = currentRudder * 0.25; 
      currentHeel = swellRoll + turnRoll;
      maxHeelRecorded.current = Math.max(maxHeelRecorded.current, Math.abs(currentHeel));

      const pitchDeg = Math.cos(time * OMEGA_MID) * 1.0 + Math.sin(time * OMEGA_LONG) * 0.4;
      const heaveY = Math.sin(time * OMEGA_LONG + 0.4) * (waveAmp * 0.4) + Math.cos(time * OMEGA_MID) * (waveAmp * 0.2);

      hullTiltGroup.rotation.z = currentHeel * (Math.PI / 180); 
      hullTiltGroup.rotation.x = pitchDeg * (Math.PI / 180);
      hullTiltGroup.position.y = heaveY;
      playerGroup.rotation.y = currentHeadingDelta * (Math.PI / 180) * 0.5;

      // Update Environmental Elements (Treadmill effect)
      wakeTrailParticles.forEach((wp) => {
        wp.age += rawDt * 0.26;
        if (wp.age >= 1.0) {
          wp.age %= 1.0;
          wp.mesh.position.x = (Math.random() - 0.5) * 1.4;
          wp.mesh.position.z = -16.0; 
        }
        wp.mesh.position.z -= movementZ;
        wp.mesh.position.x += wp.driftX * rawDt * 2.2;
        wp.mesh.position.y = evaluateOceanSurfaceY(wp.mesh.position.x, wp.mesh.position.z + waveOffsetZ, time, waveAmp) + 0.14;
        wp.mesh.scale.set(1 + wp.age * 3.6, 1, 1 + wp.age * 2.1);
        wp.mat.opacity = Math.sin(wp.age * Math.PI) * (1 - wp.age * 0.68) * 0.52;
      });

      foamStreaks.forEach((fs) => {
        fs.mesh.position.z -= movementZ;
        if (fs.mesh.position.z < -160) {
          fs.mesh.position.z = 160 + Math.random() * 40;
          const side = fs.baseX < 0 ? -1 : 1;
          fs.mesh.position.x = side * (6.2 + Math.random() * 95);
        }
        fs.mesh.position.y = evaluateOceanSurfaceY(fs.mesh.position.x, fs.mesh.position.z + waveOffsetZ, time, waveAmp) + 0.12;
      });

      clouds.forEach((cl) => {
        cl.relZ -= movementZ * 0.15; 
        cl.relX += cl.speedX * rawDt;
        if (cl.relZ < -200) cl.relZ = 200 + Math.random() * 100;
        if (cl.relX > 260) cl.relX = -260;
        cl.group.position.set(cl.relX, cl.relY, cl.relZ);
      });

      // Tactical Time Dilation (Asymptotic Standoff Deceleration)
      let activeEncounterZ = aiSteamer ? aiSteamer.position.z : encounterGroup.position.z;
      let encounterMovementZ = movementZ;
      
      const currentHazardType = activeQuestions[currentQIndex]?.hazardType || 'Crossing Vessel';
      let encounterMovementX = 0;
      if (currentHazardType === 'Crossing Vessel') encounterMovementX = 4.5 * rawDt; // Lateral speed
      else if (currentHazardType === 'Restricted Maneuverability') encounterMovementX = 1.5 * rawDt;

      const collisionZ = 28; // Bow critical zone
      const distanceToBow = activeEncounterZ - collisionZ;

      if (state === 'APPROACH') {
          if (distanceToBow > 0) {
              // Asymptotic damping curve (creeps to a halt right at the bow)
              const damping = Math.min(1.0, Math.max(0.01, Math.pow(distanceToBow / 80, 1.5)));
              encounterMovementZ *= damping;
              encounterMovementX *= damping;
          } else {
              // Standoff floor: prevent passing through while waiting for decision
              encounterMovementZ = 0;
              encounterMovementX = 0;
          }
      } else if (state === 'MANEUVER_FAILURE') {
          // Hard clamp at impact point so it doesn't clip through the hull
          if (distanceToBow <= 0) {
              encounterMovementZ = 0;
              encounterMovementX = 0;
          }
      }

      // Update Encounter Entities
      if (aiSteamer) {
          aiSteamer.position.x += encounterMovementX;
          // Adjust relative closing speed based on hazard type
          if (currentHazardType === 'Overtaking Situation') {
              aiSteamer.position.z -= (encounterMovementZ * 0.3);
          } else if (currentHazardType === 'Head-On Situation') {
              aiSteamer.position.z -= (encounterMovementZ * 1.5);
          } else {
              aiSteamer.position.z -= encounterMovementZ; 
          }
          aiSteamer.position.y = Math.sin(time * 2) * 0.3; 
      }

      if (currentHazardType === 'Shallow Reef') {
          encounterGroup.position.z -= encounterMovementZ;
          const isOn = Math.sin(time * 6) > 0;
          beaconSpheres.forEach(sphere => {
              sphere.material.color.setHex(isOn ? 0xf59e0b : 0x451a03);
              if (sphere.userData.light) sphere.userData.light.intensity = isOn ? 2 : 0;
          });
      }

      if (currentHazardType === 'Harbor Breakwaters') {
          encounterGroup.position.z -= encounterMovementZ;
          const flashOn = (time % 2.0) < 1.0;
          harborLights.forEach(hl => {
              hl.light.intensity = flashOn ? 2 : 0;
              hl.mesh.material.color.setHex(flashOn ? hl.colorHex : 0x222222);
          });
      }

      // Camera Trauma Shake & Reset
      if (cameraShake > 0) {
          camera.position.x = cameraBasePos.x + (Math.random() - 0.5) * cameraShake;
          camera.position.y = cameraBasePos.y + (Math.random() - 0.5) * cameraShake;
          camera.position.z = cameraBasePos.z + (Math.random() - 0.5) * cameraShake;
          cameraShake *= 0.9;
          if (cameraShake < 0.05) {
              cameraShake = 0;
              camera.position.copy(cameraBasePos);
          }
      } else {
          camera.position.copy(cameraBasePos);
      }
      camera.lookAt(cameraLookTarget);

      // Throttled Telemetry Sync (10Hz / 100ms)
      if (currentMs - lastUpdateRef.current > 100) {
        telemetryRef.current = {
          speed: currentSpeed,
          heading: heading,
          rudder: currentRudder,
          heel: currentHeel
        };
        setTelemetry(telemetryRef.current);
        lastUpdateRef.current = currentMs;
      }

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(animate);
    };
    animate();

    // Resize Observer
    const resizeObserver = new ResizeObserver(entries => {
      for (let entry of entries) {
        const { width, height } = entry.contentRect;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
      }
    });
    resizeObserver.observe(container);

    // Cleanup
    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      if (container && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      waterGeo.dispose();
      waterMat.dispose();
      renderer.dispose();
    };
  }, [currentQIndex, activeQuestions, scenarioConfig]);

  // Compute timer rail color
  const getTimerColor = () => {
    if (timeLeft > 7) return '#38bdf8'; // Cyan
    if (timeLeft > 4) return '#f59e0b'; // Amber
    return '#ef4444'; // Crimson
  };
  const timerPercentage = (timeLeft / 15) * 100;
  const isFlashing = timeLeft <= 4 && timeLeft > 0;

  // Format rudder display
  const formatRudder = (val) => {
    if (Math.abs(val) < 0.5) return 'MID 0°';
    const dir = val > 0 ? 'STBD' : 'PORT';
    return `${dir} ${Math.abs(val).toFixed(1)}°`;
  };

  // Determine heel status
  const getHeelStatus = (val) => {
      const absVal = Math.abs(val);
      if (absVal < 3) return 'STABLE';
      if (absVal < 6) return 'ELEVATED';
      return 'CRITICAL';
  };

  const isCollision = maneuverState === 'MANEUVER_FAILURE';
  const isPassed = hullHealth >= 60 && score >= 700;
  const avgReactionTime = reactionTimes.length > 0 ? (reactionTimes.reduce((a, b) => a + b, 0) / reactionTimes.length).toFixed(1) : 'N/A';

  // Retry Handler
  const handleRetry = () => {
    setCurrentQIndex(0);
    setScore(850);
    setTimeLeft(15.0);
    setSelectedAnswer(null);
    setConsequence('');
    setEvaluationActive(true);
    setManeuverState('APPROACH');
    setHullHealth(100);
    setCollisions(0);
    setReactionTimes([]);
    setLegResults([]);
    setShowDebrief(false);
    startTimeRef.current = Date.now();
    maxHeelRecorded.current = 0;
  };

  return (
    <div className="vas-root">
      {/* LEFT VIEWPORT - THREE.JS SIMULATION */}
      <div className={`vas-left-stage ${isCollision ? 'vas-screen-shake' : ''}`}>
        <div className="vas-canvas-container" ref={mountRef} data-qindex={currentQIndex} />
        
        {/* Collision Vignette Flash */}
        {isCollision && <div className="vas-collision-vignette" />}

        {/* Diegetic Overlays */}
        <div className="vas-hud-top-left">
          <div className="vas-pill">PASSAGE LEG: {currentQuestion.title.toUpperCase()}</div>
        </div>
        
        <div className="vas-hud-bottom-ribbon">
          <div className="vas-telemetry-item">
            <span>SPD</span>
            <strong>{telemetry.speed.toFixed(1)} KTS</strong>
          </div>
          <div className="vas-telemetry-item">
            <span>HDG</span>
            <strong>{telemetry.heading.toFixed(1)}°</strong>
          </div>
          <div className="vas-telemetry-item">
            <span>RDR</span>
            <strong>{formatRudder(telemetry.rudder)}</strong>
          </div>
          <div className="vas-telemetry-item">
            <span>HEEL</span>
            <strong>{Math.abs(telemetry.heel).toFixed(1)}° [{getHeelStatus(telemetry.heel)}]</strong>
          </div>
        </div>
      </div>

      {/* RIGHT VIEWPORT - TACTICAL CONSOLE */}
      <div className="vas-right-stage">
        
        {/* Header */}
        <header className="vas-header">
          <div className="vas-header-left">
            <h1 className="vas-scenario-title">TACTICAL EVALUATION</h1>
            <span className="vas-badge">QUESTION {currentQIndex + 1 < 10 ? `0${currentQIndex + 1}` : currentQIndex + 1} / {activeQuestions.length < 10 ? `0${activeQuestions.length}` : activeQuestions.length}</span>
          </div>
          <div className="vas-header-right">
            <span className="vas-score">SCORE: {score} PTS</span>
            <button className="vas-abort-btn" onClick={() => navigate('/dashboard')}>✕ ABORT</button>
          </div>
        </header>

        {/* Countdown Pressure Rail */}
        <div className="vas-timer-section">
          <div className="vas-timer-readout">
            <span style={{ color: getTimerColor() }}>
              {timeLeft.toFixed(1)}s REMAINING
            </span>
          </div>
          <div className={`vas-timer-rail ${isFlashing ? 'vas-flashing' : ''}`}>
            <div 
              className="vas-timer-fill" 
              style={{ 
                width: `${timerPercentage}%`, 
                backgroundColor: getTimerColor() 
              }} 
            />
          </div>
        </div>

        {/* Dilemma Card */}
        <main className="vas-dilemma-card">
          <h2>{currentQuestion.title}</h2>
          <p>{currentQuestion.description}</p>
        </main>

        {/* Options Grid */}
        <div className="vas-options-grid">
          {formattedOptions.map((opt, index) => {
            let btnClass = "vas-option-btn";
            if (selectedAnswer !== null) {
              if (index === correctIndex) btnClass += " vas-correct";
              else if (index === selectedAnswer) btnClass += " vas-wrong";
              else btnClass += " vas-disabled";
            }

            return (
              <button 
                key={opt.id}
                className={btnClass}
                onClick={() => handleAnswer(index)}
                disabled={selectedAnswer !== null || !evaluationActive}
              >
                <div className="vas-opt-key">[{opt.id}]</div>
                <div className="vas-opt-text">{opt.text}</div>
              </button>
            );
          })}
        </div>

        {/* Consequence Footer */}
        <footer className="vas-consequence-footer">
          {consequence ? (
            <div className={`vas-consequence-msg ${selectedAnswer === currentQuestion.correctIndex ? 'vas-msg-success' : 'vas-msg-error'}`}>
              {consequence}
            </div>
          ) : (
            <div className="vas-consequence-msg vas-msg-waiting">
              AWAITING TACTICAL DECISION...
            </div>
          )}
        </footer>
        
      </div>

      {/* PHASE 5: TACTICAL DEBRIEF SUMMARY MODAL */}
      {showDebrief && (
        <div className="vas-debrief-overlay">
          <div className="vas-debrief-modal">
            
            <div className="vas-debrief-header">
              <span className="vas-debrief-eyebrow">SIMULATION PERFORMANCE REPORT</span>
              <h2 className="vas-debrief-title">VESSEL EVALUATION DEBRIEF</h2>
              <div className={`vas-debrief-badge ${isPassed ? 'vas-badge-passed' : 'vas-badge-failed'}`}>
                {isPassed ? 'PASSED • SEAWORTHY' : 'FAILED • CRITICAL BREACH'}
              </div>
            </div>

            <div className="vas-kpi-grid">
              <div className="vas-kpi-card">
                <span className="vas-kpi-label">FINAL SCORE</span>
                <span className="vas-kpi-value">{score} PTS <small>({Math.round((score/(850 + activeQuestions.length * 100))*100)}%)</small></span>
              </div>
              <div className="vas-kpi-card">
                <span className="vas-kpi-label">HULL INTEGRITY</span>
                <span className="vas-kpi-value">
                  {hullHealth}%
                  <div className="vas-hull-bar-track">
                    <div className="vas-hull-bar-fill" style={{ width: `${hullHealth}%`, backgroundColor: hullHealth > 50 ? '#10b981' : '#ef4444' }}></div>
                  </div>
                </span>
              </div>
              <div className="vas-kpi-card">
                <span className="vas-kpi-label">AVG RESPONSE TIME</span>
                <span className="vas-kpi-value">{avgReactionTime}s</span>
              </div>
              <div className="vas-kpi-card">
                <span className="vas-kpi-label">COLREGs COMPLIANCE</span>
                <span className={`vas-kpi-value ${collisions > 0 ? 'vas-text-error' : 'vas-text-success'}`}>
                  {collisions === 0 ? '100% COMPLIANT' : `INFRACTIONS RECORDED (${collisions} collisions)`}
                </span>
              </div>
            </div>

            <div className="vas-review-section">
              <table className="vas-review-table">
                <thead>
                  <tr>
                    <th>Leg</th>
                    <th>Encounter</th>
                    <th>Choice</th>
                    <th>Reaction</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {legResults.map((result, idx) => (
                    <tr key={idx}>
                      <td>{result.leg}</td>
                      <td>{result.title}</td>
                      <td>[{result.choice}]</td>
                      <td>{result.reaction}</td>
                      <td>
                        <span className={`vas-leg-result ${result.result === 'PASSED' ? 'vas-text-success' : 'vas-text-error'}`}>
                          {result.result} {result.penalty !== '-0%' && `(${result.penalty})`}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="vas-debrief-actions" style={{ display: 'flex', gap: '12px' }}>
              <button className="vas-btn-retry" onClick={handleRetry} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', border: '1px solid #475569', transition: 'all 0.2s' }}>
                <RotateCcw size={16} /> Retry Assessment
              </button>
              <button className="vas-btn-sim" onClick={() => navigate('/simulation')} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', background: '#0284c7', transition: 'all 0.2s' }}>
                <Ship size={16} /> Return to Simulation
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}