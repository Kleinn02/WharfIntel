// frontend/src/pages/PortFlowModal.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { API_BASE, authFetch, buildWsUrl } from '../../lib/api';
import PortClearance3D from './PortClearance3D';
import './PortFlowModal.css';

const TICKETS = [
  {
    id: 1,
    code: 'STAGE-01',
    subLabel: 'TMS / PCS / BOC Security',
    title: 'Gate VGM, EDI & X-Ray'
  },
  {
    id: 2,
    code: 'STAGE-02',
    subLabel: 'WMS Min-Heap Dispatch',
    title: 'TOS Yard Priority Queue'
  },
  {
    id: 3,
    code: 'STAGE-03',
    subLabel: 'PMS / Bay Allocation',
    title: 'Berth & Stowage Plan'
  }
];

const TOUR_STEPS = [
  {
    step: 1,
    title: 'Header & Manifest Strip',
    position: 'pos-step-1',
    explanation:
      'Monitors active shipment or consolidated destination batch identity, governing Incoterms 2020, and container TEU allocation.'
  },
  {
    step: 2,
    title: '3-Stage PCS/TOS Stepper Bar',
    position: 'pos-step-2',
    explanation:
      'Tracks terminal progression across Gate-In & BOC NII X-Ray Pre-Clearance, Binary Min-Heap Priority Queueing, and Berth 02 Vessel Stowage.'
  },
  {
    step: 3,
    title: 'Operational Workspace',
    position: 'pos-step-3',
    explanation:
      'Where operators execute the 3D X-Ray gantry scan, inspect individual Binary Min-Heap priority scores vs. FIFO order, and assign Bay-Row-Tier vessel slots.'
  },
  {
    step: 4,
    title: 'Terminal Interlock Action Button',
    position: 'pos-step-4',
    explanation:
      'Advances the cleared consignment batch into the TOS Yard Queue and dispatches MV Wharf-Alpha to 3D Quayside STS Gantry Crane loading.'
  }
];

// Computes exact individual priority score for any consignment (matches app/main.py)
const computeIndividualCargoScore = (item = {}) => {
  const cat = String(item.category || '').toLowerCase();
  const cargo = String(item.cargo || item.cargo_name || '').toLowerCase();
  const weight = Number(item.weightKg ?? item.weight_kg) || 15000;

  const isHaz = cat.includes('hazardous') || cat.includes('fuel') || cat.includes('chemical');
  const isElec = cat.includes('electronic');
  const isRaw = cat.includes('raw');
  const isPerish =
    !isHaz &&
    !isElec &&
    !isRaw &&
    (cat.includes('perishable') || cargo.includes('banana') || cargo.includes('pineapple') || cargo.includes('mango'));

  const perishRaw = isPerish ? 95 : isHaz ? 65 : isElec ? 55 : 30;
  const demurrageRaw = weight >= 15000 ? 90 : 65;

  const perishPts = Number((perishRaw * 0.5).toFixed(1));
  const demurragePts = Number((demurrageRaw * 0.2).toFixed(1));
  const baseScore = Number((perishPts + demurragePts).toFixed(1));

  return { perishPts, demurragePts, baseScore };
};

const resolveHsCode = (cargoName = '', category = '') => {
  const c = cargoName.toLowerCase();
  const cat = category.toLowerCase();
  if (c.includes('banana') || c.includes('cavendish')) {
    return {
      code: '0803.90.00',
      desc: 'Fresh Cavendish Bananas (Musa acuminata) — Export Grade A'
    };
  }
  if (
    c.includes('mango') ||
    c.includes('pineapple') ||
    c.includes('durian') ||
    cat.includes('perishable')
  ) {
    return {
      code: '0804.50.20',
      desc: 'Tropical Perishable Horticultural Produce — Cold Chain Regulated'
    };
  }
  if (cat.includes('electronic') || c.includes('chip') || c.includes('semiconductor')) {
    return {
      code: '8542.31.00',
      desc: 'Electronic Integrated Circuits & Microassemblies'
    };
  }
  return {
    code: '7208.51.00',
    desc: 'Industrial Bulk Commodities & Standardized Intermodal Freight'
  };
};

// Crisp Inline Institutional SVG Icons
const CheckIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const ShieldIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </svg>
);

const FileTextIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
  </svg>
);

const ScanIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 7V5a2 2 0 0 1 2-2h2" />
    <path d="M17 3h2a2 2 0 0 1 2 2v2" />
    <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
    <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
    <line x1="7" y1="12" x2="17" y2="12" />
  </svg>
);

const LayersIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 17 12 22 22 17" />
    <polyline points="2 12 12 17 22 12" />
  </svg>
);

const AnchorIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="5" r="3" />
    <line x1="12" y1="22" x2="12" y2="8" />
    <path d="M5 12H2a10 10 0 0 0 20 0h-3" />
  </svg>
);

const SettingsIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

const FastForwardIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="13 19 22 12 13 5 13 19" />
    <polygon points="2 19 11 12 2 5 2 19" />
  </svg>
);

const EyeIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const PortFlowModal = ({
  shipmentBatch = [],
  shipment = {},
  initialHealth = 100,
  weatherState = 'NOMINAL',
  onComplete,
  onClose
}) => {
  // Normalize batch array (sorted in Min-Heap priority order)
  const batchList =
    Array.isArray(shipmentBatch) && shipmentBatch.length > 0
      ? shipmentBatch
      : [shipment];
  const primaryShipment = batchList[0] || {};
  const isConsolidatedBatch = batchList.length > 1;

  // Primary Consignment Metadata (Root #1)
  const cargoName = primaryShipment.cargo || 'Cavendish Bananas';
  const weightKg = Number(primaryShipment.weightKg) || 15000;
  const totalBatchWeightKg = batchList.reduce(
    (acc, item) => acc + (Number(item.weightKg) || 15000),
    0
  );
  const destination = primaryShipment.destination || 'Singapore';
  const category = primaryShipment.category || 'Perishable (Food)';
  const incoterm = primaryShipment.incoterm || 'CIF';
  const shipId = primaryShipment.id || 'TRK-49';

  const batchStorageIds = useMemo(() => {
    const ids = batchList
      .map((item) => item.id || (item.rawId ? `TRK-${item.rawId}` : null))
      .filter(Boolean);
    return ids.length > 0 ? Array.from(new Set(ids)) : [shipId];
  }, [batchList, shipId]);

  const syncBatchStorage = (stepVal, doneArr) => {
    batchStorageIds.forEach((idKey) => {
      if (typeof stepVal === 'number') {
        localStorage.setItem(`wharf_portflow3_step_${idKey}`, String(stepVal));
      }
      if (Array.isArray(doneArr)) {
        localStorage.setItem(`wharf_portflow3_done_${idKey}`, JSON.stringify(doneArr));
      }
    });
  };

  // Restore cleared stages across [✕ HOLD AT GATE] re-entry for any member in the batch
  const [activeStep, setActiveStep] = useState(() => {
    let maxStep = 1;
    batchStorageIds.forEach((idKey) => {
      const saved = Number(localStorage.getItem(`wharf_portflow3_step_${idKey}`));
      if (saved >= 1 && saved <= 3 && saved > maxStep) maxStep = saved;
    });
    return maxStep;
  });

  const [completedSteps, setCompletedSteps] = useState(() => {
    const merged = new Set();
    batchStorageIds.forEach((idKey) => {
      try {
        const saved = JSON.parse(localStorage.getItem(`wharf_portflow3_done_${idKey}`) || '[]');
        if (Array.isArray(saved)) {
          saved.forEach((s) => {
            if (Number(s) >= 1 && Number(s) <= 3) merged.add(Number(s));
          });
        }
      } catch {}
    });
    return Array.from(merged);
  });

  const [isProcessing, setIsProcessing] = useState(false);

  // Interactive Spotlight Walkthrough State (0 = Inactive, 1..4 = Active Step)
  const [tourStep, setTourStep] = useState(0);

  // Dismiss Tour on Esc Key
  useEffect(() => {
    if (!tourStep) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setTourStep(0);
      } else if (e.key === 'ArrowRight' && tourStep < 4) {
        setTourStep((prev) => prev + 1);
      } else if (e.key === 'ArrowLeft' && tourStep > 1) {
        setTourStep((prev) => prev - 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tourStep]);

  const catLower = category.toLowerCase();
  const isHazardous =
    catLower.includes('hazardous') ||
    catLower.includes('fuel') ||
    catLower.includes('chemical') ||
    cargoName.toLowerCase().includes('kerosene');
  const isElectronics = !isHazardous && catLower.includes('electronic');
  const isRawMaterials = !isHazardous && !isElectronics && catLower.includes('raw');
  const isPerishable =
    !isHazardous &&
    !isElectronics &&
    !isRawMaterials &&
    (catLower.includes('perishable') ||
      cargoName.toLowerCase().includes('banana') ||
      cargoName.toLowerCase().includes('pineapple') ||
      cargoName.toLowerCase().includes('food'));

  const requiredYardZone = isHazardous
    ? 'HAZMAT_BAY'
    : isPerishable
    ? 'REEFER_YARD'
    : 'DRY_CY';

  const teuCount = Math.max(
    1,
    Number(shipment.teu_count) || Number(shipment.teuCount) || Math.ceil(weightKg / 25000)
  );
  const payloadPerTeu = Math.round(weightKg / teuCount);
  const tareWeightPerTeu = isPerishable ? 3080 : 2250;
  const verifiedGrossMass = payloadPerTeu + tareWeightPerTeu;
  const vgmCompliant = payloadPerTeu <= 25000;

  // Stage #1 State: Yard Block Routing & BOC NII X-Ray Portal Scan
  const [selectedYardZone, setSelectedYardZone] = useState(requiredYardZone);
  const isYardZoneCompliant = selectedYardZone === requiredYardZone;
  const yardConflictMessage = useMemo(() => {
    if (isYardZoneCompliant) return null;
    if (isHazardous) {
      return 'IMDG CLASS 3 INTERLOCK: Flammable/hazardous cargo cannot stage near 440V reefer outlets or general dry stacks. Select Hazmat Isolation Bay HZ-01.';
    }
    if (isPerishable) {
      return 'COLD-CHAIN INTERLOCK: Perishable produce requires 440V shore power (-4.2°C). Reassign to Reefer Yard Block R-02.';
    }
    return 'WMS EQUIPMENT INTERLOCK: Non-perishable dry/electronic freight cannot occupy scarce 440V reefer slots or IMDG bays. Select Dry Container Yard Block CY-04.';
  }, [isYardZoneCompliant, isHazardous, isPerishable]);

  const [xrayProgress, setXrayProgress] = useState(() =>
    completedSteps.includes(1) || activeStep > 1 ? 100 : 0
  );
  const [isScanningXray, setIsScanningXray] = useState(false);
  const [xrayCompleted, setXrayCompleted] = useState(() =>
    completedSteps.includes(1) || activeStep > 1
  );

  // Stage #2 State
  const [selectedEquipment] = useState(
    isPerishable ? 'REEFER_FORKLIFT' : 'REACH_STACKER'
  );
  const [isHeapTreeModalOpen, setIsHeapTreeModalOpen] = useState(false);

  // Stage #3 Multi-Slot Stowage Plan (Sorted strictly in Min-Heap Priority Order)
  const batchStowagePlan = useMemo(() => {
    const sortedLots = [...batchList]
      .map((item, idx) => {
        const { baseScore } = computeIndividualCargoScore(item);
        return { item, idx, baseScore };
      })
      .sort((a, b) => b.baseScore - a.baseScore);

    return sortedLots.map(({ item, idx, baseScore }, rankIdx) => {
      const itemCat = String(item.category || '').toLowerCase();
      const itemCargo = String(item.cargo || 'Standard Freight');
      const lotIsHaz =
        itemCat.includes('hazardous') ||
        itemCat.includes('fuel') ||
        itemCargo.toLowerCase().includes('kerosene');
      const lotIsPerish =
        !lotIsHaz &&
        (itemCat.includes('perishable') ||
          itemCargo.toLowerCase().includes('pineapple') ||
          itemCargo.toLowerCase().includes('banana'));

      const slot = lotIsPerish
        ? `BAY 04 • ROW 02 • TIER 8${2 + rankIdx}`
        : lotIsHaz
        ? `BAY 08 • ROW 01 • TIER 8${4 + rankIdx}`
        : `BAY 02 • ROW 02 • TIER 8${0 + rankIdx}`;

      const deckZone = lotIsPerish
        ? '440V Reefer Plug Deck (Amidships)'
        : lotIsHaz
        ? 'Aft Weather Deck • IMDG Class 3 Isolation'
        : 'Lower Hold • Center-of-Gravity Trim';

      return {
        shipId: item.id || `TRK-${item.rawId || idx + 1}`,
        cargo: itemCargo,
        category: item.category || 'Raw Materials — Standard',
        weightKg: Number(item.weightKg) || 15000,
        score: baseScore.toFixed(1),
        slot,
        deckZone
      };
    });
  }, [batchList]);

  // Stage #3 State
  const [selectedStowageSlot, setSelectedStowageSlot] = useState(
    batchStowagePlan[0]?.slot || 'BAY 04 • ROW 02 • TIER 82'
  );

  // Live Authoritative Binary Min-Heap & Dispatch Mode State ('HEAP' | 'FIFO')
  const [dispatchMode, setDispatchMode] = useState('HEAP');
  const [liveTerminalQueue, setLiveTerminalQueue] = useState({
    active_berth: null,
    heap_array: [],
    ranked_queue: []
  });

  const fetchLiveQueue = async (overrideMode) => {
    const modeToUse = overrideMode || dispatchMode;
    try {
      const res = await authFetch(
        `${API_BASE}/ticketing/terminal_queue?dispatch_mode=${modeToUse}`
      );
      if (res.ok) {
        const data = await res.json();
        if (data.dispatch_mode && !overrideMode) {
          setDispatchMode(data.dispatch_mode);
        }
        setLiveTerminalQueue({
          active_berth: data.active_berth || null,
          heap_array: data.heap_array || [],
          ranked_queue: data.ranked_queue || data.queue || []
        });
      }
    } catch (e) {
      console.error('Failed to sync PortFlow terminal queue:', e);
    }
  };

  const triggerQueueTick = async (overrideMode) => {
    const modeToUse = overrideMode || dispatchMode;
    try {
      await authFetch(
        `${API_BASE}/ticketing/terminal_queue/tick?dispatch_mode=${modeToUse}`,
        { method: 'POST' }
      );
    } catch (e) {
      console.error('Failed to tick terminal queue:', e);
    }
    await fetchLiveQueue(modeToUse);
  };

  const toggleDispatchMode = async () => {
    const nextMode = dispatchMode === 'HEAP' ? 'FIFO' : 'HEAP';
    setDispatchMode(nextMode);
    await triggerQueueTick(nextMode);
  };

  useEffect(() => {
    fetchLiveQueue();
    const poll = setInterval(() => fetchLiveQueue(), 3000);
    return () => clearInterval(poll);
  }, [activeStep, shipId, dispatchMode]);

  useEffect(() => {
    const ws = new WebSocket(buildWsUrl('/ws/simulation'));
    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (
          data.event === 'QUEUE_UPDATED' ||
          data.event === 'BERTH_GRANTED' ||
          data.event === 'HEAP_REORDERED'
        ) {
          fetchLiveQueue();
        }
      } catch (err) {}
    };
    return () => ws.close();
  }, [shipId]);

  // Batch-Aware Berth Recognition across active_berth.ship_ids and batchList
  const activeBerthShipIds = liveTerminalQueue.active_berth?.ship_ids || [];
  const isBerthedLoading = batchList.some(
    (item) =>
      item.status === 'Loading' ||
      item.id === liveTerminalQueue.active_berth?.ship_id ||
      `TRK-${item.rawId}` === liveTerminalQueue.active_berth?.ship_id ||
      activeBerthShipIds.includes(item.id) ||
      activeBerthShipIds.includes(`TRK-${item.rawId}`)
  );

  // Locate the highest-ranking queued entry for this specific batch
  const queuedEntry = liveTerminalQueue.ranked_queue.find((item) =>
    batchList.some((b) => b.id === item.ship_id || `TRK-${b.rawId}` === item.ship_id)
  );

  const isHoldingInQueue = !isBerthedLoading;
  const isBerthOccupiedByOtherDest =
    Boolean(liveTerminalQueue.active_berth) &&
    !isBerthedLoading &&
    queuedEntry?.berth_compatible === false;
  const canCoLoadActiveBerth =
    Boolean(liveTerminalQueue.active_berth) &&
    !isBerthedLoading &&
    queuedEntry?.berth_compatible === true;

  const [cutoffRemainingSec, setCutoffRemainingSec] = useState(
    isPerishable ? 120 : 300
  );
  const [isSkippingCutoff, setIsSkippingCutoff] = useState(false);

  useEffect(() => {
    if (queuedEntry && typeof queuedEntry.cutoff_remaining_sec === 'number') {
      setCutoffRemainingSec(queuedEntry.cutoff_remaining_sec);
    } else if (isBerthedLoading) {
      setCutoffRemainingSec(0);
    }
  }, [queuedEntry, isBerthedLoading]);

  useEffect(() => {
    if (!isHoldingInQueue) return;
    const timer = setInterval(() => {
      setCutoffRemainingSec((prev) => {
        if (prev <= 1) {
          triggerQueueTick(dispatchMode);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isHoldingInQueue, dispatchMode]);

  const handleSkipCutoff = async () => {
    if (isSkippingCutoff) return;
    setIsSkippingCutoff(true);
    try {
      const rawId = shipment.rawId || String(shipId).replace('TRK-', '');
      await authFetch(
        `${API_BASE}/ticketing/${rawId}/skip_cutoff?dispatch_mode=${dispatchMode}`,
        { method: 'POST' }
      );
      await fetchLiveQueue(dispatchMode);
    } catch (e) {
      console.error('Skip cut-off failed:', e);
    } finally {
      setIsSkippingCutoff(false);
    }
  };

  const formattedCutoff = `${Math.floor(cutoffRemainingSec / 60)
    .toString()
    .padStart(2, '0')}:${(cutoffRemainingSec % 60).toString().padStart(2, '0')}`;

  const isFinalizingRef = React.useRef(false);

  // Prevent saved activeStep=3 from bypassing Stage 2 while shipment is still holding in queue
  useEffect(() => {
    if (isFinalizingRef.current || isProcessing) return;
    if (activeStep === 3 && isHoldingInQueue) {
      setActiveStep(2);
      syncBatchStorage(2, undefined);
    }
  }, [activeStep, isHoldingInQueue, isProcessing]);

  const hsInfo = useMemo(() => resolveHsCode(cargoName, category), [cargoName, category]);

  // Build Binary Min-Heap Tree nodes (uses live heap_array when queued, or full batchList with individual scores after berth promotion)
  const displayHeapNodes = useMemo(() => {
    if (liveTerminalQueue.heap_array && liveTerminalQueue.heap_array.length > 0) {
      return liveTerminalQueue.heap_array;
    }
    const sortedBatch = [...batchList]
      .map((b, idx) => {
        const bId = b.id || `TRK-${b.rawId || idx + 1}`;
        const { baseScore } = computeIndividualCargoScore(b);
        return {
          ship_id: bId,
          raw_id: b.rawId || idx + 1,
          cargo_name: b.cargo || cargoName,
          category: b.category || category,
          score: bId === shipId && queuedEntry?.score != null ? queuedEntry.score : baseScore,
          wait_seconds: 0
        };
      })
      .sort((a, b) => b.score - a.score);

    return sortedBatch.map((node, idx) => ({
      ...node,
      heap_index: idx,
      rank: idx + 1
    }));
  }, [liveTerminalQueue.heap_array, batchList, shipId, cargoName, category, queuedEntry]);

  // Stage #2 Authoritative Weighted Min-Heap Priority Breakdown (Individual per-cargo scoring)
  const heapMetrics = useMemo(() => {
    const primaryCalc = computeIndividualCargoScore(primaryShipment);
    const weightedPerishability = queuedEntry?.breakdown?.perishability_pts ?? primaryCalc.perishPts;
    const weightedWaitTime = queuedEntry?.breakdown?.wait_pts ?? 0.0;
    const weightedDemurrage = queuedEntry?.breakdown?.demurrage_pts ?? primaryCalc.demurragePts;
    const totalScore = queuedEntry?.score ?? Number(
      (weightedPerishability + weightedWaitTime + weightedDemurrage).toFixed(2)
    );

    const queueList = liveTerminalQueue.ranked_queue.length > 0
      ? liveTerminalQueue.ranked_queue.map((item) => ({
          rank:
            dispatchMode === 'FIFO'
              ? item.rank === 1
                ? 'FIFO #1 [HEAD]'
                : `FIFO #${item.rank}`
              : item.rank === 1
              ? 'RANK #1 [ROOT]'
              : `RANK #${item.rank} [NODE ${item.heap_index}]`,
          id: item.ship_id,
          cargo: item.cargo_name,
          destination: item.destination,
          score: Number(item.score).toFixed(1),
          waitSec: Math.floor(item.wait_seconds || 0),
          isCurrent: batchList.some(
            (b) => b.id === item.ship_id || `TRK-${b.rawId}` === item.ship_id
          ),
          isRoot: item.rank === 1
        }))
      : [...batchList]
          .map((b, idx) => {
            const bId = b.id || `TRK-${b.rawId || idx + 1}`;
            const { baseScore } = computeIndividualCargoScore(b);
            return {
              id: bId,
              cargo: b.cargo || cargoName,
              destination: b.destination || destination,
              numericScore: baseScore,
              score: baseScore.toFixed(1),
              waitSec: 0,
              isCurrent: true
            };
          })
          .sort((a, b) => b.numericScore - a.numericScore)
          .map((item, idx) => ({
            ...item,
            rank: idx === 0 ? 'BERTH 02 [POPPED ROOT]' : `BERTH 02 [CO-LOAD #${idx + 1}]`,
            isRoot: idx === 0
          }));

    return {
      weightedPerishability,
      weightedWaitTime,
      weightedDemurrage,
      totalScore,
      queueList
    };
  }, [
    primaryShipment,
    cargoName,
    destination,
    batchList,
    dispatchMode,
    queuedEntry,
    liveTerminalQueue.ranked_queue
  ]);

  // Step Progression Handlers (synced across all lots in the active batch)
  const completeStep = (stepNumber, nextStepNumber) => {
    setIsProcessing(true);
    setTimeout(() => {
      setIsProcessing(false);
      const nextDone = completedSteps.includes(stepNumber)
        ? completedSteps
        : [...completedSteps, stepNumber];
      setCompletedSteps(nextDone);

      if (nextStepNumber) {
        setActiveStep(nextStepNumber);
        syncBatchStorage(nextStepNumber, nextDone);
      } else {
        syncBatchStorage(undefined, nextDone);
      }
    }, 280);
  };

  const triggerXrayInspection = () => {
    if (isScanningXray || xrayCompleted) return;
    setIsScanningXray(true);
    setXrayProgress(0);
  };

  useEffect(() => {
    if (!isScanningXray) return;
    const timer = setInterval(() => {
      setXrayProgress((prev) => {
        if (prev >= 100) {
          clearInterval(timer);
          setIsScanningXray(false);
          setXrayCompleted(true);
          return 100;
        }
        return prev + 5;
      });
    }, 35);
    return () => clearInterval(timer);
  }, [isScanningXray]);

  const handleFinalApproval = (launch3D = true) => {
    if (isFinalizingRef.current || isHoldingInQueue || !isBerthedLoading) return;
    isFinalizingRef.current = true;
    setIsProcessing(true);
    const nextDone = completedSteps.includes(3) ? completedSteps : [...completedSteps, 3];
    setCompletedSteps(nextDone);
    syncBatchStorage(3, nextDone);
    const assignedSlots = batchStowagePlan.map((entry, idx) =>
      idx === 0 ? selectedStowageSlot : entry.slot
    );
    setTimeout(() => {
      setIsProcessing(false);
      if (onComplete) {
        onComplete({
          success: true,
          finalHealth: 100,
          launch3D,
          stage: launch3D ? 'QUAYSIDE_CRANE_LOADING' : 'SAIL_2D_ONLY',
          shipmentBatch: batchList,
          stowageSlots: assignedSlots,
          stowageSlot: assignedSlots[0],
          yardZone: selectedYardZone,
          equipment: selectedEquipment
        });
      }
    }, 100);
  };

  const activeTourConfig = tourStep > 0 ? TOUR_STEPS[tourStep - 1] : null;

  return (
    <div className="pf-modal-overlay">
      <div className={`pf-modal-shell ${tourStep > 0 ? 'pf-tour-mode' : ''}`}>
        {/* LEFT COLUMN (32%): LIVE 3D BOC X-RAY & GATE DIGITAL TWIN */}
        <div className="pf-3d-stage">
          <PortClearance3D
            activeStep={activeStep}
            xrayProgress={xrayProgress}
            cargoName={cargoName}
            category={category}
            teuCount={teuCount}
          />
        </div>

        {/* RIGHT COLUMN (68%): PCS / TOS 5-TICKET WORKBENCH */}
        <div className="pf-console-stage">
        {/* INTERACTIVE SPOTLIGHT WALKTHROUGH BACKDROP & TOOLTIP */}
        {tourStep > 0 && activeTourConfig && (
          <>
            <div
              className="pf-tour-backdrop"
              onClick={() => setTourStep(0)}
              aria-label="Dismiss Walkthrough"
            />
            <div
              className={`pf-tour-tooltip ${activeTourConfig.position}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="pf-tour-tooltip-top">
                <span className="pf-tour-step-pill pf-mono">
                  STEP {activeTourConfig.step} OF 4 // WALKTHROUGH
                </span>
                <button
                  type="button"
                  className="pf-tour-skip-btn pf-mono"
                  onClick={() => setTourStep(0)}
                >
                  [✕ Skip Tour]
                </button>
              </div>
              <h4 className="pf-tour-tooltip-title">{activeTourConfig.title}</h4>
              <p className="pf-tour-tooltip-desc">{activeTourConfig.explanation}</p>
              <div className="pf-tour-tooltip-actions">
                <div className="pf-tour-dots">
                  {TOUR_STEPS.map((s) => (
                    <span
                      key={s.step}
                      className={`pf-tour-dot ${tourStep === s.step ? 'is-active' : ''}`}
                      onClick={() => setTourStep(s.step)}
                    />
                  ))}
                </div>
                <div className="pf-tour-nav-btns">
                  <button
                    type="button"
                    className="pf-tour-nav-btn pf-mono"
                    disabled={tourStep === 1}
                    onClick={() => setTourStep((prev) => Math.max(1, prev - 1))}
                  >
                    [← Prev]
                  </button>
                  {tourStep < 4 ? (
                    <button
                      type="button"
                      className="pf-tour-nav-btn pf-tour-nav-primary pf-mono"
                      onClick={() => setTourStep((prev) => Math.min(4, prev + 1))}
                    >
                      [Next →]
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="pf-tour-nav-btn pf-tour-nav-finish pf-mono"
                      onClick={() => setTourStep(0)}
                    >
                      [✓ Finish Tour]
                    </button>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* INSTITUTIONAL TOP HEADER (Locked flex-shrink: 0) */}
        <header className={`pf-header ${tourStep === 1 ? 'pf-spotlight-active' : ''}`}>
          <div className="pf-header-brand">
            <div className="pf-status-indicator" style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <span className="pf-status-dot" />
                <span className="pf-status-label">
                  PORT COMMUNITY SYSTEM // TERMINAL OPERATING SYSTEM
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className={`pf-walkthrough-btn pf-mono ${tourStep > 0 ? 'is-active' : ''}`}
                  onClick={() => setTourStep(tourStep > 0 ? 0 : 1)}
                >
                  (?) WALKTHROUGH
                </button>
                {onClose && (
                  <button type="button" className="pf-hold-btn pf-mono" onClick={onClose}>
                    [✕ HOLD AT GATE]
                  </button>
                )}
              </div>
            </div>
            <h1>Davao International Container Terminal / Quayside Clearance</h1>
          </div>

          <div className="pf-header-controls">
            <div className="pf-manifest-strip">
              <div className="pf-strip-item">
                <span className="pf-strip-label">
                  {isConsolidatedBatch ? 'CONSOLIDATED BATCH' : 'ORDER'}
                </span>
                <span className="pf-strip-val pf-mono">
                  {isConsolidatedBatch
                    ? `${destination.toUpperCase()} (${batchList.length} LOTS)`
                    : shipId}
                </span>
              </div>
              <div className="pf-strip-divider" />
              <div className="pf-strip-item">
                <span className="pf-strip-label">COMMODITY</span>
                <span className="pf-strip-val">
                  {cargoName}
                  {isConsolidatedBatch ? ` (+${batchList.length - 1} More)` : ''}
                </span>
              </div>
              <div className="pf-strip-divider" />
              <div className="pf-strip-item">
                <span className="pf-strip-label">INCOTERM</span>
                <span className="pf-strip-val pf-mono pf-amber">{incoterm} 2020</span>
              </div>
              <div className="pf-strip-divider" />
              <div className="pf-strip-item">
                <span className="pf-strip-label">DESTINATION</span>
                <span className="pf-strip-val pf-mono pf-emerald">
                  {destination.toUpperCase()}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* 3-STAGE OPERATIONAL STEPPER (Locked flex-shrink: 0) */}
        <nav
          className={`pf-stepper ${tourStep === 2 ? 'pf-spotlight-active' : ''}`}
          aria-label="Clearance Stages"
        >
          {TICKETS.map((t) => {
            const isStage3Locked = t.id === 3 && isHoldingInQueue;
            const isDone = completedSteps.includes(t.id) && !isStage3Locked;
            const isCurrent = activeStep === t.id;
            const isUnlocked =
              (isDone || t.id === 1 || completedSteps.includes(t.id - 1)) && !isStage3Locked;

            return (
              <button
                key={t.id}
                type="button"
                disabled={!isUnlocked || isStage3Locked}
                className={`pf-step-item ${isCurrent ? 'is-active' : ''} ${
                  isDone ? 'is-completed' : ''
                } ${isStage3Locked ? 'is-locked' : ''}`}
                onClick={() => {
                  if (isUnlocked && !isStage3Locked) {
                    setActiveStep(t.id);
                    syncBatchStorage(t.id, undefined);
                  }
                }}
              >
                <div className="pf-step-meta">
                  <span className="pf-step-code pf-mono">{t.code}</span>
                  <span className="pf-step-badge pf-mono">
                    {isStage3Locked ? (
                      'LOCKED'
                    ) : isDone ? (
                      <>
                        <CheckIcon /> CLEARED
                      </>
                    ) : isCurrent ? (
                      'ACTIVE'
                    ) : (
                      'PENDING'
                    )}
                  </span>
                </div>
                <div className="pf-step-name">{t.title}</div>
                <div className="pf-step-sub">{t.subLabel}</div>
              </button>
            );
          })}
        </nav>

        {/* WORKSPACE BODY (Zero-Scroll Flex Container) */}
        <main className="pf-workspace">
          {/* =========================================================
              STAGE #1: GATE-IN VGM, EDI SYNC & BOC X-RAY PRE-CLEARANCE
             ========================================================= */}
          {activeStep === 1 && (
            <section className="pf-stage">
              <div className="pf-stage-bar">
                <div className="pf-stage-title-group">
                  <span className="pf-stage-kicker pf-mono">
                    STAGE-01 // TMS GATE-IN, PCS EDI &amp; BOC NII X-RAY
                  </span>
                  <h2>Gate VGM, Customs EDI &amp; Non-Intrusive X-Ray Scan</h2>
                </div>
                <div
                  className={`pf-pill pf-mono ${
                    xrayCompleted && vgmCompliant ? 'pf-pill-emerald' : 'pf-pill-amber'
                  }`}
                >
                  <ScanIcon />{' '}
                  {xrayCompleted
                    ? 'GATE & X-RAY CLEARED (100%)'
                    : isScanningXray
                    ? `SCANNING (${xrayProgress}%)`
                    : 'X-RAY SCAN REQUIRED'}
                </div>
              </div>

              <div
                className={`pf-columns ${
                  tourStep === 3 ? 'pf-spotlight-active' : ''
                }`}
              >
                {/* Left Card: Unified VGM, EDI & Radiographic X-Ray Bay */}
                <div className="pf-panel">
                  <div className="pf-panel-header">
                    <span className="pf-panel-title">
                      BOC Radiographic Bay &amp; SOLAS VGM Readout
                    </span>
                    <span className="pf-panel-tag pf-mono">HS {hsInfo.code}</span>
                  </div>

                  <div className="pf-xray-bay">
                    {isScanningXray && <div className="pf-xray-sweep-beam" />}
                    <div className="pf-xray-silhouette">
                      <div className="pf-xray-top-meta pf-mono">
                        <span>
                          {isConsolidatedBatch
                            ? `${batchList.length} LOTS • ${totalBatchWeightKg.toLocaleString()} KG`
                            : `${teuCount}x20' ${isPerishable ? 'REEFER' : 'DRY'} • VGM ${verifiedGrossMass.toLocaleString()} KG`}
                        </span>
                        <span>PCS EDI: GREEN LANE</span>
                      </div>

                      <div className="pf-xray-cargo-grid">
                        {[1, 2, 3, 4, 5, 6].map((bayIdx) => {
                          const isBayCleared = xrayProgress >= bayIdx * 16;
                          return (
                            <div
                              key={bayIdx}
                              className={`pf-xray-cell ${isBayCleared ? 'is-cleared' : ''}`}
                            >
                              <span className="pf-mono">BAY 0{bayIdx}</span>
                              <small className="pf-mono">
                                {isBayCleared ? 'DENSITY OK' : 'UNSCANNED'}
                              </small>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="pf-progress-track">
                    <div
                      className="pf-progress-bar"
                      style={{ width: `${xrayProgress}%` }}
                    />
                  </div>

                  <div className="pf-xray-controls">
                    <button
                      type="button"
                      className="pf-secondary-btn pf-mono"
                      disabled={isScanningXray || xrayCompleted}
                      onClick={triggerXrayInspection}
                    >
                      {xrayCompleted
                        ? '[✓ BOC NII X-RAY & VGM VERIFIED]'
                        : isScanningXray
                        ? `EXECUTING 3D X-RAY SWEEP (${xrayProgress}%)...`
                        : '[EXECUTE 3D X-RAY PORTAL SCAN]'}
                    </button>
                  </div>
                </div>

                {/* Right Card: Terminal Yard Block Routing with Category Interlock */}
                <div className="pf-panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div className="pf-panel-header">
                      <span className="pf-panel-title">Terminal Yard Staging Block</span>
                      <span
                        className={`pf-panel-tag pf-mono ${
                          isYardZoneCompliant ? 'pf-emerald' : 'pf-crimson'
                        }`}
                      >
                        {isYardZoneCompliant ? 'BLOCK VERIFIED' : 'ROUTING CONFLICT'}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        gap: '8px',
                        marginTop: '6px'
                      }}
                    >
                      {[
                        {
                          id: 'REEFER_YARD',
                          title: 'Reefer Block R-02',
                          desc: '440V shore power (-4.2°C) for perishables.'
                        },
                        {
                          id: 'DRY_CY',
                          title: 'Dry Yard CY-04',
                          desc: 'Ambient RTG stack for dry & electronics.'
                        },
                        {
                          id: 'HAZMAT_BAY',
                          title: 'Hazmat Isolation Bay HZ-01',
                          desc: 'Bunded IMDG Class 3 fire-suppression isolation zone for fuels & chemicals.',
                          fullSpan: true
                        }
                      ].map((zone) => {
                        const isSelected = selectedYardZone === zone.id;
                        const isRec = requiredYardZone === zone.id;
                        const isConflict = isSelected && !isYardZoneCompliant;
                        return (
                          <label
                            key={zone.id}
                            className={`pf-radio-card ${isSelected ? 'is-selected' : ''}`}
                            style={{
                              gridColumn: zone.fullSpan ? '1 / -1' : 'auto',
                              padding: '8px 10px',
                              margin: 0,
                              borderColor: isConflict
                                ? 'rgba(239, 68, 68, 0.85)'
                                : isRec
                                ? 'rgba(16, 185, 129, 0.65)'
                                : undefined,
                              background: isConflict
                                ? 'rgba(239, 68, 68, 0.12)'
                                : isRec && isSelected
                                ? 'rgba(16, 185, 129, 0.10)'
                                : undefined
                            }}
                            onClick={() => setSelectedYardZone(zone.id)}
                          >
                            <div className="pf-radio-top" style={{ gap: '6px', flexWrap: 'wrap' }}>
                              <div className="pf-radio-title-row">
                                <span
                                  className="pf-radio-indicator"
                                  style={isConflict ? { borderColor: '#ef4444', background: '#ef4444' } : undefined}
                                />
                                <strong style={{ fontSize: '11.5px' }}>{zone.title}</strong>
                              </div>
                              {isRec && (
                                <span className="pf-badge-recommended pf-mono" style={{ fontSize: '9px', padding: '1px 5px' }}>
                                  [RECOMMENDED]
                                </span>
                              )}
                            </div>
                            <p style={{ margin: '4px 0 0', fontSize: '10.5px', lineHeight: 1.35 }}>
                              {zone.desc}
                            </p>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {yardConflictMessage && (
                    <div
                      className="pf-mono"
                      style={{
                        marginTop: '8px',
                        padding: '6px 9px',
                        borderRadius: '6px',
                        background: 'rgba(239, 68, 68, 0.14)',
                        border: '1px solid rgba(239, 68, 68, 0.5)',
                        color: '#fca5a5',
                        fontSize: '10px',
                        lineHeight: 1.35
                      }}
                    >
                      &#9888; {yardConflictMessage}
                    </div>
                  )}
                </div>
              </div>

              <footer className="pf-footer">
                <div className="pf-footer-meta">
                  <span className="pf-mono">PCS / BOC INTERLOCK:</span>{' '}
                  {isYardZoneCompliant
                    ? `SOLAS VGM, eB/L EDI, and NII X-Ray verified for ${destination.toUpperCase()}.`
                    : 'Resolve WMS Yard Block routing conflict above before entering TOS Priority Queue.'}
                </div>
                <button
                  type="button"
                  className={`pf-action-btn ${
                    tourStep === 4 ? 'pf-spotlight-active' : ''
                  }`}
                  style={
                    !isYardZoneCompliant && xrayCompleted
                      ? {
                          background: 'rgba(239, 68, 68, 0.18)',
                          border: '1px solid rgba(239, 68, 68, 0.55)',
                          color: '#fca5a5',
                          cursor: 'not-allowed'
                        }
                      : undefined
                  }
                  disabled={!xrayCompleted || !isYardZoneCompliant || isProcessing}
                  onClick={() => {
                    if (!isYardZoneCompliant) return;
                    completeStep(1, 2);
                  }}
                >
                  {!xrayCompleted
                    ? '[RUN 3D X-RAY SCAN TO UNLOCK]'
                    : !isYardZoneCompliant
                    ? '[CANNOT CLEAR GATE: ROUTING ERROR]'
                    : '[CLEAR GATE & ENTER TOS PRIORITY QUEUE →]'}
                </button>
              </footer>
            </section>
          )}

          {/* =========================================================
              STAGE #2: TOS YARD QUEUE & MIN-HEAP PRIORITY
             ========================================================= */}
          {activeStep === 2 && (
            <section className="pf-stage">
              <div className="pf-stage-bar">
                <div className="pf-stage-title-group">
                  <span className="pf-stage-kicker pf-mono">
                    STAGE-02 // WMS &amp; TOS ALGORITHMIC DISPATCH
                  </span>
                  <h2>Yard Handling Equipment &amp; Binary Min-Heap Priority Queue</h2>
                </div>
              </div>

              <div
                className={`pf-columns ${
                  tourStep === 3 ? 'pf-spotlight-active' : ''
                }`}
              >
                {/* Left Card: Ranked Queue */}
                <div className="pf-panel">
                  <div className="pf-panel-header">
                    <span className="pf-panel-title">Active Batch Inventory Manifest</span>
                    <button
                      type="button"
                      className={`pf-dispatch-mode-btn pf-mono ${
                        dispatchMode === 'FIFO' ? 'is-fifo' : 'is-heap'
                      }`}
                      onClick={toggleDispatchMode}
                      title="Toggle between Binary Min-Heap Priority and Traditional FIFO Arrival Order"
                    >
                      {dispatchMode === 'FIFO' ? (
                        <><SettingsIcon /> DISPATCH MODE: FIFO</>
                      ) : (
                        <><SettingsIcon /> DISPATCH MODE: MIN-HEAP</>
                      )}
                    </button>
                  </div>
                  <p className="pf-panel-description">
                    Current multi-cargo shipment manifest grouped for <strong>{destination.toUpperCase()}</strong> block stowage:
                  </p>

                  <div className="pf-heap-list">
                    {heapMetrics.queueList.slice(0, 3).map((item) => (
                      <div
                        key={item.id}
                        className={`pf-heap-item ${item.isRoot ? 'is-root' : ''} ${
                          item.isCurrent ? 'is-current-ship' : ''
                        }`}
                      >
                        <div className="pf-heap-left">
                          <span className="pf-heap-rank pf-mono">{item.rank}</span>
                          <span className="pf-heap-desc">
                            <strong className="pf-mono">{item.id}</strong> &bull; {item.cargo}
                          </span>
                        </div>
                        <span className="pf-heap-score pf-mono">
                          {item.score} PTS {item.waitSec > 0 ? `(${item.waitSec}s)` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right Card: Live Binary Min-Heap Tree Visualizer */}
                <div className="pf-panel">
                  <div className="pf-panel-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
                    <span className="pf-panel-title">
                      {dispatchMode === 'FIFO'
                        ? 'Traditional Yard Queue (Manual FIFO)'
                        : 'Authoritative Binary Min-Heap Tree'}
                    </span>
                  </div>

                  {isHoldingInQueue && (
                    <div className="pf-action-strip">
                      <div className="pf-action-strip-text pf-mono">
                        <span className="pf-action-strip-label">
                          {isBerthOccupiedByOtherDest
                            ? `BERTH 02 BUSY (${liveTerminalQueue.active_berth.destination.toUpperCase()} VESSEL)`
                            : `CONSOLIDATION CUT-OFF (${isPerishable ? '2M REEFER' : '5M DRY'})`}
                        </span>
                        <strong className="pf-action-strip-timer pf-amber">
                          {formattedCutoff} • RANK #{queuedEntry?.rank || 1}{' '}
                          {(queuedEntry?.rank || 1) === 1
                            ? dispatchMode === 'FIFO'
                              ? '[HEAD]'
                              : '[ROOT]'
                            : ''}
                        </strong>
                      </div>
                      <button
                        type="button"
                        className="pf-action-strip-btn pf-mono"
                        disabled={isSkippingCutoff || isBerthOccupiedByOtherDest}
                        onClick={handleSkipCutoff}
                      >
                        {isSkippingCutoff ? (
                          'PROMOTING...'
                        ) : isBerthOccupiedByOtherDest ? (
                          '[BERTH BUSY • AWAITING SAIL]'
                        ) : canCoLoadActiveBerth ? (
                          <>
                            <FastForwardIcon /> CO-LOAD INTO BERTH 02 ({liveTerminalQueue.active_berth.batch_count}/3)
                          </>
                        ) : (
                          <>
                            <FastForwardIcon /> SKIP CUT-OFF &amp; DISPATCH ROOT
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  <div className="pf-formula-caption pf-mono">
                    Priority Score = (Perishability &times; 0.5) + (Wait Mins &times; 0.3) + (Demurrage &times; 0.2)
                  </div>

                  <div className="pf-metric-cards">
                    <div className="pf-metric-box">
                      <span className="pf-metric-label">Perishability (&times;0.5)</span>
                      <strong className="pf-metric-val pf-mono pf-cyan">
                        {heapMetrics.weightedPerishability} pts
                      </strong>
                    </div>
                    <div className="pf-metric-box">
                      <span className="pf-metric-label">Wait Aging (&times;0.3)</span>
                      <strong className="pf-metric-val pf-mono">
                        +{heapMetrics.weightedWaitTime} pts
                      </strong>
                    </div>
                    <div className="pf-metric-box">
                      <span className="pf-metric-label">Demurrage (&times;0.2)</span>
                      <strong className="pf-metric-val pf-mono pf-amber">
                        {heapMetrics.weightedDemurrage} pts
                      </strong>
                    </div>
                  </div>

                  {/* Min-Heap Tree / FIFO Visualizer Modal Trigger Button */}
                  <button 
                    type="button" 
                    className="pf-secondary-btn pf-mono" 
                    style={{ marginTop: '4px' }}
                    onClick={() => setIsHeapTreeModalOpen(true)}
                  >
                    [ <EyeIcon /> {dispatchMode === 'FIFO' ? 'VIEW FIFO ARRIVAL QUEUE DIAGRAM' : 'VIEW MIN-HEAP TREE DIAGRAM'} ]
                  </button>
                </div>
              </div>

              <footer className="pf-footer">
                <div className="pf-footer-meta">
                  <span className="pf-mono">QUEUE DISPATCH:</span>{' '}
                  {isHoldingInQueue
                    ? liveTerminalQueue.active_berth
                      ? `Consignment ${shipId} staged at Export Processing Zone (Rank #${
                          queuedEntry?.rank || 1
                        }) while ${liveTerminalQueue.active_berth.ship_id} (${
                          liveTerminalQueue.active_berth.destination
                        }) occupies Berth 02.`
                      : `Consignment ${shipId} ranked #${
                          queuedEntry?.rank || 1
                        } [${dispatchMode === 'FIFO' ? 'HEAD' : 'ROOT'}] in Export Zone — Cut-off window (${formattedCutoff}) active.`
                    : `Consignment ${shipId} popped onto Berth 02 West (${destination.toUpperCase()}).`}
                </div>
                <button
                  type="button"
                  className={`pf-action-btn ${isHoldingInQueue ? 'is-queued' : 'pf-action-btn-emerald'} ${
                    tourStep === 4 ? 'pf-spotlight-active' : ''
                  }`}
                  disabled={isProcessing || isHoldingInQueue}
                  onClick={() => {
                    if (isHoldingInQueue) return;
                    completeStep(2, 3);
                  }}
                >
                  {isHoldingInQueue
                    ? isBerthOccupiedByOtherDest
                      ? `[BERTH 02 BUSY • ${liveTerminalQueue.active_berth.destination.toUpperCase()} LOADING]`
                      : `[HOLDING IN EXPORT ZONE • RANK #${queuedEntry?.rank || 1} — CUT-OFF ${formattedCutoff}]`
                    : isProcessing
                    ? 'DISPATCHING EQUIPMENT...'
                    : '[PROCEED TO BERTH & STOWAGE PLAN (STAGE-03) →]'}
                </button>
              </footer>

              {/* Min-Heap Tree / FIFO Modal Overlay */}
              {isHeapTreeModalOpen && (
                <div className="pf-tree-modal-backdrop" onClick={() => setIsHeapTreeModalOpen(false)}>
                  <div className="pf-tree-modal-content" onClick={e => e.stopPropagation()}>
                    <div className="pf-tree-modal-header">
                      <h3 className="pf-mono">
                        {dispatchMode === 'FIFO'
                          ? 'LIVE FIFO ARRIVAL QUEUE VISUALIZER'
                          : 'LIVE BINARY MIN-HEAP VISUALIZER'}
                      </h3>
                      <button 
                        type="button" 
                        className="pf-tour-skip-btn pf-mono" 
                        onClick={() => setIsHeapTreeModalOpen(false)}
                      >
                        [✕ CLOSE]
                      </button>
                    </div>
                    <div className="pf-heap-tree-box">
                      {dispatchMode === 'FIFO' ? (
                        <div className="pf-heap-list">
                          {heapMetrics.queueList.slice(0, 3).map((item, idx) => (
                            <div
                              key={item.id}
                              className={`pf-heap-item ${idx === 0 ? 'is-root' : ''} ${
                                item.isCurrent ? 'is-current-ship' : ''
                              }`}
                            >
                              <div className="pf-heap-left">
                                <span className="pf-heap-rank pf-mono">
                                  {idx === 0 ? '[0] HEAD (FIRST-IN)' : `[${idx}] NEXT`}
                                </span>
                                <span className="pf-heap-desc">
                                  <strong className="pf-mono">{item.id}</strong> &bull; {item.cargo} ({item.destination})
                                </span>
                              </div>
                              <span className="pf-heap-score pf-mono">
                                WAIT: {item.waitSec}s &bull; {item.score} PTS
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="pf-tree-diagram">
                          <svg className="pf-tree-svg" viewBox="0 0 400 78" preserveAspectRatio="none">
                            {displayHeapNodes[1] && (
                              <line x1="200" y1="24" x2="105" y2="54" className="pf-tree-edge" />
                            )}
                            {displayHeapNodes[2] && (
                              <line x1="200" y1="24" x2="295" y2="54" className="pf-tree-edge" />
                            )}
                          </svg>
                          <div className="pf-tree-level pf-tree-level-0">
                            {displayHeapNodes[0] && (
                              <div
                                className={`pf-tree-node is-root ${
                                  batchStorageIds.includes(displayHeapNodes[0].ship_id) ? 'is-mine' : ''
                                }`}
                              >
                                <span className="pf-node-idx pf-mono">
                                  {isBerthedLoading && batchStorageIds.includes(displayHeapNodes[0].ship_id)
                                    ? '[0] ROOT • BERTH 02 LOCK'
                                    : '[0] ROOT'}
                                </span>
                                <strong className="pf-mono">{displayHeapNodes[0].ship_id}</strong>
                                <span className="pf-node-key pf-mono">
                                  key: -{Number(displayHeapNodes[0].score).toFixed(1)} ({Number(displayHeapNodes[0].score).toFixed(1)} PTS)
                                </span>
                              </div>
                            )}
                          </div>
                          {(displayHeapNodes[1] || displayHeapNodes[2]) && (
                            <div className="pf-tree-level pf-tree-level-1">
                              {displayHeapNodes[1] ? (
                                <div
                                  className={`pf-tree-node ${
                                    batchStorageIds.includes(displayHeapNodes[1].ship_id) ? 'is-mine' : ''
                                  }`}
                                >
                                  <span className="pf-node-idx pf-mono">[1] L-CHILD</span>
                                  <strong className="pf-mono">{displayHeapNodes[1].ship_id}</strong>
                                  <span className="pf-node-key pf-mono">
                                    -{Number(displayHeapNodes[1].score).toFixed(1)} ({Number(displayHeapNodes[1].score).toFixed(1)} PTS)
                                  </span>
                                </div>
                              ) : (
                                <div className="pf-tree-node-spacer" />
                              )}
                              {displayHeapNodes[2] ? (
                                <div
                                  className={`pf-tree-node ${
                                    batchStorageIds.includes(displayHeapNodes[2].ship_id) ? 'is-mine' : ''
                                  }`}
                                >
                                  <span className="pf-node-idx pf-mono">[2] R-CHILD</span>
                                  <strong className="pf-mono">{displayHeapNodes[2].ship_id}</strong>
                                  <span className="pf-node-key pf-mono">
                                    -{Number(displayHeapNodes[2].score).toFixed(1)} ({Number(displayHeapNodes[2].score).toFixed(1)} PTS)
                                  </span>
                                </div>
                              ) : (
                                <div className="pf-tree-node-spacer" />
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* =========================================================
              STAGE #3: BERTH ALLOCATION & STOWAGE PLAN
             ========================================================= */}
          {activeStep === 3 && (
            <section className="pf-stage">
              <div className="pf-stage-bar">
                <div className="pf-stage-title-group">
                  <span className="pf-stage-kicker pf-mono">
                    STAGE-03 // PMS BERTH &amp; VESSEL STOWAGE
                  </span>
                  <h2>Berth Confirmation &amp; Bay-Row-Tier Vessel Stowage Plan</h2>
                </div>
                <div className="pf-pill pf-pill-emerald pf-mono">
                  <AnchorIcon /> OUTBOUND MANIFEST READY
                </div>
              </div>

              <div
                className={`pf-columns ${
                  tourStep === 3 ? 'pf-spotlight-active' : ''
                }`}
              >
                {/* Left Card: Mooring Berth Confirmation */}
                <div className="pf-panel">
                  <div className="pf-panel-header">
                    <span className="pf-panel-title">
                      Mooring Berth &amp; Quayside Crane Allocation
                    </span>
                    <span className="pf-panel-tag pf-mono">BERTH 02 WEST</span>
                  </div>

                  <div className="pf-table">
                    <div className="pf-table-row">
                      <span className="pf-table-label">Assigned Mooring Berth</span>
                      <span className="pf-table-val pf-mono">Berth 02, Quayside West</span>
                    </div>
                    <div className="pf-table-row">
                      <span className="pf-table-label">Berthed Feeder Vessel</span>
                      <span className="pf-table-val pf-mono pf-cyan">
                        MV WHARF-ALPHA (IMO 9842110)
                      </span>
                    </div>
                    <div className="pf-table-row">
                      <span className="pf-table-label">Quayside Gantry Crane</span>
                      <span className="pf-table-val pf-mono">STS Gantry Crane #03</span>
                    </div>
                    <div className="pf-table-row">
                      <span className="pf-table-label">Port of Discharge (POD)</span>
                      <span className="pf-table-val pf-mono pf-emerald">
                        {destination.toUpperCase()}
                      </span>
                    </div>
                    <div className="pf-table-row">
                      <span className="pf-table-label">Vessel Stability &amp; Trim</span>
                      <span className="pf-table-val pf-mono pf-emerald">
                        VERIFIED (GM +1.85m OPTIMAL)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Card: Multi-Slot Bay-Row-Tier Vessel Stowage Plan (Heap Priority Ordered) */}
                <div className="pf-panel" style={{ overflowY: 'auto' }}>
                  <div className="pf-panel-header">
                    <span className="pf-panel-title">
                      Bay-Row-Tier Vessel Stowage Plan ({batchStowagePlan.length} Lift{batchStowagePlan.length > 1 ? 's' : ''})
                    </span>
                    <span className="pf-panel-tag pf-mono">
                      TOTAL {totalBatchWeightKg.toLocaleString()} KG
                    </span>
                  </div>
                  <div className="pf-heap-list" style={{ marginTop: '4px', gap: '6px' }}>
                    {batchStowagePlan.map((entry, idx) => (
                      <div
                        key={entry.shipId}
                        className={`pf-heap-item ${idx === 0 ? 'is-root' : 'is-current-ship'}`}
                        style={{
                          flexDirection: 'column',
                          alignItems: 'stretch',
                          gap: '3px',
                          padding: '7px 10px'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                          <strong
                            className="pf-mono"
                            style={{
                              fontSize: '10.5px',
                              color: '#f8fafc',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            LIFT #{idx + 1} ({entry.shipId}) &rarr; {entry.slot}
                          </strong>
                          <span
                            className="pf-badge-recommended pf-mono"
                            style={{ whiteSpace: 'nowrap', fontSize: '9.5px', padding: '1px 6px', flexShrink: 0 }}
                          >
                            {idx === 0 ? `ROOT #1 • ${entry.score} PTS` : `LIFT #${idx + 1} • ${entry.score} PTS`}
                          </span>
                        </div>
                        <div style={{ fontSize: '11px', color: '#cbd5e1', lineHeight: 1.3 }}>
                          <strong>{entry.cargo}</strong> ({entry.weightKg.toLocaleString()} kg) &bull;{' '}
                          <span style={{ color: '#38bdf8' }}>{entry.deckZone}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <footer className="pf-footer" style={{ gap: '10px', flexWrap: 'wrap' }}>
                <div className="pf-footer-meta">
                  <span className="pf-mono">PORT AUTHORITY CLEARANCE:</span> All 3 PCS/TOS stages verified. Choose 2D dispatch or 3D crane ops.
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="pf-secondary-btn pf-mono"
                    style={{
                      padding: '10px 14px',
                      borderColor: 'rgba(56, 189, 248, 0.55)',
                      color: '#38bdf8',
                      background: 'rgba(56, 189, 248, 0.12)',
                      whiteSpace: 'nowrap'
                    }}
                    disabled={isProcessing}
                    onClick={() => handleFinalApproval(false)}
                  >
                    {isProcessing ? 'DISPATCHING...' : '[✓ APPROVE & SAIL (2D MAP)]'}
                  </button>
                  <button
                    type="button"
                    className={`pf-action-btn pf-action-btn-emerald ${
                      tourStep === 4 ? 'pf-spotlight-active' : ''
                    }`}
                    disabled={isProcessing}
                    onClick={() => handleFinalApproval(true)}
                  >
                    {isProcessing
                      ? 'AUTHORIZING CRANE HOIST...'
                      : '[LAUNCH 3D CRANE LOADING →]'}
                  </button>
                </div>
              </footer>
            </section>
          )}
        </main>
        </div>
      </div>
    </div>
  );
};

export default PortFlowModal;