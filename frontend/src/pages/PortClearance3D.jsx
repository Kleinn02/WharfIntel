import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

const PortClearance3D = ({
  activeStep = 1,
  xrayProgress = 0,
  cargoName = 'Cavendish Bananas',
  category = 'Perishable (Food)',
  teuCount = 1
}) => {
  const mountRef = useRef(null);
  const stateRef = useRef({ activeStep, xrayProgress });

  useEffect(() => {
    stateRef.current = { activeStep, xrayProgress };
  }, [activeStep, xrayProgress]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050811);
    scene.fog = new THREE.FogExp2(0x050811, 0.018);

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      500
    );
    camera.position.set(18, 9, 20);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Clinical Industrial Lighting
    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 1.1);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.4);
    keyLight.position.set(16, 28, 18);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0x38bdf8, 2.2, 55);
    rimLight.position.set(-14, 12, -10);
    scene.add(rimLight);

    // Ground Plane & Tactical Grid
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshLambertMaterial({ color: 0x0b1120 })
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    const gridHelper = new THREE.GridHelper(120, 40, 0x1e293b, 0x0f172a);
    gridHelper.position.y = 0.02;
    scene.add(gridHelper);

    // Weighbridge Pad & Laser Guide Rails (Z = +8 to +26)
    const weighbridgePad = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.16, 22),
      new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    weighbridgePad.position.set(0, 0.08, 14);
    scene.add(weighbridgePad);

    const laserMat = new THREE.MeshBasicMaterial({
      color: 0x2ecc71,
      transparent: true,
      opacity: 0.85
    });
    const leftLaser = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 22), laserMat);
    leftLaser.position.set(-2.6, 0.2, 14);
    scene.add(leftLaser);

    const rightLaser = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 22), laserMat);
    rightLaser.position.set(2.6, 0.2, 14);
    scene.add(rightLaser);

    // BOC High-Energy NII X-Ray Portal Archway (at Z = 0)
    const gantryGroup = new THREE.Group();
    const archMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const trimMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    [-4.2, 4.2].forEach((px) => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8.6, 3.2), archMat);
      pillar.position.set(px, 4.3, 0);
      gantryGroup.add(pillar);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 8.2, 0.25), trimMat);
      strip.position.set(px > 0 ? px - 0.72 : px + 0.72, 4.3, 1.4);
      gantryGroup.add(strip);
    });

    const topBridge = new THREE.Mesh(new THREE.BoxGeometry(10.2, 1.5, 3.4), archMat);
    topBridge.position.set(0, 8.8, 0);
    gantryGroup.add(topBridge);

    const topSign = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.45, 0.2), trimMat);
    topSign.position.set(0, 8.8, 1.75);
    gantryGroup.add(topSign);
    scene.add(gantryGroup);

    // Dynamic Cyan/Emerald X-Ray Scanning Plane
    const scanPlaneMat = new THREE.MeshBasicMaterial({
      color: 0x2ecc71,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide
    });
    const scanPlane = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.6), scanPlaneMat);
    scanPlane.position.set(0, 4.0, 0);
    scene.add(scanPlane);

    // Articulated Prime Mover & ISO Container Group
    const truckRig = new THREE.Group();
    truckRig.position.set(0, 0, 14);
    scene.add(truckRig);

    const cabMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const chassisMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const glassMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });

    // Tractor Cab (Front facing -Z)
    const cabChassis = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 6.2), chassisMat);
    cabChassis.position.set(0, 0.85, -4.5);
    truckRig.add(cabChassis);

    const cabBody = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.1, 3.0), cabMat);
    cabBody.position.set(0, 2.6, -5.8);
    truckRig.add(cabBody);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.05, 0.15), glassMat);
    windshield.position.set(0, 3.05, -7.32);
    truckRig.add(windshield);

    // Trailer Bed
    const trailerBed = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.5, 12.6), chassisMat);
    trailerBed.position.set(0, 1.15, 3.6);
    truckRig.add(trailerBed);

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.45, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    [-6.2, -3.2, 6.4, 8.0, 9.5].forEach((wz) => {
      [-1.45, 1.45].forEach((wx) => {
        const w = new THREE.Mesh(wheelGeo, chassisMat);
        w.position.set(wx, 0.62, wz);
        truckRig.add(w);
      });
    });

    // Category-Coded Translucent ISO Container Hull
    const catLower = String(category || '').toLowerCase();
    const isElectronics = catLower.includes('electronic');
    const isPerishable =
      !isElectronics &&
      (catLower.includes('perishable') ||
        String(cargoName).toLowerCase().includes('banana'));

    const hullHex = isPerishable ? 0xf8fafc : isElectronics ? 0x1e3a8a : 0x059669;
    const containerMat = new THREE.MeshLambertMaterial({
      color: hullHex,
      transparent: true,
      opacity: 1.0
    });

    const containerHull = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.3, 12.2), containerMat);
    containerHull.position.set(0, 3.05, 3.6);
    truckRig.add(containerHull);

    // Wireframe X-Ray Structural Cage (Revealed during TKT-03 Scan)
    const wireGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(3.12, 3.32, 12.22));
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.15
    });
    const containerWire = new THREE.LineSegments(wireGeo, wireMat);
    containerWire.position.copy(containerHull.position);
    truckRig.add(containerWire);

    // Internal Cargo Proxy Geometry (Stacked Pallets / Crates inside Container)
    const cargoGroup = new THREE.Group();
    const crateMat = new THREE.MeshLambertMaterial({
      color: isPerishable ? 0xfacc15 : isElectronics ? 0x38bdf8 : 0xf97316
    });
    for (let row = 0; row < 4; row++) {
      for (let tier = 0; tier < 2; tier++) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 2.5), crateMat);
        crate.position.set(0, 2.2 + tier * 1.35, -0.7 + row * 2.85);
        cargoGroup.add(crate);
      }
    }
    truckRig.add(cargoGroup);

    const handleResize = () => {
      if (!container) return;
      camera.aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    const clock = new THREE.Clock();
    const lookTarget = new THREE.Vector3(0, 2.8, 8);
    let animId;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();
      const { activeStep: step, xrayProgress: scanPct } = stateRef.current;

      // Target Z Position by Ticket Stage
      let targetTruckZ = 14; // TKT-01 & TKT-02: Weighbridge pad in front of scanner
      if (step === 3) {
        // TKT-03: Centered inside NII X-Ray Portal Archway
        targetTruckZ = 1.5 - (scanPct / 100) * 3.0;
      } else if (step >= 4) {
        // TKT-04 & TKT-05: Cleared forward into Export Yard / Quayside staging
        targetTruckZ = -13;
      }
      truckRig.position.z = THREE.MathUtils.lerp(truckRig.position.z, targetTruckZ, 3.2 * dt);

      // Laser Guides on Weighbridge (Active during TKT-01 & TKT-02)
      laserMat.opacity = step <= 2 ? 0.55 + Math.sin(t * 5) * 0.3 : 0.12;

      // X-Ray Transparency & Scanning Plane Animation (Active during TKT-03)
      if (step === 3) {
        const norm = Math.max(0, Math.min(1, scanPct / 100));
        scanPlaneMat.opacity = scanPct > 0 && scanPct < 100 ? 0.32 : 0.12;
        scanPlane.position.z = 6.5 - norm * 13.0;
        const targetOpacity = 1.0 - norm * 0.78; // Interpolates 1.0 -> 0.22
        containerMat.opacity = THREE.MathUtils.lerp(containerMat.opacity, targetOpacity, 6 * dt);
        wireMat.opacity = THREE.MathUtils.lerp(wireMat.opacity, 0.2 + norm * 0.75, 6 * dt);
      } else {
        scanPlaneMat.opacity = THREE.MathUtils.lerp(scanPlaneMat.opacity, 0.0, 5 * dt);
        containerMat.opacity = THREE.MathUtils.lerp(containerMat.opacity, 1.0, 4 * dt);
        wireMat.opacity = THREE.MathUtils.lerp(wireMat.opacity, 0.15, 4 * dt);
      }

      // Camera Director Framing per Ticket
      const desiredCamPos = new THREE.Vector3();
      const desiredLook = new THREE.Vector3();

      if (step === 1) {
        // Focus on Tractor Cab & Weighbridge Sensors (Shifted up to center container)
        desiredCamPos.set(9.5 + Math.sin(t * 0.35) * 1.8, 7.2, truckRig.position.z - 10.5);
        desiredLook.set(0, 3.6, truckRig.position.z - 4.5);
      } else if (step === 2) {
        // Orbit Rear Container Doors & Seal Inspection (Shifted up)
        desiredCamPos.set(9.2 + Math.cos(t * 0.4) * 2.2, 7.8, truckRig.position.z + 13.5);
        desiredLook.set(0, 3.8, truckRig.position.z + 4.5);
      } else if (step === 3) {
        // Frame Whole BOC X-Ray Portal Archway & Translucent Cargo (Shifted up)
        desiredCamPos.set(13.5 + Math.sin(t * 0.3) * 2.0, 9.2, 9.5);
        desiredLook.set(0, 4.4, 0);
      } else {
        // Export Yard / Berth Staging Overview (Shifted up for better vertical framing)
        desiredCamPos.set(14.0 + Math.sin(t * 0.3) * 2.0, 9.8, truckRig.position.z + 11.0);
        desiredLook.set(0, 4.0, truckRig.position.z + 1.5);
      }

      camera.position.lerp(desiredCamPos, 2.8 * dt);
      lookTarget.lerp(desiredLook, 4.0 * dt);
      camera.lookAt(lookTarget);

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    };
  }, [cargoName, category, teuCount]);

  const stageLabel =
    activeStep === 1
      ? 'TKT-01 // WEIGHBRIDGE & OCR SENSOR ALIGNMENT'
      : activeStep === 2
      ? 'TKT-02 // CONTAINER SEAL & EDI MANIFEST AUDIT'
      : activeStep === 3
      ? `TKT-03 // BOC NII X-RAY SCAN (${xrayProgress}%)`
      : activeStep === 4
      ? 'TKT-04 // EXPORT ZONE MIN-HEAP STAGING'
      : 'TKT-05 // BERTH 02 QUAYSIDE DISPATCH READY';

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {/* Top Overlay Badge */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          right: 12,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'rgba(11, 17, 32, 0.86)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(56, 189, 248, 0.3)',
          borderRadius: 8,
          padding: '7px 10px',
          pointerEvents: 'none'
        }}
      >
        <span
          style={{
            fontFamily: "'Space Mono', monospace",
            fontSize: 9.5,
            fontWeight: 700,
            color: '#38bdf8',
            letterSpacing: 0.4
          }}
        >
          3D PORT DIGITAL TWIN
        </span>
        <span
          style={{
            fontFamily: "'Space Mono', monospace",
            fontSize: 9.5,
            fontWeight: 700,
            color: activeStep === 3 ? '#2ecc71' : '#facc15'
          }}
        >
          {teuCount} TEU
        </span>
      </div>

      {/* Bottom Telemetry Caption */}
      <div
        style={{
          position: 'absolute',
          bottom: 12,
          left: 12,
          right: 12,
          background: 'rgba(11, 17, 32, 0.88)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 8,
          padding: '8px 10px',
          pointerEvents: 'none'
        }}
      >
        <div
          style={{
            fontFamily: "'Space Mono', monospace",
            fontSize: 9.5,
            fontWeight: 700,
            color: activeStep === 3 ? '#2ecc71' : '#38bdf8',
            marginBottom: 2
          }}
        >
          {stageLabel}
        </div>
        <div style={{ fontSize: 11, color: '#cbd5e1' }}>{cargoName}</div>
      </div>
    </div>
  );
};

export default PortClearance3D;