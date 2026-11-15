// src/components/ScenarioPreview3D.jsx
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function ScenarioPreview3D({ weather, timeOfDay, hazardType }) {
  const mountRef = useRef(null);
  const propsRef = useRef({ weather, timeOfDay, hazardType });

  // Keep refs synchronized without remounting the scene
  useEffect(() => {
    propsRef.current = { weather, timeOfDay, hazardType };
  }, [weather, timeOfDay, hazardType]);

  useEffect(() => {
    if (!mountRef.current) return;
    const container = mountRef.current;

    // --- 1. Scene & Core Setup ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x5da9e9);
    scene.fog = new THREE.FogExp2(0x5da9e9, 0.00065);

    const camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 1500);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // --- 2. Lighting ---
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.85);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfffdf5, 1.2);
    dirLight.position.set(90, 180, 75);
    dirLight.castShadow = true;
    scene.add(dirLight);

    // --- 3. Ocean ---
    const waterGeo = new THREE.PlaneGeometry(1200, 1200, 96, 96);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhongMaterial({
      color: 0x1570bf, emissive: 0x040d17, specular: 0x99d6ff, shininess: 85, flatShading: true
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    scene.add(water);

    // Rain Particle System
    const rainCount = 2000;
    const rainGeo = new THREE.BufferGeometry();
    const rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount * 3; i += 3) {
      rainPositions[i] = (Math.random() - 0.5) * 200;
      rainPositions[i + 1] = Math.random() * 65;
      rainPositions[i + 2] = (Math.random() - 0.5) * 200;
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.45, transparent: true, opacity: 0 });
    const rainSystem = new THREE.Points(rainGeo, rainMat);
    scene.add(rainSystem);

    // --- 4. Ship Model (MV Wharf-Alpha) ---
    const playerGroup = new THREE.Group();
    const hullTiltGroup = new THREE.Group();
    playerGroup.add(hullTiltGroup);
    scene.add(playerGroup);

    const shipModelGroup = new THREE.Group();
    shipModelGroup.rotation.y = Math.PI / 2;
    shipModelGroup.scale.setScalar(0.34);
    shipModelGroup.position.y = -0.55;
    hullTiltGroup.add(shipModelGroup);

    // Hull & Superstructure Materials
    const navyMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const redMat = new THREE.MeshLambertMaterial({ color: 0x991b1b });
    const deckMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const amberMat = new THREE.MeshLambertMaterial({ color: 0xeab308 });

    shipModelGroup.add(new THREE.Mesh(new THREE.BoxGeometry(118, 3.2, 22), redMat).translateY(1.4));
    shipModelGroup.add(new THREE.Mesh(new THREE.BoxGeometry(122, 5.2, 24), navyMat).translateY(5.4));
    shipModelGroup.add(new THREE.Mesh(new THREE.BoxGeometry(18, 3.2, 23.5), navyMat).translateY(9.2).translateX(-55));
    shipModelGroup.add(new THREE.Mesh(new THREE.BoxGeometry(92, 0.6, 21.5), deckMat).translateY(8.2).translateX(-2));
    
    // Bridge & Funnels
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(16, 15, 20), whiteMat);
    bridge.position.set(46, 15.5, 0);
    shipModelGroup.add(bridge);
    
    const radar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 6.5), amberMat);
    radar.position.set(45.5, 25.8, 0);
    shipModelGroup.add(radar);

    const exhaustPlumes = [];
    const exhaustMat = new THREE.MeshBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.38 });
    [-4.5, 4.5].forEach((fz) => {
      const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 5.5, 10), amberMat);
      funnel.position.set(50, 26.5, fz);
      shipModelGroup.add(funnel);
      for (let pIdx = 0; pIdx < 3; pIdx++) {
        const plume = new THREE.Mesh(new THREE.CylinderGeometry(1.1 + pIdx * 0.65, 0.8 + pIdx * 0.4, 2.6, 8), exhaustMat);
        plume.position.set(50 + pIdx * 1.5, 30.2 + pIdx * 2.4, fz);
        shipModelGroup.add(plume);
        exhaustPlumes.push({ mesh: plume, baseY: 30.2 + pIdx * 2.4, baseX: 50 + pIdx * 1.5, phase: pIdx * 1.3 });
      }
    });

    // ISO Containers
    const colors = [0x0284c7, 0xd97706, 0x059669, 0x991b1b, 0x7c3aed];
    [-36, -24, -12, 0, 12, 24].forEach((bx, bIdx) => {
      [-6.5, 0, 6.5].forEach((rz, rIdx) => {
        for (let tier = 0; tier < 2; tier++) {
          const cMesh = new THREE.Mesh(new THREE.BoxGeometry(11.2, 3.2, 3.2), new THREE.MeshLambertMaterial({ color: colors[(bIdx + rIdx + tier) % colors.length] }));
          cMesh.position.set(bx, 10.1 + tier * 3.25, rz);
          shipModelGroup.add(cMesh);
        }
      });
    });

    // Own-Ship Nav Lights
    const shipLights = [];
    const pLight = new THREE.PointLight(0xff0000, 0, 80); pLight.position.set(12, 12, -4);
    const sLight = new THREE.PointLight(0x00ff00, 0, 80); sLight.position.set(12, 12, 4);
    const mLight = new THREE.PointLight(0xffffff, 0, 120); mLight.position.set(-15, 14, 0);
    playerGroup.add(pLight, sLight, mLight);
    shipLights.push(pLight, sLight, mLight);

    // --- 5. Dynamic Hazards ---
    const hazardGroup = new THREE.Group();
    hazardGroup.position.z = 80; // Stand-off distance for preview
    scene.add(hazardGroup);

    // A. Crossing Vessel
    const crossingGroup = new THREE.Group();
    const aiHull = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 20), new THREE.MeshPhongMaterial({ color: 0x880000 }));
    aiHull.position.y = 1.5;
    const aiHullTop = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3, 20), navyMat);
    aiHullTop.position.y = 4.5;
    const aiSuper = new THREE.Mesh(new THREE.BoxGeometry(4.8, 6, 4), whiteMat);
    aiSuper.position.set(0, 9, -5);
    crossingGroup.add(aiHull, aiHullTop, aiSuper);
    
    const cxPLight = new THREE.PointLight(0xff0000, 0, 80); cxPLight.position.set(-2.8, 11, -5);
    const cxSLight = new THREE.PointLight(0x00ff00, 0, 80); cxSLight.position.set(2.8, 11, -5);
    const cxMLight = new THREE.PointLight(0xffffff, 0, 120); cxMLight.position.set(0, 16, 2);
    crossingGroup.add(cxPLight, cxSLight, cxMLight);
    shipLights.push(cxPLight, cxSLight, cxMLight); // Group together for day/night toggle
    
    crossingGroup.rotation.y = Math.PI / 4;
    crossingGroup.position.x = -40;
    hazardGroup.add(crossingGroup);

    // Head-On Situation
    const headOnGroup = crossingGroup.clone();
    headOnGroup.rotation.y = Math.PI; // Reciprocal heading (facing own-ship)
    headOnGroup.position.x = 0;
    hazardGroup.add(headOnGroup);

    // Overtaking Situation
    const overtakingGroup = crossingGroup.clone();
    overtakingGroup.rotation.y = 0; // Same heading
    overtakingGroup.position.x = 0;
    hazardGroup.add(overtakingGroup);
    
    // Restricted Maneuverability
    const restrictedGroup = crossingGroup.clone();
    restrictedGroup.rotation.y = Math.PI / 8;
    restrictedGroup.position.x = 25;
    // Add vertical Red-White-Red lights
    const restrictR1 = new THREE.PointLight(0xff0000, 0, 60); restrictR1.position.set(0, 19, 0);
    const restrictW = new THREE.PointLight(0xffffff, 0, 60); restrictW.position.set(0, 21, 0);
    const restrictR2 = new THREE.PointLight(0xff0000, 0, 60); restrictR2.position.set(0, 23, 0);
    restrictedGroup.add(restrictR1, restrictW, restrictR2);
    shipLights.push(restrictR1, restrictW, restrictR2);
    hazardGroup.add(restrictedGroup);

    // B. Shallow Reef
    const reefGroup = new THREE.Group();
    const rockMat = new THREE.MeshPhongMaterial({ color: 0x1e293b, flatShading: true });
    for(let i=0; i<5; i++) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(8, 0), rockMat);
      rock.position.set((Math.random()-0.5)*30, -2, (Math.random()-0.5)*10);
      rock.rotation.set(Math.random()*Math.PI, Math.random()*Math.PI, 0);
      reefGroup.add(rock);
    }
    const beaconSpheres = [];
    [-1, 1].forEach(i => {
      const bGrp = new THREE.Group();
      bGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 8), new THREE.MeshPhongMaterial({ color: 0x94a3b8 })).translateY(4));
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.8), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
      lamp.position.y = 8;
      const lght = new THREE.PointLight(0xf59e0b, 0, 60);
      lamp.add(lght);
      lamp.userData.light = lght;
      bGrp.add(lamp);
      bGrp.position.x = i * 12;
      reefGroup.add(bGrp);
      beaconSpheres.push(lamp);
    });
    hazardGroup.add(reefGroup);

    // C. Harbor Breakwaters
    const harborGroup = new THREE.Group();
    const moleMat = new THREE.MeshPhongMaterial({ color: 0x334155 });
    harborGroup.add(new THREE.Mesh(new THREE.BoxGeometry(40, 6, 10), moleMat).translateY(2).translateX(-35));
    harborGroup.add(new THREE.Mesh(new THREE.BoxGeometry(40, 6, 10), moleMat).translateY(2).translateX(35));
    harborGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(2, 3, 15), whiteMat).translateY(9).translateX(-15));
    harborGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(2, 3, 15), whiteMat).translateY(9).translateX(15));
    
    const harborLights = [];
    const pLantern = new THREE.PointLight(0xff0000, 0, 80); pLantern.position.set(-15, 17.5, 0);
    const pMesh = new THREE.Mesh(new THREE.SphereGeometry(0.8), new THREE.MeshBasicMaterial({color: 0xff0000}));
    pMesh.position.copy(pLantern.position);
    harborGroup.add(pLantern, pMesh);
    harborLights.push({ light: pLantern, mesh: pMesh, colorHex: 0xff0000 });

    const sLantern = new THREE.PointLight(0x00ff00, 0, 80); sLantern.position.set(15, 17.5, 0);
    const sMesh = new THREE.Mesh(new THREE.SphereGeometry(0.8), new THREE.MeshBasicMaterial({color: 0x00ff00}));
    sMesh.position.copy(sLantern.position);
    harborGroup.add(sLantern, sMesh);
    harborLights.push({ light: sLantern, mesh: sMesh, colorHex: 0x00ff00 });
    hazardGroup.add(harborGroup);

    // --- 6. Controls & Camera ---
    let phi = Math.PI / 2.8;
    let theta = -Math.PI / 1.15; // Port quarter
    let radius = 85;
    const cameraTarget = new THREE.Vector3(0, 8, 30);
    let isDragging = false;
    let lastMouse = { x: 0, y: 0 };

    const onMouseDown = (e) => { isDragging = true; lastMouse = { x: e.clientX, y: e.clientY }; };
    const onMouseUp = () => { isDragging = false; };
    const onMouseMove = (e) => {
      if (!isDragging) return;
      theta -= (e.clientX - lastMouse.x) * 0.005;
      phi -= (e.clientY - lastMouse.y) * 0.005;
      phi = Math.max(0.1, Math.min(Math.PI / 2 - 0.05, phi));
      lastMouse = { x: e.clientX, y: e.clientY };
    };
    const onWheel = (e) => {
      e.preventDefault();
      radius = Math.max(30, Math.min(150, radius + e.deltaY * 0.05));
    };

    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    container.addEventListener('wheel', onWheel, { passive: false });

    // --- 7. Animation Loop ---
    const clock = new THREE.Clock();
    let frameId;
    let currentWaveAmp = 0.4;
    let waveOffsetZ = 0;

    const OMEGA_LONG = (Math.PI * 2) / 14.3;
    const OMEGA_MID = (Math.PI * 2) / 5.7;
    const OMEGA_CHOP = (Math.PI * 2) / 1.9;

    const animate = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      const time = clock.getElapsedTime();
      const p = propsRef.current;
      const isDay = p.timeOfDay === 'Day';

      // Weather & Lighting Interpolation
      let baseHemi = 1.05, baseDir = 1.35, baseSky = 0x5da9e9, fogDen = 0.00065;
      let targetWaveAmp = 0.4, waterColor = 0x1570bf, rainOpacity = 0.0;

      if (p.weather === 'Deteriorating') {
        baseSky = 0x3b4d5e; fogDen = 0.0011; baseDir = 0.95;
        targetWaveAmp = 0.8; waterColor = 0x244c66; rainOpacity = 0.35;
      } else if (p.weather === 'Cyclone Imminent') {
        baseSky = 0x0f1a26; fogDen = 0.0016; baseDir = 0.75; baseHemi = 0.65;
        targetWaveAmp = 1.4; waterColor = 0x0f293d; rainOpacity = 0.70;
      }

      const currentSky = isDay ? baseSky : 0x0a101d;
      hemiLight.intensity = isDay ? baseHemi : 0.2;
      dirLight.intensity = isDay ? baseDir : 0.05;
      scene.background.lerp(new THREE.Color(currentSky), 0.05);
      scene.fog.color.lerp(new THREE.Color(currentSky), 0.05);
      scene.fog.density += (fogDen - scene.fog.density) * 0.05;
      
      waterMat.color.lerp(new THREE.Color(isDay ? waterColor : 0x06111f), 0.05);
      currentWaveAmp += (targetWaveAmp - currentWaveAmp) * 0.05;
      rainMat.opacity += (rainOpacity - rainMat.opacity) * 0.05;

      // Treadmill & Water Vertices
      waveOffsetZ += (14.2 * 0.55) * dt * 10;
      const pos = waterGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i);
        const wz = pos.getZ(i) + waveOffsetZ;
        const y = Math.sin(wx*0.024 + wz*0.019 + time*OMEGA_LONG)*(currentWaveAmp*0.62) +
                  Math.cos(wx*0.041 - wz*0.053 + time*OMEGA_MID)*(currentWaveAmp*0.31) +
                  Math.sin((wx+wz)*0.11 + time*OMEGA_CHOP)*(currentWaveAmp*0.12);
        pos.setY(i, y);
      }
      pos.needsUpdate = true;

      // Ship Kinematics & Animations
      radar.rotation.y = time * 4.2;
      hullTiltGroup.rotation.z = Math.sin(time * OMEGA_LONG) * (currentWaveAmp * 1.5) * (Math.PI/180);
      hullTiltGroup.rotation.x = Math.cos(time * OMEGA_MID) * (currentWaveAmp * 1.2) * (Math.PI/180);
      hullTiltGroup.position.y = Math.sin(time * OMEGA_LONG + 0.4) * (currentWaveAmp * 0.4);

      exhaustPlumes.forEach((ep) => {
        const cycle = ((time * 2.0 + ep.phase) % 3.0) / 3.0;
        ep.mesh.position.y = ep.baseY + cycle * 6.0;
        ep.mesh.position.x = ep.baseX + cycle * 4.5;
        const s = 1.0 + cycle * 0.85;
        ep.mesh.scale.set(s, 1.0 + cycle * 0.45, s);
      });

      // Animate Rain
      if (rainMat.opacity > 0.01) {
        const rPos = rainGeo.attributes.position;
        for (let i = 1; i < rPos.count * 3; i += 3) {
          rPos.array[i] -= 58 * dt;
          if (rPos.array[i] < 0) rPos.array[i] = 65;
        }
        rPos.needsUpdate = true;
      }

      // Hazard Toggling & Steamer Movement
      crossingGroup.visible = (p.hazardType === 'Crossing Vessel');
      headOnGroup.visible = (p.hazardType === 'Head-On Situation');
      overtakingGroup.visible = (p.hazardType === 'Overtaking Situation');
      restrictedGroup.visible = (p.hazardType === 'Restricted Maneuverability');
      reefGroup.visible = (p.hazardType === 'Shallow Reef');
      harborGroup.visible = (p.hazardType === 'Harbor Breakwaters');

      const activeSteamer = [crossingGroup, headOnGroup, overtakingGroup, restrictedGroup].find(g => g.visible);
      if (activeSteamer) {
        if (p.hazardType === 'Crossing Vessel') {
            activeSteamer.position.x += 12 * dt;
            if (activeSteamer.position.x > 60) activeSteamer.position.x = -60;
        } else if (p.hazardType === 'Restricted Maneuverability') {
            activeSteamer.position.x += 3 * dt;
        }
        activeSteamer.position.y = Math.sin(time * 2) * 0.3;
      }

      // Nav Lights Toggle
      shipLights.forEach(l => l.intensity = isDay ? 0 : 1.5);
      const flashOn = (time % 2.0) < 1.0;
      beaconSpheres.forEach(sphere => {
        const isOn = !isDay && flashOn;
        sphere.material.color.setHex(isOn ? 0xf59e0b : 0x451a03);
        if (sphere.userData.light) sphere.userData.light.intensity = isOn ? 2 : 0;
      });
      harborLights.forEach(hl => {
        const isOn = !isDay && flashOn;
        hl.light.intensity = isOn ? 2 : 0;
        hl.mesh.material.color.setHex(isOn ? hl.colorHex : 0x222222);
      });

      // Camera Orbit Update
      camera.position.x = cameraTarget.x + radius * Math.sin(phi) * Math.sin(theta);
      camera.position.y = cameraTarget.y + radius * Math.cos(phi);
      camera.position.z = cameraTarget.z + radius * Math.sin(phi) * Math.cos(theta);
      camera.lookAt(cameraTarget);

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(animate);
    };
    animate();

    const onResize = () => {
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(frameId);
      container.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      waterGeo.dispose();
      waterMat.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div style={{
      position: 'relative', width: '100%', height: '380px', marginTop: '20px',
      borderRadius: '12px', border: '1px solid rgba(56, 189, 248, 0.3)',
      overflow: 'hidden', backgroundColor: '#050811'
    }}>
      <div style={{
        position: 'absolute', top: 12, left: 12,
        background: 'rgba(10, 14, 23, 0.85)', backdropFilter: 'blur(8px)',
        border: '1px solid rgba(56, 189, 248, 0.4)', borderRadius: '99px',
        padding: '5px 12px', fontSize: '10px', fontWeight: 'bold',
        color: '#38bdf8', zIndex: 10, fontFamily: 'monospace', pointerEvents: 'none'
      }}>
        <span style={{ display: 'inline-block', width: 6, height: 6, background: '#ef4444', borderRadius: '50%', marginRight: 6, animation: 'pulse 2s infinite' }} />
        LIVE 3D INSPECTOR
      </div>
      <div ref={mountRef} style={{ width: '100%', height: '100%', cursor: 'grab' }} />
    </div>
  );
}