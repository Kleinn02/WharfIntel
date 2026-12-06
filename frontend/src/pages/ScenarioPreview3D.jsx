// src/components/ScenarioPreview3D.jsx
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function ScenarioPreview3D({ weather = 'Nominal', checkpoint = '' }) {
  const mountRef = useRef(null);
  const propsRef = useRef({ weather, checkpoint });

  useEffect(() => {
    propsRef.current = { weather, checkpoint };
  }, [weather, checkpoint]);

  useEffect(() => {
    if (!mountRef.current) return;
    const container = mountRef.current;

    // 1. Scene & Bridge Camera (FOV 62 matching ManualVesselSim Mode 2)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x5da9e9);
    scene.fog = new THREE.FogExp2(0x5da9e9, 0.00065);

    const camera = new THREE.PerspectiveCamera(
      62,
      container.clientWidth / container.clientHeight,
      0.5,
      2000
    );
    scene.add(camera);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 2. Lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x1e3a5f, 1.05);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfffdf5, 1.35);
    dirLight.position.set(90, 180, 75);
    scene.add(dirLight);

    // 3. Ocean Mesh & Rain Particles
    const waterGeo = new THREE.PlaneGeometry(1800, 1800, 96, 96);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhongMaterial({
      color: 0x1570bf,
      emissive: 0x061e33,
      specular: 0x99d6ff,
      shininess: 85,
      flatShading: true,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    scene.add(waterMesh);

    const rainCount = 1600;
    const rainGeo = new THREE.BufferGeometry();
    const rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount * 3; i += 3) {
      rainPositions[i] = (Math.random() - 0.5) * 180;
      rainPositions[i + 1] = Math.random() * 65;
      rainPositions[i + 2] = (Math.random() - 0.5) * 180;
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.45,
      transparent: true,
      opacity: 0,
    });
    const rainSystem = new THREE.Points(rainGeo, rainMat);
    scene.add(rainSystem);

    // Cumulus Cloud Clusters (matching ManualVesselSim)
    const clouds = [];
    const cloudMat = new THREE.MeshLambertMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.86,
      flatShading: true,
    });
    for (let i = 0; i < 6; i++) {
      const cGroup = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(9 + (p % 2) * 4, 1), cloudMat);
        puff.scale.set(1.6, 0.62, 1.25);
        puff.position.set((p - 1) * 10, (p % 2) * 2.2, (p % 2) * 4);
        cGroup.add(puff);
      }
      const relX = -160 + i * 65;
      const relY = 58 + (i % 3) * 10;
      const relZ = -240 + ((i * 53) % 160);
      cGroup.position.set(relX, relY, relZ);
      scene.add(cGroup);
      clouds.push({ group: cGroup, relX, relY, relZ, speedX: 1.4 + (i % 3) * 0.5, speedZ: 5.5 + (i % 3) * 1.5 });
    }

    // 4. Own-Ship Foredeck & Hull-Coupled Bridge Camera Node (exact match to ManualVesselSim)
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

    // Foredeck Container Stacks visible over the bow sill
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

    // Hull-coupled Bridge Camera Node (exact position from ManualVesselSim)
    const bridgeCamNode = new THREE.Object3D();
    bridgeCamNode.position.set(0, 8.1, 3.8);
    hullTiltGroup.add(bridgeCamNode);

    // 5. Checkpoint Landmarks Ahead of the Bow (-Z direction)
    const checkpointGroup = new THREE.Group();
    checkpointGroup.position.set(0, 0, -145);
    scene.add(checkpointGroup);

    // Checkpoint 1: Fairway Channel Buoys (Port Green / Starboard Red)
    const buoyGroup = new THREE.Group();
    const buoyRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const buoyGreenMat = new THREE.MeshBasicMaterial({ color: 0x2ecc71 });
    [
      { x: -34, z: 20, isGreen: true },
      { x: 34, z: 20, isGreen: false },
      { x: -34, z: -65, isGreen: true },
      { x: 34, z: -65, isGreen: false },
    ].forEach((b) => {
      const bGrp = new THREE.Group();
      bGrp.position.set(b.x, 0, b.z);
      const mat = b.isGreen ? buoyGreenMat : buoyRedMat;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 2.2, 10), mat);
      base.position.y = 1.0;
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), mat);
      lamp.position.y = 2.7;
      bGrp.add(base, lamp);
      buoyGroup.add(bGrp);
    });
    checkpointGroup.add(buoyGroup);

    // Checkpoint 2: Reef Cape Shoal & Flashing Amber Beacon
    const reefGroup = new THREE.Group();
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x475569, flatShading: true });
    const islandVegMat = new THREE.MeshLambertMaterial({ color: 0x1e4620, flatShading: true });
    const capeBase = new THREE.Mesh(new THREE.DodecahedronGeometry(34, 1), rockMat);
    capeBase.scale.set(1.4, 0.55, 1.25);
    capeBase.position.set(-42, 2.5, -10);
    const capeTop = new THREE.Mesh(new THREE.DodecahedronGeometry(22, 1), islandVegMat);
    capeTop.scale.set(1.25, 0.5, 1.2);
    capeTop.position.set(-42, 9, -10);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 6.5, 8), funnelAmberMat);
    pole.position.set(-10, 4.5, -10);
    const beaconFlashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 8), beaconFlashMat);
    lamp.position.set(-10, 8.5, -10);
    reefGroup.add(capeBase, capeTop, pole, lamp);
    checkpointGroup.add(reefGroup);

    // Checkpoint 3: Crossing Commercial Steamer (COLREGs Rule 15)
    const steamerGroup = new THREE.Group();
    const sRed = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.8, 38), redBootMat);
    sRed.position.y = 0.8;
    const sWhite = new THREE.Mesh(new THREE.BoxGeometry(9.0, 3.6, 40), whiteSuperMat);
    sWhite.position.y = 4.0;
    const sBridge = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.8, 22), whiteSuperMat);
    sBridge.position.set(0, 7.5, 2.5);
    steamerGroup.add(sRed, sWhite, sBridge);
    [0, 6.5].forEach((fz) => {
      const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 4.8, 12), funnelAmberMat);
      funnel.position.set(0, 10.5, fz);
      steamerGroup.add(funnel);
    });
    steamerGroup.rotation.y = Math.PI / 2;
    steamerGroup.position.set(-45, 0, -15);
    checkpointGroup.add(steamerGroup);

    // Checkpoint 4: Twin Harbor Breakwater Lighthouses
    const breakwaterGroup = new THREE.Group();
    [-46, 46].forEach((lx) => {
      const lh = new THREE.Group();
      lh.position.set(lx, 0, -25);
      const baseRock = new THREE.Mesh(new THREE.DodecahedronGeometry(10, 1), rockMat);
      baseRock.scale.set(1.4, 0.5, 1.4);
      baseRock.position.y = 1.5;
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.0, 14, 12), whiteSuperMat);
      lower.position.y = 9;
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 10, 12), redBootMat);
      upper.position.y = 21;
      const lantern = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 2.2, 4.5, 12),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      lantern.position.y = 28.5;
      lh.add(baseRock, lower, upper, lantern);
      breakwaterGroup.add(lh);
    });
    for (let bx = -32; bx <= 32; bx += 16) {
      const entryBuoy = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 8), buoyGreenMat);
      entryBuoy.position.set(bx, 0.6, -25);
      breakwaterGroup.add(entryBuoy);
    }
    checkpointGroup.add(breakwaterGroup);

    // 6. 60fps Animation Loop (Bridge POV + Live Weather + Active Checkpoint)
    const clock = new THREE.Clock();
    let frameId;
    let currentWaveAmp = 0.4;
    let waveOffsetZ = 0;

    const OMEGA_LONG = (Math.PI * 2) / 14.3;
    const OMEGA_MID = (Math.PI * 2) / 5.7;
    const OMEGA_CHOP = (Math.PI * 2) / 1.9;

    const animate = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const { weather: curW, checkpoint: curCp } = propsRef.current;

      let skyHex = 0x5da9e9;
      let fogDen = 0.00065;
      let targetWaveAmp = 0.4;
      let waterHex = 0x1570bf;
      let rainOp = 0.0;
      let dirInt = 1.35;
      let hemiInt = 1.05;

      if (curW === 'Deteriorating') {
        skyHex = 0x3b4d5e;
        fogDen = 0.0011;
        targetWaveAmp = 0.8;
        waterHex = 0x244c66;
        rainOp = 0.35;
        dirInt = 1.0;
        hemiInt = 0.85;
      } else if (curW === 'Cyclone Imminent') {
        skyHex = 0x0f1a26;
        fogDen = 0.0016;
        targetWaveAmp = 1.4;
        waterHex = 0x0f293d;
        rainOp = 0.7;
        dirInt = 0.75;
        hemiInt = 0.65;
      }

      dirLight.intensity = dirInt;
      hemiLight.intensity = hemiInt;
      scene.background.lerp(new THREE.Color(skyHex), 0.06);
      scene.fog.color.lerp(new THREE.Color(skyHex), 0.06);
      scene.fog.density += (fogDen - scene.fog.density) * 0.06;
      waterMat.color.lerp(new THREE.Color(waterHex), 0.06);
      currentWaveAmp += (targetWaveAmp - currentWaveAmp) * 0.06;
      rainMat.opacity += (rainOp - rainMat.opacity) * 0.06;

      // Forward Ocean Scroll
      waveOffsetZ -= 14.0 * dt;
      const pos = waterGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i);
        const wz = pos.getZ(i) + waveOffsetZ;
        const y =
          Math.sin(wx * 0.024 + wz * 0.019 + elapsed * OMEGA_LONG) * (currentWaveAmp * 0.62) +
          Math.cos(wx * 0.041 - wz * 0.053 + elapsed * OMEGA_MID) * (currentWaveAmp * 0.31) +
          Math.sin((wx + wz) * 0.11 + elapsed * OMEGA_CHOP) * (currentWaveAmp * 0.12);
        pos.setY(i, y);
      }
      pos.needsUpdate = true;

      // Hull Buoyancy Roll & Pitch
      const rollAmp = curW === 'Cyclone Imminent' ? 4.2 : curW === 'Deteriorating' ? 2.2 : 0.9;
      hullTiltGroup.rotation.z = Math.sin(elapsed * OMEGA_LONG) * rollAmp * (Math.PI / 180);
      hullTiltGroup.rotation.x = Math.cos(elapsed * OMEGA_MID) * (rollAmp * 0.55) * (Math.PI / 180);
      hullTiltGroup.position.y =
        Math.sin(elapsed * OMEGA_LONG + 0.4) * (currentWaveAmp * 0.34) +
        Math.cos(elapsed * OMEGA_MID) * (currentWaveAmp * 0.18);

      // Clouds & Rain
      clouds.forEach((cl) => {
        cl.relX += cl.speedX * dt;
        cl.relZ += cl.speedZ * dt;
        if (cl.relX > 220) cl.relX = -220;
        if (cl.relZ > 40) cl.relZ = -280;
        cl.group.position.set(cl.relX, cl.relY, cl.relZ);
      });

      if (rainMat.opacity > 0.01) {
        const rPos = rainGeo.attributes.position;
        for (let i = 1; i < rPos.count * 3; i += 3) {
          rPos.array[i] -= 58 * dt;
          if (rPos.array[i] < 0) rPos.array[i] = 65;
        }
        rPos.needsUpdate = true;
      }

      // Beacon Flash & Checkpoint Visibility
      const flashOn = Math.floor(elapsed * 4) % 2 === 0;
      beaconFlashMat.color.setHex(flashOn ? 0xfacc15 : 0x422006);

      buoyGroup.visible = curCp.includes('Sector 1');
      reefGroup.visible = curCp.includes('Sector 2');
      steamerGroup.visible = curCp.includes('Sector 3');
      breakwaterGroup.visible = curCp.includes('Sector 4');

      if (steamerGroup.visible) {
        steamerGroup.position.x += 11 * dt;
        if (steamerGroup.position.x > 65) steamerGroup.position.x = -65;
      }

      // Lock Camera to Bridge POV (matching ManualVesselSim Mode 2)
      const camPos = new THREE.Vector3();
      const camQuat = new THREE.Quaternion();
      bridgeCamNode.getWorldPosition(camPos);
      bridgeCamNode.getWorldQuaternion(camQuat);
      camera.position.copy(camPos);
      camera.quaternion.copy(camQuat);

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(animate);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', onResize);
      waterGeo.dispose();
      waterMat.dispose();
      renderer.dispose();
    };
  }, []);

  const weatherBadge =
    weather === 'Cyclone Imminent' ? 'Storm' : weather === 'Deteriorating' ? 'Rough' : 'Calm';

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '250px',
        marginTop: '12px',
        borderRadius: '10px',
        border: '1px solid rgba(130, 160, 255, 0.25)',
        overflow: 'hidden',
        backgroundColor: '#050811',
      }}
    >
      {/* Top-Left Preview Pill */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          left: 12,
          background: 'rgba(10, 14, 23, 0.86)',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(130, 160, 255, 0.35)',
          borderRadius: '999px',
          padding: '4px 11px',
          fontSize: '9.5px',
          fontWeight: 700,
          color: '#82a0ff',
          zIndex: 12,
          fontFamily: "'Space Mono', monospace",
          pointerEvents: 'none',
        }}
      >
        BRIDGE POV • {weatherBadge.toUpperCase()}
        {checkpoint ? ` • ${checkpoint.split(':')[0].toUpperCase()}` : ''}
      </div>

      {/* Three.js Bridge Canvas */}
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {/* Diegetic Panoramic Wheelhouse Overlay (Scaled for Preview Card) */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 10,
          pointerEvents: 'none',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Ceiling Visor */}
        <div
          style={{
            width: '100%',
            height: '6%',
            background: 'linear-gradient(180deg, #060c16 0%, #0b121e 80%, #131f30 100%)',
            borderBottom: '1px solid #1e2d42',
          }}
        />

        {/* Triple Window Frame */}
        <div style={{ flex: 1, display: 'flex' }}>
          <div style={{ width: '2%', background: '#0b1320' }} />
          <div
            style={{
              flex: 1,
              background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.04) 0%, transparent 45%)',
              borderLeft: '1px solid rgba(255,255,255,0.07)',
            }}
          />
          <div style={{ width: '4px', background: '#162234' }} />
          <div
            style={{
              flex: 2.2,
              background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.04) 0%, transparent 45%)',
            }}
          />
          <div style={{ width: '4px', background: '#162234' }} />
          <div
            style={{
              flex: 1,
              background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.04) 0%, transparent 45%)',
              borderRight: '1px solid rgba(255,255,255,0.07)',
            }}
          />
          <div style={{ width: '2%', background: '#0b1320' }} />
        </div>

        {/* Lower Bridge Console Ledge & Mini Helm Wheel */}
        <div
          style={{
            width: '100%',
            height: '22%',
            background: 'linear-gradient(180deg, #1a2538 0%, #111827 100%)',
            borderTop: '2px solid #2a3d55',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 14px',
          }}
        >
          {/* Mini Radar Scope */}
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(14, 34, 56, 0.9) 0%, #040a14 100%)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              position: 'relative',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: 3,
                height: 3,
                borderRadius: '50%',
                background: '#fff',
                transform: 'translate(-50%, -50%)',
              }}
            />
          </div>

          {/* Center Mini Helm Wheel */}
          <div
            style={{
              position: 'absolute',
              left: '50%',
              bottom: -24,
              transform: 'translateX(-50%)',
              width: 96,
              height: 96,
            }}
          >
            <svg viewBox="0 0 200 200" style={{ width: '100%', height: '100%' }}>
              <circle cx="100" cy="100" r="88" fill="none" stroke="#0d1420" strokeWidth="18" />
              <circle cx="100" cy="100" r="88" fill="none" stroke="#334155" strokeWidth="2" />
              <line x1="100" y1="14" x2="100" y2="186" stroke="#64748b" strokeWidth="11" strokeLinecap="round" />
              <line x1="14" y1="100" x2="186" y2="100" stroke="#64748b" strokeWidth="11" strokeLinecap="round" />
              <line x1="38" y1="38" x2="162" y2="162" stroke="#64748b" strokeWidth="11" strokeLinecap="round" />
              <line x1="38" y1="162" x2="162" y2="38" stroke="#64748b" strokeWidth="11" strokeLinecap="round" />
              <circle cx="100" cy="100" r="22" fill="#1e293b" />
              <circle cx="100" cy="100" r="9" fill="none" stroke="#facc15" strokeWidth="2.5" />
            </svg>
          </div>

          {/* Mini Gyro & Telegraphs */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                background: '#0d1420',
                border: '2px solid #334155',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 8,
                fontWeight: 700,
                color: '#ef4444',
                fontFamily: "'Space Mono', monospace",
              }}
            >
              N
            </div>
            <div style={{ display: 'flex', gap: 3 }}>
              <div style={{ width: 6, height: 24, background: '#facc15', borderRadius: 2 }} />
              <div style={{ width: 6, height: 24, background: '#facc15', borderRadius: 2 }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}