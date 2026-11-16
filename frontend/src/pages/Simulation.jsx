import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, AlertTriangle, Clock, Play, FastForward, Zap, X, ArrowLeft, ChevronDown, Radio, Bell, Compass, Activity, Shield, Box, Server, Layers, Globe, Anchor, Monitor, Headphones, GitBranch, MessageSquare } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './Simulation.css';
import AssessmentModal from './AssessmentModal';
import VesselAssessmentSim from './VesselAssessmentSim';
import VesselHelm3D from './VesselHelm3D'; // 🔥 NEW: 3D Boat Physics Simulator
import TruckHaul3D from './TruckHaul3D'; // 🔥 NEW: 3D Inland Truck Simulator
import PortFlowModal from './PortFlowModal'; // 🎫 Phase B: PCS/TOS 5-Ticket Clearance Workflow
import PortTerminal3D from './PortTerminal3D'; // 🏗️ Phase C: 3D Quayside & Gantry Crane Loading Simulation
import VoyageDebriefModal from './VoyageDebriefModal'; // 📊 Phase D: POD Arrival & LMS Analytics Debrief Modal
import WeatherHUD from './WeatherHUD'; // 🔥 Add this line
import { MapContainer, TileLayer, Marker, Popup, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import TopHUD from './TopHUD';

const API_BASE = 'http://localhost:8000/api';

const PORT_DATABASE = {
  Local: ["Panabo Wharf", "Davao City Port"],
  National: ["Manila, Philippines", "Cebu Port", "Batangas Terminal"],
  Global: [
    "Singapore", "Port Klang, Malaysia", "Ho Chi Minh, Vietnam", "Bangkok, Thailand",
    "Sihanoukville, Cambodia", "Vientiane, Laos", "Jakarta, Indonesia",
    "Muara, Brunei", "Yangon, Myanmar", "Dili, Timor-Leste"
  ]
};

const DESTINATION_PRICING = {
  "Panabo Wharf": 500, "Davao City Port": 800,
  "Manila, Philippines": 5000, "Cebu Port": 3500, "Batangas Terminal": 4200,
  "Singapore": 20000, "Port Klang, Malaysia": 18000, "Ho Chi Minh, Vietnam": 12000,
  "Bangkok, Thailand": 15000, "Sihanoukville, Cambodia": 13500, "Vientiane, Laos": 16000,
  "Jakarta, Indonesia": 19000, "Muara, Brunei": 11000, "Yangon, Myanmar": 17000, "Dili, Timor-Leste": 6000
};

// --- MULTI-VESSEL COMMODITY PRESETS ---
const COMMODITY_PRESETS = [
  { group: "Container Ships", items: ["Cavendish Bananas", "Fresh Pineapples", "Consumer Electronics", "FMCG Goods"] },
  { group: "Bulk Carriers", items: ["Raw Nickel Ore", "Steam Coal", "Agricultural Grains", "Clinker"] },
  { group: "Product Tankers", items: ["Refined Automotive Diesel (ULSD)", "Clean Aviation Kerosene", "Petrochemicals"] },
  { group: "General Cargo Vessels", items: ["Structural Steel Coils", "Heavy Industrial Machinery", "Bagged Cement"] }
];

const resolveCategoryFromCommodity = (commodity) => {
  if (['Cavendish Bananas', 'Fresh Pineapples', 'Agricultural Grains'].includes(commodity)) return 'Perishable (Food) — Spoilage Risk';
  if (['Consumer Electronics'].includes(commodity)) return 'Electronics — Secure Transit';
  if (['Refined Automotive Diesel (ULSD)', 'Clean Aviation Kerosene', 'Petrochemicals'].includes(commodity)) return 'Hazardous (Fuel) — Chemical Protocol';
  return 'Raw Materials — Standard';
};
const DESTINATION_COORDINATES = {
  "Panabo Wharf": [7.300, 125.650],
  "Davao City Port": [7.284, 125.681],
  "Manila, Philippines": [14.599, 120.984],
  "Cebu Port": [10.292, 123.901],
  "Batangas Terminal": [13.756, 121.058],
  "Singapore": [1.290, 103.850],
  "Port Klang, Malaysia": [2.999, 101.392],
  "Ho Chi Minh, Vietnam": [10.823, 106.629],
  "Bangkok, Thailand": [13.756, 100.501],
  "Sihanoukville, Cambodia": [10.640, 103.520],
  "Vientiane, Laos": [17.975, 102.633],
  "Jakarta, Indonesia": [-6.208, 106.845],
  "Muara, Brunei": [5.027, 115.064],
  "Yangon, Myanmar": [16.840, 96.145],
  "Dili, Timor-Leste": [-8.558, 125.573]
};

const getPortTier = (portName) => {
  if (PORT_DATABASE.Local.includes(portName)) return 'Local';
  if (PORT_DATABASE.National.includes(portName)) return 'National';
  return 'Global';
};

const PANABO_HUBS = [
  { id: 1, pos: [7.300, 125.650], name: 'Panabo North Facility', type: 'WAREHOUSE', stat: 'Storage: 88%', status: 'Active' },
  { id: 2, pos: [7.285, 125.660], name: 'Central Cold Storage', type: 'CLIMATE CONTROL', stat: 'Temp: -4.2°C', status: 'Optimal' },
  { id: 3, pos: [7.290391975152721, 125.71168144605834], name: 'Export Processing Zone', type: 'CUSTOMS', stat: 'Queue: 3 Trucks', status: 'Busy' },
];

// 🔥 NEW: Divided into National and Global for better UI hierarchy
const NATIONAL_HUBS = [
  { id: 201, pos: [14.599, 120.984], name: 'Port of Manila', type: 'NATIONAL HUB', stat: 'Capacity: 88%', status: 'Active' },
  { id: 202, pos: [10.292, 123.901], name: 'Cebu International Port', type: 'REGIONAL HUB', stat: 'Capacity: 82%', status: 'Active' },
  { id: 203, pos: [13.756, 121.058], name: 'Batangas Terminal', type: 'NATIONAL HUB', stat: 'Capacity: 79%', status: 'Active' }
];

const GLOBAL_HUBS = [
  { id: 101, pos: [1.290, 103.850], name: 'Port of Singapore', type: 'GLOBAL HUB', stat: 'Capacity: 95%', status: 'Active' },
  { id: 108, pos: [2.999, 101.392], name: 'Port Klang, Malaysia', type: 'GLOBAL HUB', stat: 'Capacity: 91%', status: 'Active' },
  { id: 102, pos: [10.823, 106.629], name: 'Ho Chi Minh Terminal', type: 'REGIONAL HUB', stat: 'Capacity: 80%', status: 'Active' },
  { id: 103, pos: [13.756, 100.501], name: 'Bangkok Logistics', type: 'REGIONAL HUB', stat: 'Capacity: 75%', status: 'Active' },
  { id: 109, pos: [10.640, 103.520], name: 'Sihanoukville, Cambodia', type: 'REGIONAL HUB', stat: 'Capacity: 74%', status: 'Active' },
  { id: 110, pos: [17.975, 102.633], name: 'Vientiane Dry Port, Laos', type: 'INLAND LINK', stat: 'Capacity: 68%', status: 'Active' },
  { id: 104, pos: [-6.208, 106.845], name: 'Jakarta Tanjung Priok', type: 'GLOBAL HUB', stat: 'Capacity: 92%', status: 'Active' },
  { id: 105, pos: [5.027, 115.064], name: 'Muara Port, Brunei', type: 'REGIONAL HUB', stat: 'Capacity: 65%', status: 'Active' },
  { id: 106, pos: [16.840, 96.145], name: 'Yangon Port', type: 'REGIONAL HUB', stat: 'Capacity: 70%', status: 'Active' },
  { id: 107, pos: [-8.558, 125.573], name: 'Port of Dili', type: 'LOCAL HUB', stat: 'Capacity: 60%', status: 'Active' }
];

const getBearing = (startLat, startLng, endLat, endLng) => {
  const startLatRad = startLat * (Math.PI / 180);
  const endLatRad = endLat * (Math.PI / 180);
  const dLng = (endLng - startLng) * (Math.PI / 180);
  const y = Math.sin(dLng) * Math.cos(endLatRad);
  const x = Math.cos(startLatRad) * Math.sin(endLatRad) - Math.sin(startLatRad) * Math.cos(endLatRad) * Math.cos(dLng);
  return ((Math.atan2(y, x) * (180 / Math.PI)) + 360) % 360;
};

const createHouseIcon = () => {
  return L.divIcon({
    className: 'hub-house-icon',
    html: `<div style="background: #2ecc71; border-radius: 50%; width: 30px; height: 30px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 10px rgba(46,204,113,0.4); border: 2px solid white;">
             <svg width="16" height="16" viewBox="0 0 24 24" fill="white"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/></svg>
           </div>`,
    iconSize: [30, 30], iconAnchor: [15, 15]
  });
};

const createTransportIcon = (type, status, angle, health) => {
  // 🔥 FIX: Assign Green for Trucks, Sky Blue (#38bdf8) for Sea Vessels
  let color = type === 'truck' ? '#2ecc71' : '#38bdf8'; 
  
  if (health < 70 || status === 'Failed') color = '#ef4444'; 
  
  const truckSvg = `<svg width="22" height="22" viewBox="0 0 24 24" fill="${color}" stroke="#111" stroke-width="1"><path d="M12 2L22 20L12 17L2 20L12 2Z"/></svg>`;
  const vesselSvg = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2"><path d="M4 22L12 2L20 22L12 16L4 22Z" fill="rgba(56, 189, 248, 0.2)"/></svg>`;

  return L.divIcon({
    className: 'sim-vessel-icon',
    html: `<div class="sim-vessel-wrapper" style="transform: rotate(${angle}deg); filter: drop-shadow(0px 0px 4px ${color});">
             ${type === 'truck' ? truckSvg : vesselSvg}
           </div>`,
    iconSize: [22, 22], iconAnchor: [11, 11]
  });
};

const createDotIcon = () => {
  return L.divIcon({
    className: 'waypoint-dot',
    html: `<div style="width: 8px; height: 8px; background: white; border-radius: 50%; box-shadow: 0 0 5px rgba(255,255,255,0.8);"></div>`,
    iconSize: [8, 8], iconAnchor: [4, 4]
  });
};

// --- ICON COMPONENTS ---
const LogoutIcon = () => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '20px', height: '20px', margin: 0 }}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);

const SunIcon = () => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '20px', height: '20px', margin: 0 }}>
    <circle cx="12" cy="12" r="5" />
    <line x1="12" y1="1" x2="12" y2="4" />
    <line x1="12" y1="20" x2="12" y2="23" />
    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
    <line x1="1" y1="12" x2="4" y2="12" />
    <line x1="20" y1="12" x2="23" y2="12" />
    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
  </svg>
);

const MoonIcon = () => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ width: '20px', height: '20px', margin: 0 }}>
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </svg>
);

// 🔥 ZOOM & LIGHT MODE CONTROLS RESTORED WITH SVGS
const CustomSimControls = ({ isLightMode, setIsLightMode }) => {
  const map = useMap();
  return (
    <div className="sim-map-controls">
      <button className="control-btn" onClick={() => map.zoomIn(3)}>+</button>
      <button className="control-btn" onClick={() => map.zoomOut(3)}>−</button>
      <button className="control-btn theme-toggle-btn" style={{ padding: 0 }} onClick={() => setIsLightMode(!isLightMode)}>
        {isLightMode ? <MoonIcon /> : <SunIcon />}
      </button>
    </div>
  );
};

// Deliverable 5: Contextual Auto-Follow Feedback in MapEventsTracker
const MapEventsTracker = ({ setZoomLevel, setIsAutoFollow, isAutoFollow, setManualPanToast }) => {
  const map = useMapEvents({
    zoomend: () => setZoomLevel(map.getZoom()),
    dragstart: () => {
      if (isAutoFollow) {
        setIsAutoFollow(false);
        setManualPanToast(true);
      }
    }
  });
  return null;
};

// Deliverable 6: Smooth Warp & FlyTo Camera Transitions
const MapFlyToHandler = ({ target }) => {
  const map = useMap();
  useEffect(() => {
    if (target && target.pos) {
      map.flyTo(target.pos, target.zoom || 16, {
        animate: true,
        duration: target.duration || 1.5,
        easeLinearity: 0.25
      });
    }
  }, [target, map]);
  return null;
};

const Simulation = () => {
  const navigate = useNavigate();
  const portPosition = [7.284, 125.681]; 
  const [userId] = useState(() => localStorage.getItem('username') || 'GUEST');

  // --- STATE ---
  const [resources, setResources] = useState({ money: 200000, reputation: 50 }); 
  const [activeExports, setActiveExports] = useState([]);
  const [showExitModal, setShowExitModal] = useState(false);
  const [activePanel, setActivePanel] = useState(''); 
  const [isLightMode, setIsLightMode] = useState(false); 
  const [zoomLevel, setZoomLevel] = useState(14); 
  const [notification, setNotification] = useState(null);
  const [globalWeather, setGlobalWeather] = useState('NOMINAL');
  const [weatherSyncTrigger, setWeatherSyncTrigger] = useState(0); // 🔥 NEW: Triggers HUD update
  const [isWeatherModalOpen, setIsWeatherModalOpen] = useState(false); // 🔥 NEW: Controls Macro-Climate Modal
  const [missionTime, setMissionTime] = useState("0:00"); // 🔥 NEW: Tactical Shift Countdown
  const [relaunchEvent, setRelaunchEvent] = useState(null); // 🔥 THE FIX: Added Relaunch State!
  const [assessmentConfig, setAssessmentConfig] = useState(null);
  const [truckSimEvent, setTruckSimEvent] = useState(null); // 🔥 Tracks active 3D Truck Haul
  const [portFlowEvent, setPortFlowEvent] = useState(null); // 🎫 Tracks active PortFlow Clearance Modal
  const [craneSimEvent, setCraneSimEvent] = useState(null); // 🏗️ Tracks active 3D Quayside Crane Loading
  const [debriefEvent, setDebriefEvent] = useState(null); // 📊 Tracks Phase D Post-Voyage Analytics Debrief Modal
  const [useLegacyQuiz, setUseLegacyQuiz] = useState(false); // 🔥 Keeps quiz hidden unless toggled!
  const [ticketForm, setTicketForm] = useState({
    cargo: 'Cavendish Bananas',
    weight: '25000',
    destination: '',
    type: 'Perishable (Food) — Spoilage Risk',
    scale: 'Global',
    incoterm: 'CIF',
    teuCount: 1
  });  
  const [selectedTrackingId, setSelectedTrackingId] = useState(null);
  const [flyTarget, setFlyTarget] = useState(null);
  const [isAutoFollow, setIsAutoFollow] = useState(false); // 🔥 AUTO Camera State
  const [isDispatchPopoverOpen, setIsDispatchPopoverOpen] = useState(false);
  const [activeScenario, setActiveScenario] = useState(null);
  const [scenariosList, setScenariosList] = useState([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState(null);
  const [instructorEvalScenario, setInstructorEvalScenario] = useState(null);
  const dispatchPopoverRef = useRef(null);
  const [fleetFilter, setFleetFilter] = useState('ALL'); // 🔥 FIX: The missing filter state!
  const [showBoosters, setShowBoosters] = useState(false);
  const [terminalQueueData, setTerminalQueueData] = useState({
    active_berth: null,
    heap_array: [],
    ranked_queue: []
  });
  const [isTosConsoleExpanded, setIsTosConsoleExpanded] = useState(true);
  const [selectedBatchDest, setSelectedBatchDest] = useState(null);

  // Deliverable 1, 2, 5, 6 New States
  const [isComboboxOpen, setIsComboboxOpen] = useState(false);
  const [destinationSearch, setDestinationSearch] = useState('');
  const [previewRoute, setPreviewRoute] = useState(null);
  const [manualPanToast, setManualPanToast] = useState(false);
  const [isWarpFlying, setIsWarpFlying] = useState(false);
  const comboboxRef = useRef(null);

  // Close combobox when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target)) {
        setIsComboboxOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Clear preview polyline when switching panels
  useEffect(() => {
    setPreviewRoute(null);
  }, [activePanel]);

  // Clear manual pan toast automatically if auto-follow is re-engaged
  useEffect(() => {
    if (isAutoFollow) {
      setManualPanToast(false);
    }
  }, [isAutoFollow]);

  // Live 1-second clock for consolidation card status updates on the Command Map
  const [consolidationNowMs, setConsolidationNowMs] = useState(() => Date.now());
  useEffect(() => {
    const cTimer = setInterval(() => {
      setConsolidationNowMs(Date.now());
    }, 1000);
    return () => clearInterval(cTimer);
  }, []);

  // 🔥 MOCK FUNCTION: Strictly UI for the presentation demo!
  const handleMockPurchase = (itemName) => {
    setShowBoosters(false);
    setNotification({ 
      title: 'TRANSACTION COMPLETE', 
      message: `[DEMO MODE] ${itemName} acquired. Credits & Reputation visually adjusted.`, 
      type: 'success' 
    });
  };

  // 🔥 MINIMAP SYNC COMPONENT
  const MinimapSync = ({ pos }) => {
    const map = useMap();
    useEffect(() => { if (pos) map.setView(pos); }, [pos, map]);
    return null;
  };

  // 🔥 AUTO FOLLOW COMPONENT (Dynamic Zoom & Warp Safety)
  const AutoFollowCamera = ({ targetPos, isAutoFollow, transportType, currentSpeed, isWarpFlying }) => {
    const map = useMap();

    useEffect(() => {
      // Hold off immediate setView snapping while smooth flyTo warp lock-on is in progress
      if (isAutoFollow && targetPos && !isWarpFlying) {
        // Truck = Zoom 15, Sea Vessel = Zoom 10
        const targetZoom = transportType === 'truck' ? 15 : 10;
        
        // 🔥 CRITICAL FIX: If speed is > 1 (Warping), disable smooth animation 
        // to prevent Leaflet from crashing/graying out the map.
        const isWarping = currentSpeed > 1;
        
        map.setView(targetPos, targetZoom, { 
          animate: !isWarping, 
          duration: isWarping ? 0 : 0.5 
        });
      }
    }, [targetPos, isAutoFollow, map, transportType, currentSpeed, isWarpFlying]);
    
    return null;
  };

  // 🔥 MULTIPLAYER WEBSOCKET LISTENER
  useEffect(() => {
    const ws = new WebSocket('ws://localhost:8000/ws/simulation');
    
    ws.onopen = () => console.log('🌐 Connected to Global Multiplayer Server');
    
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.event === 'SYNC_MAP') {
        fetchGameState(); // Another player did something! Update our map instantly!
        
        // Print it to the terminal if it wasn't us who did it
        if (data.commander !== userId) {
          addTerminalLog(`> NETWORK: Commander [${data.commander}] ${data.action}.`, 'warning');
        }
      }
      
      // 🔥 NEW: LISTEN FOR ADMIN WEATHER OVERRIDES
      if (data.event === 'SYNC_WEATHER') {
        setWeatherSyncTrigger(prev => prev + 1); // This tells WeatherHUD to re-fetch instantly!
        addTerminalLog(`> GLOBAL DIRECTIVE: ${data.action}`, 'highlight');
      }

      // 🔥 DETECT TACTICAL DEPLOYMENT
      if (data.event === 'SYNC_SCENARIO' && data.scenario) {
        const incomingId = data.scenario.id || `SCN-${Date.now()}`;
        const normalizedIncoming = {
          ...data.scenario,
          id: incomingId,
          status: 'new'
        };
        setActiveScenario(normalizedIncoming);
        setScenariosList((prev) => {
          const withoutDup = prev
            .filter((item) => item.id !== incomingId && item.name !== normalizedIncoming.name)
            .map((item) => (item.status === 'new' ? { ...item, status: 'ongoing' } : item));
          return [normalizedIncoming, ...withoutDup];
        });
        setSelectedScenarioId(incomingId);
        addTerminalLog("> TACTICAL ALERT: New mission scenario deployed by instructor.", 'highlight');
        setIsDispatchPopoverOpen(true);
      }

      // 🔥 BERTH CLEARANCE & PRIORITY QUEUE
      if (data.event === 'BERTH_GRANTED') {
        setActiveExports(prev => {
          const hasMatch = prev.some(s => s.id === data.ship_id && s.commander === userId);
          if (hasMatch) {
            setNotification({ title: 'BERTH CLEARED', message: `Your consignment is cleared for gantry crane loading.`, type: 'success' });
            addTerminalLog(`> QUAYSIDE: ${data.ship_id} granted berth lock.`, 'highlight');
          }
          return prev.map(s => s.id === data.ship_id ? { ...s, status: 'Loading' } : s);
        });
        fetchGameState();
        fetchTerminalQueue();
      }
      if (data.event === 'HEAP_REORDERED') {
        addTerminalLog(
          `> CUSTOMS TOS: ${data.promoted_ship_id} (${data.promoted_cargo}) prioritized in 3D Clearance Queue.`,
          'warning'
        );
        fetchTerminalQueue();
        fetchGameState();
      }
      if (data.event === 'QUEUE_UPDATED') {
        fetchTerminalQueue();
        fetchGameState();
      }
    };
    
    return () => ws.close();
  }, [userId]);

  const [terminalLogs, setTerminalLogs] = useState([
    { time: new Date().toLocaleTimeString(), msg: "> SYSTEM_INIT: WharfIntel Node Alpha Online.", type: 'normal' },
    { time: new Date().toLocaleTimeString(), msg: "> RADAR: South East Asia Sector Locked.", type: 'highlight' }
  ]);

  const terminalRef = useRef(null); // 🔥 NEW: Ref to auto-scroll the terminal

  const addTerminalLog = (msg, type = 'normal') => {
    setTerminalLogs(prev => {
      const newLogs = [...prev, { time: new Date().toLocaleTimeString(), msg, type }];
      return newLogs.length > 50 ? newLogs.slice(newLogs.length - 50) : newLogs; // 🔥 Keep 50 logs instead of 6
    });
  };

  // 🔥 NEW: Auto-scroll terminal to the bottom when new logs arrive
  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [terminalLogs]);

  // 🔥 THE MAP BOUNDING BOX (Locks to SEA)
  const SEA_BOUNDS = [
    [-15.0, 90.0], 
    [30.0, 150.0]  
  ];

  const [simTime, setSimTime] = useState(() => {
    const savedOffset = Number(localStorage.getItem('wharf_time_offset')) || 0;
    return Date.now() + savedOffset;
  });

  // --- HELPER FUNCTIONS ---
  const changeShipSpeed = (shipId, newSpeed) => {
    setActiveExports(prev => {
      const updated = prev.map(s => s.id === shipId ? { ...s, currentSpeed: newSpeed } : s);
      localStorage.setItem(`speed_${shipId}`, newSpeed);
      return updated;
    });
  };

  // Build Min-Heap sorted batch of user's active port shipments sharing the same destination
  const buildSortedPortBatch = (anchorShip, overrides = {}) => {
    const mergedExports = activeExports.map((s) =>
      overrides[s.id] ? { ...s, ...overrides[s.id] } : s
    );
    if (!mergedExports.some((s) => s.id === anchorShip.id)) {
      mergedExports.push(anchorShip);
    }

    const sameDestAtPort = mergedExports.filter(
      (s) =>
        s.commander === userId &&
        s.destination === anchorShip.destination &&
        (s.status === 'Queued' || s.status === 'Loading')
    );

    const candidates = sameDestAtPort.length > 0 ? sameDestAtPort : [anchorShip];
    const rankedList = terminalQueueData.ranked_queue || [];

    return [...candidates]
      .sort((a, b) => {
        if (a.status === 'Loading' && b.status !== 'Loading') return -1;
        if (b.status === 'Loading' && a.status !== 'Loading') return 1;

        const idxA = rankedList.findIndex((q) => q.ship_id === a.id);
        const idxB = rankedList.findIndex((q) => q.ship_id === b.id);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;

        return a.rawId - b.rawId;
      })
      .slice(0, 3);
  };

  // 🔥 UNIVERSAL 3D LAUNCHER (Explicit Pipeline Stage State Machine)
  const launchManual3DHelm = (shipObj, currentHealthVal) => {
    if (!shipObj) return;
    changeShipSpeed(shipObj.id, 0);
    const health = parseFloat(currentHealthVal) || 100;

    // Explicit pipeline stage routing avoids progress percentage collisions
    const savedStage = localStorage.getItem(`wharf_stage_${shipObj.id}`) || 'HINTERLAND_TRUCK';

    if (shipObj.status === 'Queued' || savedStage === 'PORTFLOW') {
      const sortedBatch = buildSortedPortBatch(shipObj);
      setPortFlowEvent({ batch: sortedBatch, event: sortedBatch[0], health });
    } else if (savedStage === 'QUAYSIDE_CRANE') {
      const sortedBatch = buildSortedPortBatch(shipObj);
      const savedSlotsRaw = localStorage.getItem(`wharf_stowage_batch_${shipObj.id}`);
      const defaultSlots = ['BAY 04 • ROW 02 • TIER 82', 'BAY 02 • ROW 02 • TIER 80', 'BAY 06 • ROW 02 • TIER 84'];
      const slots = savedSlotsRaw
        ? JSON.parse(savedSlotsRaw)
        : sortedBatch.map((_, i) => defaultSlots[i] || `BAY 0${4 + i * 2} • ROW 02 • TIER 82`);
      setCraneSimEvent({
        batch: sortedBatch,
        event: sortedBatch[0],
        health,
        stowageSlots: slots,
        stowageSlot: slots[0]
      });
    } else if (savedStage === 'OCEAN_TRANSIT') {
      setUseLegacyQuiz(false);
      setAssessmentConfig({ event: shipObj, type: 'PUSH', health });
    } else if (savedStage === 'VOYAGE_DEBRIEF') {
      setDebriefEvent({
        event: shipObj,
        health,
        initialHealth: 100
      });
    } else {
      // Default initial stage: Hinterland Truck Haul
      setTruckSimEvent({ event: shipObj, health });
    }
  };

  // 🔥 OBJECTIVE 2: 2D Express Dispatch to Sea Transit (Single)
  const handleExpressDispatch = async (shipObj) => {
    if (!shipObj) return;
    try {
      // 1. If merely Queued, force promotion to Berth 02 via cut-off skip
      if (shipObj.status === 'Queued') {
        await fetch(`${API_BASE}/ticketing/${shipObj.rawId}/skip_cutoff?dispatch_mode=${dispatchMode}`, { method: 'POST' });
      }
      
      // 2. Release Berth (Backend clears it from heap and marks as 'Outbound')
      await fetch(`${API_BASE}/ticketing/${shipObj.rawId}/release_berth`, { method: 'POST' });

      // 3. Snap timeline directly to the DAVAO_PORT sea departure waypoint index
      const wps = shipObj.waypoints || [];
      const totalSegs = Math.max(wps.length - 1, 1);
      const portIdx = wps.findIndex(
        wp => Math.abs(wp[0] - 7.2808) < 0.02 && Math.abs(wp[1] - 125.7811) < 0.02
      );
      const seaStartProgress = portIdx > 0 ? (portIdx / totalSegs) + 0.002 : 0.31;
      const targetElapsed = shipObj.duration * seaStartProgress;
      const newOffset = targetElapsed - (Date.now() - shipObj.startTime);
      
      localStorage.setItem(`offset_${shipObj.id}`, newOffset.toString());
      localStorage.setItem(`wharf_stage_${shipObj.id}`, 'OCEAN_TRANSIT');
      localStorage.setItem(`speed_${shipObj.id}`, '1');

      setActiveExports(prev => prev.map(s => s.id === shipObj.id ? {
        ...s,
        status: 'Outbound',
        timeOffset: newOffset,
        currentSpeed: 1
      } : s));

      addTerminalLog(`> EXPRESS DISPATCH: Consignment ${shipObj.id} bypassed 3D terminal and launched to open ocean.`, 'highlight');
      
      await fetchTerminalQueue();
      await fetchGameState();
    } catch (err) {
      console.error("Express dispatch failed.", err);
    }
  };

  // Target-Specific & Destination-Isolated Express Dispatch / Berth Sail Handler
  const handleGlobalExpressDispatch = async (explicitTargetDest = null) => {
    const portStaged = activeExports.filter(s => ['Queued', 'Loading'].includes(s.status) && s.commander === userId);
    if (portStaged.length === 0) {
      setNotification({ title: 'NO ELIGIBLE SHIPMENTS', message: 'No queued or loading shipments found for express dispatch.', type: 'warning' });
      return;
    }

    const myBerthLoading = portStaged.find(s => s.status === 'Loading');
    const myHighestQueued = terminalQueueData.ranked_queue?.find(q => q.commander === userId)?.destination;
    const targetDest = explicitTargetDest || myBerthLoading?.destination || myHighestQueued || portStaged[0].destination;

    // Cap at 3 slots per vessel manifest; prioritize already-Loading berth members first
    const eligibleShipments = portStaged
      .filter(s => s.destination === targetDest)
      .sort((a, b) => (a.status === 'Loading' ? -1 : 1) - (b.status === 'Loading' ? -1 : 1))
      .slice(0, 3);

    if (eligibleShipments.length === 0) {
      setNotification({
        title: 'BERTH BUSY',
        message: `Berth 02 is currently occupied by another vessel. ${targetDest} remains staged in queue.`,
        type: 'warning'
      });
      return;
    }

    try {
      // 1. Ensure Queued cohort members are promoted if Berth 02 is available
      for (const shipObj of eligibleShipments) {
        if (shipObj.status === 'Queued') {
          await fetch(`${API_BASE}/ticketing/${shipObj.rawId}/skip_cutoff`, { method: 'POST' });
        }
      }

      // 2. Verify whether this batch actually holds Berth 02 before sailing
      const checkRes = await fetch(`${API_BASE}/ticketing/terminal_queue`);
      const checkData = checkRes.ok ? await checkRes.json() : null;
      const berthHoldingIds = new Set(checkData?.active_berth?.ship_ids || []);
      const readyToSail = eligibleShipments.filter(
        s => berthHoldingIds.size === 0 || berthHoldingIds.has(s.id)
      );

      if (readyToSail.length === 0) {
        setNotification({
          title: 'BERTH 02 BUSY',
          message: `Berth 02 is occupied by another vessel. Complete 3D Clearance or wait for Berth 02 rotation.`,
          type: 'warning'
        });
        await fetchTerminalQueue();
        await fetchGameState();
        return;
      }

      // 3. Atomic batch berth release via lead shipment
      await fetch(
        `${API_BASE}/ticketing/${readyToSail[0].rawId}/release_berth?release_batch=true`,
        { method: 'POST' }
      );

      const computedOffsets = {};
      for (const shipObj of readyToSail) {
        const wps = shipObj.waypoints || [];
        const totalSegs = Math.max(wps.length - 1, 1);
        const portIdx = wps.findIndex(
          wp => Math.abs(wp[0] - 7.2808) < 0.02 && Math.abs(wp[1] - 125.7811) < 0.02
        );
        const seaStartProgress = portIdx > 0 ? (portIdx / totalSegs) + 0.002 : 0.31;
        const targetElapsed = shipObj.duration * seaStartProgress;
        const newOffset = targetElapsed - (Date.now() - shipObj.startTime);
        computedOffsets[shipObj.id] = newOffset;
        
        localStorage.setItem(`offset_${shipObj.id}`, newOffset.toString());
        localStorage.setItem(`wharf_stage_${shipObj.id}`, 'OCEAN_TRANSIT');
        localStorage.setItem(`speed_${shipObj.id}`, '1');
      }

      setActiveExports(prev => prev.map(s => {
        if (computedOffsets[s.id] !== undefined) {
          return {
            ...s,
            status: 'Outbound',
            timeOffset: computedOffsets[s.id],
            currentSpeed: 1
          };
        }
        return s;
      }));

      addTerminalLog(
        `> VESSEL DEPARTED: ${readyToSail.length} consignment(s) bound for ${targetDest} cleared Berth 02 and entered open ocean.`,
        'highlight'
      );
      
      await fetchTerminalQueue();
      await fetchGameState();
    } catch (err) {
      console.error("Express dispatch failed.", err);
    }
  };

  // Deliverable 6: Smooth Warp Camera Transitions using map.flyTo()
  const triggerWarpSequence = (shipId, newSpeed) => {
    if (newSpeed === 1 || newSpeed === 0) {
      changeShipSpeed(shipId, newSpeed);
      return;
    }

    const targetShip = activeExports.find(s => s.id === shipId);
    const nav = targetShip ? calculateNavigation(targetShip) : null;
    const targetZoom = nav?.phase?.type === 'truck' ? 15 : 10;

    // 1. Lock target & pause vessel while camera glides smoothly via flyTo
    setSelectedTrackingId(shipId);
    setManualPanToast(false);
    setIsWarpFlying(true);
    setIsAutoFollow(true);
    changeShipSpeed(shipId, 0);

    if (nav?.pos) {
      setFlyTarget({ pos: nav.pos, zoom: targetZoom, duration: 1.4, timestamp: Date.now() });
    }

    addTerminalLog(`> SEQUENCE: Locking camera to ${shipId}...`, 'warning');

    // 2. Engage warp speed after smooth flyTo completes (capped to prevent checkpoint overshoot)
    const safeSpeed = newSpeed >= 21600 ? 1800 : newSpeed;
    setTimeout(() => {
      setIsWarpFlying(false);
      changeShipSpeed(shipId, safeSpeed);
      addTerminalLog(
        newSpeed >= 21600
          ? `> CHECKPOINT WARP ENGAGED: Accelerating to next operational milestone.`
          : `> WARP ENGAGED: Vessel entering slipspace.`,
        'highlight'
      );
    }, 1500);
  };

  const getOptions = () => {
    const myActiveExports = activeExports.filter(
      s => s.commander === userId && s.status !== 'Arrived' && s.status !== 'Failed'
    );

    let options = PORT_DATABASE.Global;
    if (ticketForm.scale === 'Local') options = PORT_DATABASE.Local;
    if (ticketForm.scale === 'National') options = PORT_DATABASE.National;

    // Allow up to 3 concurrent active consignments to the same destination port for consolidation
    return options.filter(port => {
      const samePortCount = myActiveExports.filter(s => s.destination === port).length;
      return samePortCount < 3;
    });
  };

  // Deliverable 2: Route Hover Preview Handler (Follows Road_Curve_2 -> Export Processing Zone)
  const handlePreviewHover = (destCoords) => {
    if (!destCoords) {
      setPreviewRoute(null);
      return;
    }
    const originHubPos = ticketForm.type && ticketForm.type.includes('Perishable')
      ? PANABO_HUBS[1].pos
      : PANABO_HUBS[0].pos;
    const roadCurvePos = [7.3055359841221605, 125.69270217888001];
    const epzPos = PANABO_HUBS[2].pos;

    const isOriginOrEpz = PANABO_HUBS.some(
      h => Math.abs(h.pos[0] - destCoords[0]) < 0.005 && Math.abs(h.pos[1] - destCoords[1]) < 0.005
    );
    if (isOriginOrEpz) {
      setPreviewRoute([originHubPos, roadCurvePos, epzPos]);
    } else {
      setPreviewRoute([originHubPos, roadCurvePos, epzPos, portPosition, destCoords]);
    }
  };

  const formatShopeeTime = (ms, type) => {
    const d = new Date(ms);
    if (type === 'date') return `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]}`;
    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  };

  const getGateInProgress = (waypoints = []) => {
    const totalSegments = Math.max(waypoints.length - 1, 1);
    const epzIdx = waypoints.findIndex(
      wp => Math.abs(wp[0] - 7.290) < 0.015 && Math.abs(wp[1] - 125.711) < 0.015
    );
    return epzIdx > 0 ? epzIdx / totalSegments : 0.20;
  };

  const calculatePhase = (progress, gateInThreshold = 0.20) => {
    if (progress < gateInThreshold) return { type: 'truck', label: 'Origin Hub (Truck)', step: 1 };
    if (progress < 0.85) return { type: 'vessel', label: 'Ocean Transit (Vessel)', step: 2 };
    if (progress < 1.0) return { type: 'truck', label: 'Out for Delivery (Truck)', step: 3 };
    return { type: 'truck', label: 'Delivered', step: 4 };
  };

  const calculateNavigation = (ship) => {
    const shipPersonalTime = Date.now() + (ship.timeOffset || 0);
    const elapsed = shipPersonalTime - ship.startTime;
    const waypoints = ship.waypoints || [];
    const totalSegments = Math.max(waypoints.length - 1, 1);
    const gateInThreshold = getGateInProgress(waypoints);
    
    let progress = Math.min(elapsed / ship.duration, 1);
    
    if (ship.status === 'Queued') {
      progress = 0.20;
      return {
        pos: [7.290391975152721, 125.71168144605834],
        angle: 0,
        phase: { type: 'truck', label: 'Export Processing Zone (TOS Heap Queue)', step: 3 },
        health: (ship.cargoHealth !== undefined ? ship.cargoHealth : 100).toFixed(1)
      };
    }

    if (ship.status === 'Loading') {
      progress = 0.20;
      return {
        pos: [7.284, 125.681],
        angle: 0,
        phase: { type: 'vessel', label: 'Berth 02 West (Gantry Crane Loading)', step: 4 },
        health: (ship.cargoHealth !== undefined ? ship.cargoHealth : 100).toFixed(1)
      };
    }

    if (ship.status === 'Arrived' || progress >= 1 || waypoints.length < 2) {
      return { pos: waypoints[waypoints.length - 1] || [0,0], angle: 0, phase: { type: 'vessel', label: 'Delivered', step: 4 }, health: ship.cargoType === 'Perishable (Food)' ? 60 : 100 };
    }
    
    const segmentProgress = progress * totalSegments;
    const idx = Math.floor(segmentProgress);
    const nextIdx = idx + 1;
    const lerp = segmentProgress - idx;
    
    const currentPos = [waypoints[idx][0] + (waypoints[nextIdx][0] - waypoints[idx][0]) * lerp, waypoints[idx][1] + (waypoints[nextIdx][1] - waypoints[idx][1]) * lerp];    
    
    const davaoIdx = waypoints.findIndex(wp => Math.abs(wp[0] - 7.284) < 0.01 && Math.abs(wp[1] - 125.681) < 0.01);
    const portThreshold = davaoIdx > -1 ? davaoIdx : 1;

    let currentPhase = { type: 'vessel', label: 'Ocean Transit (Vessel)', step: 2 };
    
    if (progress < gateInThreshold) {
      currentPhase = { type: 'truck', label: 'Origin Hub (Truck)', step: 1 };
    }

    let currentHealth = ship.cargoHealth !== undefined ? ship.cargoHealth : 100;
    currentHealth = Math.max(0, Math.min(100, currentHealth)).toFixed(1);

    return { 
      pos: currentPos, 
      angle: getBearing(currentPos[0], currentPos[1], waypoints[nextIdx][0], waypoints[nextIdx][1]),
      phase: currentPhase,
      health: currentHealth
    };
  };

  // --- API & DATA FETCHING (Read-only berth/batch status for 2D map; heap managed in 3D PortFlowModal) ---
  const fetchTerminalQueue = async () => {
    try {
      const qRes = await fetch(`${API_BASE}/ticketing/terminal_queue`);
      if (qRes.ok) {
        const qData = await qRes.json();
        setTerminalQueueData({
          active_berth: qData.active_berth || null,
          heap_array: qData.heap_array || [],
          ranked_queue: qData.ranked_queue || qData.queue || []
        });
      }
    } catch (e) {
      console.error("Terminal queue fetch failed.", e);
    }
  };

  const handleYieldBerth = async (rawId, shipLabel) => {
    try {
      const res = await fetch(`${API_BASE}/ticketing/${rawId}/yield_berth`, { method: 'POST' });
      if (res.ok) {
        addTerminalLog(`> QUAYSIDE: ${shipLabel} yielded Berth 02 and returned to Min-Heap Queue.`, 'warning');
        setNotification({
          title: 'BERTH 02 YIELDED',
          message: `${shipLabel} returned to the yard priority queue. Berth 02 released to next vessel.`,
          type: 'warning'
        });
        await fetchTerminalQueue();
        await fetchGameState();
      }
    } catch (e) {
      console.error("Yield berth failed.", e);
    }
  };

  const fetchGameState = async () => {
    fetchTerminalQueue();
    if (userId === 'GUEST') return;
    try {
      const profRes = await fetch(`${API_BASE}/user/${userId}/profile`);
      if (profRes.ok) {
        const data = await profRes.json();
        setResources({ reputation: data.reputation });
      }
      
      const shipRes = await fetch(`${API_BASE}/admin/ticketing/active?username=${userId}`);
      if (shipRes.ok) {
        const ships = await shipRes.json();
        const mappedShips = ships.map(s => {
          const shipId = `TRK-${s.id}`;
          const savedWeight = Number(localStorage.getItem(`wharf_weight_${shipId}`));
          const resolvedWeight = s.weight_kg || savedWeight || 2500;
          const savedTeu = Number(localStorage.getItem(`wharf_teu_${shipId}`));
          const resolvedTeu = s.teu_count || savedTeu || Math.max(1, Math.ceil(resolvedWeight / 25000));
          const savedIncoterm = localStorage.getItem(`wharf_incoterm_${shipId}`);
          return {
            id: shipId,
            rawId: s.id, 
            cargo: s.cargo_name, 
            weightKg: resolvedWeight,
            teu_count: resolvedTeu,
            incoterm: s.incoterm || savedIncoterm || 'CIF',
            cargoType: s.scale, 
            category: s.category, 
            commander: s.commander, 
            destination: s.destination_country,
            waypoints: typeof s.route_waypoints === 'string' ? JSON.parse(s.route_waypoints) : s.route_waypoints,
            startTime: new Date(s.departure_time).getTime(),
            duration: s.total_duration_ms,
            status: s.status,
            eventHandled: s.storm_event_handled,
            shelterCount: s.shelter_count,
            stormTime: s.storm_time ? new Date(s.storm_time).getTime() : null,
            cargoHealth: s.cargo_health,
            lastSegment: 0,
            timeOffset: Number(localStorage.getItem(`offset_${shipId}`)) || 0, 
            currentSpeed: Number(localStorage.getItem(`speed_${shipId}`)) || 1
          };
        });
        setActiveExports(mappedShips);
      }
    } catch (e) { console.error("Backend sync failed.", e); }
  };

  useEffect(() => {
    fetchGameState();
    fetchTerminalQueue();
    const qPoll = setInterval(() => fetchTerminalQueue(), 4000);
    return () => clearInterval(qPoll);
  }, [userId]);

  useEffect(() => {
    const fetchActiveScenario = async () => {
      try {
        const res = await fetch(`${API_BASE}/instructor/scenarios`);
        if (res.ok) {
          const data = await res.json();
          const rawList = Array.isArray(data)
            ? data
            : Array.isArray(data?.scenarios)
            ? data.scenarios
            : data && data.name
            ? [data]
            : [];

          const formatted = rawList
            .filter((item) => item && item.name)
            .map((item, idx) => ({
              ...item,
              id: item.id || `SCN-${idx + 1}`,
              status: item.status || (idx === 0 ? 'new' : 'ongoing')
            }));

          setScenariosList(formatted);
          if (formatted.length > 0) {
            setActiveScenario(formatted[0]);
            setSelectedScenarioId((prev) => prev || formatted[0].id);
          } else {
            setActiveScenario(null);
          }
        }
      } catch (e) {
        setActiveScenario(null);
      }
    };
    fetchActiveScenario();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dispatchPopoverRef.current && !dispatchPopoverRef.current.contains(e.target)) {
        setIsDispatchPopoverOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setIsDispatchPopoverOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  // --- ENGINES ---

  // --- ENGINES ---
  useEffect(() => {
    const tickRateMs = 1000;
    const interval = setInterval(() => {
      setRelaunchEvent(currentRelaunch => {
        if (currentRelaunch) {
          return currentRelaunch;
        }

        setSimTime(Date.now());

        setActiveExports(currentExports => {
          const updatedExports = currentExports.map(exp => {
            if (exp.status === 'Outbound') {
              const newOffset = (exp.timeOffset || 0) + (tickRateMs * (exp.currentSpeed || 1)) - tickRateMs;
              localStorage.setItem(`offset_${exp.id}`, newOffset.toString());
              return { ...exp, timeOffset: newOffset };
            }
            return exp;
          });
          return updatedExports;
        });

        return currentRelaunch;
      });
    }, tickRateMs);
    
    return () => clearInterval(interval);
  }, [userId]);

  useEffect(() => {
    activeExports.forEach(ship => {
      const shipPersonalTime = Date.now() + (ship.timeOffset || 0);
      
      if (ship.stormTime && shipPersonalTime >= ship.stormTime && !ship.eventHandled && ship.status === 'Outbound') {
        const nav = calculateNavigation(ship);
        if (nav.phase.type === 'truck') {
          setActiveExports(prev => prev.map(s => s.id === ship.id ? { ...s, stormTime: shipPersonalTime + 3000 } : s));
          return; 
        }

        // Handled naturally via globalWeather telemetry without halting simulation with a Mayday popup
        addTerminalLog(`> TELEMETRY: ${ship.id} traversing heavy weather sector under autonomous ballast control.`, 'warning');
        setActiveExports(prev => prev.map(s => s.id === ship.id ? { ...s, eventHandled: true } : s));
      }
    });
  }, [simTime, activeExports]);

  useEffect(() => {
    activeExports.forEach(ship => {
      if (ship.status === 'Outbound') {
        const shipPersonalTime = Date.now() + (ship.timeOffset || 0);
        const elapsed = shipPersonalTime - ship.startTime;
        const progress = Math.min(elapsed / ship.duration, 1);
        const totalSegments = Math.max((ship.waypoints?.length || 2) - 1, 1);
        const currentIdx = Math.floor(progress * totalSegments);

        // Gate-In Auto-Trigger at exact Export Processing Zone waypoint progress (Mandatory 3D Customs Clearance)
        const gateInThreshold = getGateInProgress(ship.waypoints || []);
        if (progress >= gateInThreshold && ship.status === 'Outbound') {
          const exactGateElapsed = ship.duration * gateInThreshold;
          const pinnedOffset = exactGateElapsed - (Date.now() - ship.startTime);
          localStorage.setItem(`offset_${ship.id}`, pinnedOffset.toString());
          localStorage.setItem(`wharf_stage_${ship.id}`, 'PORTFLOW');
          changeShipSpeed(ship.id, 0);

          const gatedShip = {
            ...ship,
            status: 'Queued',
            currentSpeed: 0,
            timeOffset: pinnedOffset
          };

          setActiveExports(prev => prev.map(s => s.id === ship.id ? gatedShip : s));
          fetch(`${API_BASE}/ticketing/${ship.rawId}/gate_in`, { method: 'POST' })
            .then(() => fetchTerminalQueue())
            .catch(() => {});

          addTerminalLog(`> GATE-IN: Consignment ${ship.id} arrived at Export Processing Zone. Launching 3D Customs & TOS Clearance.`, 'highlight');

          // Automatically launch mandatory 3D PortFlowModal if not already open
          if (!portFlowEvent && !truckSimEvent && !craneSimEvent && !assessmentConfig) {
            const sortedBatch = buildSortedPortBatch(gatedShip, { [ship.id]: gatedShip });
            setPortFlowEvent({
              batch: sortedBatch,
              event: sortedBatch[0],
              health: Number(ship.cargoHealth) || 100
            });
          }
          return;
        }

        if (ship.lastSegment !== currentIdx && progress < 1) {
          // Only step down single-segment Cruise Step (>1x and <1800x); let Checkpoint Warp (1800x) run to Gate-In/POD
          if ((ship.currentSpeed || 1) > 1 && (ship.currentSpeed || 1) < 1800) {
            changeShipSpeed(ship.id, 1);
          }
          setActiveExports(prev => prev.map(s => s.id === ship.id ? { ...s, lastSegment: currentIdx } : s));
        }
      }
    });
  }, [simTime, activeExports]);

  // --- ACTIONS ---
  const handleShipArrival = async (ship) => {
    setActiveExports(prev => prev.map(s => s.id === ship.id ? { ...s, status: 'Arrived' } : s));
    try {
      const res = await fetch(`${API_BASE}/ticketing/${ship.rawId}/arrive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: userId })
      });
      if (res.ok) {
        const data = await res.json();
        setResources(prev => ({ ...prev, reputation: data.reputation }));
        addTerminalLog(`> INBOUND: ${ship.id} successfully berthed at destination terminal.`, 'highlight');
        setNotification({ title: 'DELIVERY COMPLETE', message: `Cargo discharged successfully at ${ship.destination}. Operational reputation updated.`, type: 'success' });
        await fetchGameState(); 
      }
    } catch (e) { console.error("Arrival failed", e); }
  };

  useEffect(() => {
    activeExports.forEach(ship => {
      if (ship.status === 'Outbound') {
        const shipPersonalTime = Date.now() + (ship.timeOffset || 0);
        const elapsed = shipPersonalTime - ship.startTime;
        if (elapsed >= ship.duration) {
          changeShipSpeed(ship.id, 1); 
          handleShipArrival(ship);
        }
      }
    });
  }, [simTime, activeExports]);

  const handleLaunchRoute = async (e) => {
    e.preventDefault();
    if (!ticketForm.destination) {
      setNotification({ title: 'Missing Destination', message: 'Please select a valid destination market from the list.', type: 'error' });
      return;
    }

    if (isVgmOverload) {
      setNotification({
        title: 'VGM CRANE OVERLOAD',
        message: 'Payload exceeds 25,000 kg (25 Tons) per container. Increase TEU allocation or reduce gross cargo weight.',
        type: 'error'
      });
      return;
    }

    const payload = {
      cargo_name: ticketForm.cargo,
      weight_kg: Number(ticketForm.weight) || 5000, 
      destination_country: ticketForm.destination,
      scale: ticketForm.scale, 
      category: ticketForm.type,
      username: userId,
      departure_time: new Date(simTime).toISOString(),
      incoterm: ticketForm.incoterm || 'CIF',
      teu_count: activeTeuCount,
      vgm_status: vgmStatus
    };

    try {
      const res = await fetch(`${API_BASE}/ticketing/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const createdData = await res.json();
        if (createdData?.shipment_id) {
          const newShipKey = `TRK-${createdData.shipment_id}`;
          localStorage.setItem(`wharf_weight_${newShipKey}`, String(payload.weight_kg));
          localStorage.setItem(`wharf_teu_${newShipKey}`, String(payload.teu_count));
          localStorage.setItem(`wharf_incoterm_${newShipKey}`, String(payload.incoterm));
        }
        await fetchGameState(); 
        addTerminalLog(`> OUTBOUND: ${ticketForm.cargo} [${payload.incoterm} • ${payload.teu_count} TEU • ${payload.weight_kg.toLocaleString()} kg] dispatched to ${ticketForm.destination}.`, 'highlight');
        setTicketForm({ cargo: '', weight: '1500', destination: '', type: 'Perishable (Food)', scale: 'Global', incoterm: 'CIF', teuCount: 1 });
        
        const newShipsRes = await fetch(`${API_BASE}/admin/ticketing/active?username=${userId}`);
        await newShipsRes.json();
      } else {
        const errorData = await res.json();
        setNotification({ title: 'Launch Failed', message: `Server says: ${errorData.detail || "Unknown Error"}`, type: 'error' });
      }
    } catch (e) { 
      setNotification({ title: 'Connection Lost', message: 'Cannot reach FastAPI backend. Is your server running?', type: 'error' });
    }
  };

  const executeRelaunch = async (choice) => {
    if (!relaunchEvent) return;
    
    if (choice === 'REROUTE') {
      const nav = calculateNavigation(relaunchEvent);
      const startingHealth = parseFloat(nav.health) || 100;
      setAssessmentConfig({
        event: relaunchEvent,
        type: choice,
        health: startingHealth
      });
      return;
    }
    
    processAssessmentResult(relaunchEvent, choice, { success: true, finalHealth: Math.max(0, (parseFloat(calculateNavigation(relaunchEvent).health) || 100) - 15) });
  };

  const processAssessmentResult = async (activeEvent, choice, result) => {
    setAssessmentConfig(null);
    if (choice === 'REROUTE' || choice === 'WAIT') setRelaunchEvent(null);

    const shipPersonalTime = Date.now() + (activeEvent.timeOffset || 0);
    const progress = Math.min((shipPersonalTime - activeEvent.startTime) / activeEvent.duration, 1);
    const currentIdx = Math.floor(progress * ((activeEvent.waypoints?.length || 2) - 1));

    const nav = calculateNavigation(activeEvent);
    const startingHealth = parseFloat(nav.health) || 100;
    const healthPenalty = Math.round(startingHealth - result.finalHealth);

    try {
      const endpoint = (choice === 'REROUTE' || choice === 'WAIT') ? 'relaunch' : 'resolve_event';
      const res = await fetch(`${API_BASE}/ticketing/${activeEvent.rawId}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          username: userId, 
          choice: choice, 
          current_index: currentIdx,
          is_success: result.success,
          health_penalty: healthPenalty
        }) 
      });
      
      if (res.ok) {
        const data = await res.json();
        
        const penaltyMs = choice === 'WAIT' ? 172800000 : (choice === 'REROUTE' ? 86400000 : 0);
        const newDuration = activeEvent.duration + penaltyMs;
        const requiredElapsed = progress * newDuration;
        const newTimeOffset = requiredElapsed - Date.now() + activeEvent.startTime;
        localStorage.setItem(`offset_${activeEvent.id}`, newTimeOffset.toString());

        await fetchGameState(); 
        
        if (data.status !== 'Sheltered' && data.status !== 'Failed') {
          changeShipSpeed(activeEvent.id, 1); 
        }
        
        if (data.status === 'Failed') {
          setNotification({ title: "CONTRACT TERMINATED", message: "Vessel lost at sea. Cargo unrecoverable.", type: "error" });
        } else if (choice === 'RETREAT') {
          setNotification({ title: "TACTICAL RETREAT", message: `Fell back to safe node. Cargo Damage: -${healthPenalty}%.`, type: "warning" });
        } else if (choice === 'REROUTE' && result.success) {
          setNotification({ title: "REROUTE INITIATED", message: `New trajectory calculated. Damage taken: -${healthPenalty}%.`, type: "reroute" });
        } else if (choice === 'WAIT') {
          setNotification({ title: "ANCHOR DROPPED", message: "Vessel holding position. -15% Health due to delay.", type: "warning" });
        } else {
          setNotification({ title: "STORM BREACHED", message: `Pushed through anomaly. Cargo Damage: -${healthPenalty}%.`, type: "success" });
        }
      }
    } catch (e) { console.error(e); }
  };

  const weightKg = Number(ticketForm.weight) || 1500;

  // 🔥 MODULE 1: VGM 25-Ton (25,000 kg) Gantry Crane Rule & TEU Allocation
  const autoMinTeu = Math.max(1, Math.ceil(weightKg / 25000));
  const activeTeuCount = Math.max(1, Number(ticketForm.teuCount) || autoMinTeu);
  const weightPerTeu = weightKg / activeTeuCount;
  const isVgmOverload = weightPerTeu > 25000;
  const vgmStatus = isVgmOverload ? 'OVERLOAD' : 'VERIFIED';

  const INCOTERM_ADVISORY = {
    EXW: "EXW Advisory: Risk transfers at Origin Factory. 100% Trainee liability across inland truck haul & deep-sea transit.",
    FOB: "FOB Advisory: Supplier covers inland trucking to port; Trainee assumes risk once loaded aboard vessel at POL.",
    CIF: "CIF Advisory: Seller covers freight & marine insurance; underwriters absorb 80% of storm damage at sea.",
    DDP: "DDP Advisory: All-inclusive Door-to-Door forwarder coverage with pre-paid customs duties and full risk shield."
  };

  // 🔥 PRIVACY FILTER: Allow up to 6 active consignments (2 full 3-slot vessels or multi-destination batches)
  const MAX_ACTIVE_FLEET = 6;
  const myShips = activeExports.filter(ship => ship.commander === userId);
  const activeShipCount = myShips.filter(exp => exp.status !== 'Arrived' && exp.status !== 'Failed').length;
  const isFleetFull = activeShipCount >= MAX_ACTIVE_FLEET;

  const trackedShip = activeExports.find(s => s.id === selectedTrackingId) || myShips.find(s => s.status === 'Outbound') || activeExports[activeExports.length - 1];
  let trackedNav = null;
  let progress = 0;
  if (trackedShip) {
    trackedNav = calculateNavigation(trackedShip);
    progress = Math.min(((Date.now() + (trackedShip.timeOffset || 0)) - trackedShip.startTime) / trackedShip.duration, 1);
  }

  // Filtered options for Custom Destination Combobox
  const filteredDestinations = getOptions().filter(port =>
    port.toLowerCase().includes(destinationSearch.toLowerCase())
  );

  // Group user's pre-departure / port-staged consignments by destination (strictly isolated per destination, capped at 3/3)
  const consolidationBatches = React.useMemo(() => {
    const activeMine = activeExports.filter(s => {
      if (s.commander !== userId || s.status === 'Arrived' || s.status === 'Failed') return false;
      if (s.status === 'Queued' || s.status === 'Loading') return true;
      const elapsed = (Date.now() + (s.timeOffset || 0)) - s.startTime;
      const prog = s.duration > 0 ? elapsed / s.duration : 0;
      const gateThreshold = getGateInProgress(s.waypoints || []);
      return prog <= gateThreshold;
    });
    const grouped = {};
    activeMine.forEach(s => {
      if (!s.destination) return;
      if (!grouped[s.destination]) grouped[s.destination] = [];
      grouped[s.destination].push(s);
    });

    return Object.entries(grouped)
      .filter(([, list]) => list.length >= 1)
      .map(([dest, rawList]) => {
        const list = [...rawList]
          .sort((a, b) => (a.status === 'Loading' ? -1 : 1) - (b.status === 'Loading' ? -1 : 1) || a.rawId - b.rawId)
          .slice(0, 3);
        const portStagedShips = list.filter(s => s.status === 'Queued' || s.status === 'Loading');
        const isAtCustomsGate = portStagedShips.length > 0;
        let earliestRemaining = null;

        portStagedShips.forEach(s => {
          const qItem = terminalQueueData.ranked_queue?.find(q => q.ship_id === s.id);
          if (qItem && typeof qItem.cutoff_remaining_sec === 'number') {
            earliestRemaining =
              earliestRemaining === null
                ? qItem.cutoff_remaining_sec
                : Math.min(earliestRemaining, qItem.cutoff_remaining_sec);
          } else if (s.status === 'Loading') {
            earliestRemaining = 0;
          }
        });

        return {
          destination: dest,
          shipments: list,
          portStagedCount: portStagedShips.length,
          isAtCustomsGate,
          count: list.length,
          remainingSec: earliestRemaining
        };
      });
  }, [activeExports, userId, terminalQueueData.ranked_queue, consolidationNowMs]);

  const handleAddCargoToBatch = (destName) => {
    const targetTier = getPortTier(destName);
    setTicketForm(prev => ({
      ...prev,
      scale: targetTier,
      destination: destName
    }));
    setDestinationSearch(destName);
    setActivePanel('export');
  };

  const handleOpenBatchClearance = (batchShipments) => {
    if (!batchShipments || batchShipments.length === 0) return;
    const sortedBatch = buildSortedPortBatch(batchShipments[0]);
    const health = Number(sortedBatch[0]?.cargoHealth) || 100;
    setPortFlowEvent({
      batch: sortedBatch,
      event: sortedBatch[0],
      health
    });
  };

  // --- RENDER ---
  return (
    <div className={`sim-wrapper ${isLightMode ? 'light-mode' : ''}`}>
      
      {/* 🔥 The subtle radar hex-grid over the map */}
      <div className="radar-grid-overlay"></div>

      <div className="climate-overlay"></div>

      {/* Deliverable 5: Contextual Auto-Follow Feedback Toast */}
      {manualPanToast && !isAutoFollow && (
        <div className="manual-pan-toast">
          <span className="toast-status-dot"></span>
          <span className="toast-text">
            Manual Pan Engaged — Click Target Card or <strong>[Re-Center]</strong> to Resume Tracking
          </span>
          <button
            type="button"
            className="btn-recenter-toast"
            onClick={() => {
              setIsAutoFollow(true);
              setManualPanToast(false);
            }}
          >
            Re-Center
          </button>
          <button
            type="button"
            className="btn-dismiss-toast"
            onClick={() => setManualPanToast(false)}
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 🔥 Top-Left Controls: Exit Button & Tactical Dispatch Beacon */}
      {!isAutoFollow && (
        <div style={{ position: 'absolute', top: '20px', left: '20px', zIndex: 1000, display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button className="sim-exit-btn" style={{ position: 'static' }} onClick={() => setShowExitModal(true)} title="Exit Simulation">
            <LogoutIcon/>
          </button>
          
          <button
            type="button"
            className="sim-dispatch-beacon-btn"
            onClick={() => setIsDispatchPopoverOpen(!isDispatchPopoverOpen)}
            title="Tactical Evaluation Pending"
            style={{
              position: 'relative',
              width: '42px',
              height: '42px',
              borderRadius: '8px',
              background: 'rgba(15, 23, 42, 0.88)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              color: '#38bdf8',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 16px rgba(0, 0, 0, 0.55)'
            }}
          >
            <Radio size={20} />
            <span style={{
              position: 'absolute',
              top: '6px',
              right: '6px',
              width: '8px',
              height: '8px',
              backgroundColor: '#38bdf8',
              borderRadius: '50%',
              boxShadow: '0 0 10px #38bdf8'
            }} />
          </button>
        </div>
      )}

      {/* THE ULTIMATE 2D TOS OPERATIONS CONSOLE */}
      {!isAutoFollow && (
        <>
          <div className="tos-ops-console">
            <div className="tos-ops-header" onClick={() => setIsTosConsoleExpanded(!isTosConsoleExpanded)} style={{ cursor: 'pointer' }}>
              <span>DAVAO PORT TOS <span className="sub">• CORE OPERATIONS CONSOLE</span></span>
              <ChevronDown size={14} style={{ transform: isTosConsoleExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease', color: 'var(--accent-blue)' }} />
            </div>
            
            <div className="tos-ops-metrics">
              <div 
                className="metric risk-metric-btn" 
                onClick={() => setIsWeatherModalOpen(true)}
                title="View Macro-Climate Forecast"
              >
                <span className="label">GLOBAL RISK:</span>
                <span 
                  className="value" 
                  style={{ 
                    color: globalWeather === 'CYCLONE' ? '#ef4444' : globalWeather === 'DETERIORATING' ? '#f1c40f' : '#2ecc71',
                    textShadow: `0 0 10px ${globalWeather === 'CYCLONE' ? 'rgba(239, 68, 68, 0.4)' : globalWeather === 'DETERIORATING' ? 'rgba(241, 196, 15, 0.4)' : 'rgba(46, 204, 113, 0.4)'}`
                  }}
                >
                  {globalWeather}
                </span>
              </div>
              <div className="metric">
                <span className="label">TIME:</span>
                <span className="value" style={{ color: '#38bdf8' }}>{missionTime}</span>
              </div>
              <div className="metric">
                <span className="label">REP:</span>
                <span className="value blue">{resources.reputation}</span>
              </div>
              <div className="metric">
                <span className="label">ACTIVE SHIPMENTS:</span>
                <span className="value">{activeShipCount}</span>
              </div>
            </div>

            <div className={`tos-ops-expandable ${isTosConsoleExpanded ? 'expanded' : 'collapsed'}`}>
              
              {/* VESSEL CONSOLIDATION INTEGRATED (UNIFIED 3-CASE ENGINE) */}
              {consolidationBatches.length > 0 && (() => {
                const activeBatch =
                  consolidationBatches.find(b => b.destination === selectedBatchDest) ||
                  consolidationBatches[0];
                const isBatchOnBerth = activeBatch.shipments.some(s => s.status === 'Loading');
                const queuedOnlyInBatch = activeBatch.shipments.filter(s => s.status === 'Queued');
                const hasTimer = !isBatchOnBerth && queuedOnlyInBatch.length > 0 && typeof activeBatch.remainingSec === 'number';
                const mins = hasTimer ? Math.floor(activeBatch.remainingSec / 60).toString().padStart(2, '0') : '--';
                const secs = hasTimer ? (activeBatch.remainingSec % 60).toString().padStart(2, '0') : '--';
                const berthDest = terminalQueueData.active_berth?.destination;
                const isBerthLockedToOtherDest = Boolean(berthDest && berthDest !== activeBatch.destination);

                // Plain-English live rule explanation for the student
                let liveRuleExplanation = '';
                if (isBatchOnBerth) {
                  liveRuleExplanation = `Berth 02 locked to ${activeBatch.destination} (${activeBatch.portStagedCount}/${activeBatch.count} ready). Complete 3D Clearance or sail vessel.`;
                } else if (isBerthLockedToOtherDest) {
                  liveRuleExplanation = `Berth 02 busy with ${berthDest}. Open 3D Clearance to audit Min-Heap queue rank.`;
                } else if (activeBatch.isAtCustomsGate) {
                  liveRuleExplanation = `${activeBatch.portStagedCount}/${activeBatch.count} consignment(s) at Export Zone Gate — Open 3D Clearance to process TKT-01 to TKT-05.`;
                } else if (activeBatch.count > 1) {
                  liveRuleExplanation = `Consolidated ${activeBatch.count}/3 slots to ${activeBatch.destination} — sails together after 3D Customs Clearance.`;
                } else {
                  liveRuleExplanation = `Single destination manifest — add up to 2 more cargos to ${activeBatch.destination} or open 3D Clearance at Gate-In.`;
                }

                const isPrimaryDisabled = !activeBatch.isAtCustomsGate;

                return (
                  <div className="tos-ops-consolidation">
                    {consolidationBatches.length > 1 && (
                      <div style={{ display: 'flex', gap: '4px', marginBottom: '8px', flexWrap: 'wrap' }}>
                        {consolidationBatches.map(b => (
                          <button
                            key={b.destination}
                            type="button"
                            onClick={() => setSelectedBatchDest(b.destination)}
                            style={{
                              padding: '2px 6px',
                              fontSize: '10px',
                              fontFamily: 'var(--font-mono)',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              border: b.destination === activeBatch.destination ? '1px solid #38bdf8' : '1px solid rgba(148,163,184,0.25)',
                              background: b.destination === activeBatch.destination ? 'rgba(56,189,248,0.18)' : 'rgba(15,23,42,0.6)',
                              color: b.destination === activeBatch.destination ? '#38bdf8' : '#94a3b8'
                            }}
                          >
                            {b.destination.toUpperCase()} ({b.count}/3)
                          </button>
                        ))}
                      </div>
                    )}

                    <div
                      style={{
                        fontSize: '10px',
                        color: '#94a3b8',
                        background: 'rgba(15, 23, 42, 0.65)',
                        borderLeft: '2px solid #38bdf8',
                        padding: '4px 8px',
                        marginBottom: '8px',
                        borderRadius: '0 4px 4px 0'
                      }}
                    >
                      {liveRuleExplanation}
                    </div>

                    <div key={activeBatch.destination} className="consolidation-batch-inner">
                      <div className="consolidation-top">
                        <span className="consolidation-dest">BATCH: {activeBatch.destination.toUpperCase()}</span>
                        {isBatchOnBerth ? (
                          <span
                            className="consolidation-timer"
                            style={{
                              color: '#38bdf8',
                              borderColor: 'rgba(56, 189, 248, 0.45)',
                              background: 'rgba(56, 189, 248, 0.14)'
                            }}
                          >
                            ON BERTH 02 • LOADING
                          </span>
                        ) : hasTimer ? (
                          <span className="consolidation-timer">Closes in {mins}:{secs}</span>
                        ) : (
                          <span
                            className="consolidation-timer"
                            style={{
                              color: '#2ecc71',
                              borderColor: 'rgba(46, 204, 113, 0.35)',
                              background: 'rgba(46, 204, 113, 0.1)'
                            }}
                          >
                            EN ROUTE TO GATE
                          </span>
                        )}
                      </div>
                      <div className="consolidation-mid">
                        <span>Manifest: <strong className="slots">{activeBatch.count} / 3</strong> Slots</span>
                        <span className="manifest-ids">{activeBatch.shipments.map(s => s.id).join(', ')}</span>
                      </div>
                      <div className="consolidation-actions">
                        <button
                          type="button"
                          className="btn-add-cargo"
                          disabled={activeBatch.count >= 3 || isBatchOnBerth}
                          style={{
                            opacity: activeBatch.count >= 3 || isBatchOnBerth ? 0.45 : 1,
                            cursor: activeBatch.count >= 3 || isBatchOnBerth ? 'not-allowed' : 'pointer'
                          }}
                          onClick={() => handleAddCargoToBatch(activeBatch.destination)}
                        >
                          {isBatchOnBerth ? '[BERTH LOCKED]' : activeBatch.count >= 3 ? '[MANIFEST FULL]' : '[+ ADD CARGO]'}
                        </button>
                        <button
                          type="button"
                          className="btn-dispatch-batch"
                          disabled={isPrimaryDisabled}
                          style={{
                            opacity: isPrimaryDisabled ? 0.45 : 1,
                            cursor: isPrimaryDisabled ? 'not-allowed' : 'pointer',
                            borderColor: activeBatch.isAtCustomsGate ? '#38bdf8' : undefined,
                            color: activeBatch.isAtCustomsGate ? '#38bdf8' : undefined
                          }}
                          onClick={() => {
                            if (isBatchOnBerth) {
                              handleGlobalExpressDispatch(activeBatch.destination);
                            } else {
                              handleOpenBatchClearance(activeBatch.shipments);
                            }
                          }}
                        >
                          {isBatchOnBerth
                            ? '[SAIL VESSEL NOW]'
                            : !activeBatch.isAtCustomsGate
                            ? '[AWAITING GATE-IN]'
                            : '[OPEN 3D CLEARANCE]'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

            </div> {/* END .tos-ops-expandable */}
          </div>
          
          <WeatherHUD 
            onWeatherUpdate={setGlobalWeather}
            onTimeUpdate={setMissionTime}
            syncTrigger={weatherSyncTrigger} 
            isOpen={isWeatherModalOpen}
            onOpen={() => setIsWeatherModalOpen(true)}
            onClose={() => setIsWeatherModalOpen(false)} 
          />
        </>
      )}

      {showExitModal && (
        <div className="modal-overlay session-confirm-overlay" onClick={() => setShowExitModal(false)}>
          <section
            className="confirmation-modal simulation-exit-modal session-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="simulation-exit-title"
            aria-describedby="simulation-exit-description"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="session-confirm-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M10 17l5-5-5-5M15 12H3m9-8h6a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-6" />
              </svg>
            </span>
            <h3 id="simulation-exit-title">Leave the simulation?</h3>
            <p id="simulation-exit-description">
              You are signed in as <strong>{userId}</strong>. Return to the Command Center?
            </p>
            <span className="session-confirm-badge"><i /> Active session · Simulation workspace</span>
            <div className="session-confirm-actions">
              <button type="button" className="session-confirm-cancel" onClick={() => setShowExitModal(false)}>
                Stay in simulation
              </button>
              <button type="button" className="session-confirm-action" onClick={() => navigate('/dashboard')}>
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M10 17l5-5-5-5M15 12H3m9-8h6a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-6" />
                </svg>
                Exit simulation
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 🎓 INSTRUCTOR VESSEL ASSESSMENT SIMULATOR */}
      {instructorEvalScenario && (
        <VesselAssessmentSim
          scenario={instructorEvalScenario}
          username={userId}
          onExit={() => setInstructorEvalScenario(null)}
        />
      )}

      {/* TACTICAL SCENARIO DISPATCH CENTER */}
      {isDispatchPopoverOpen && (() => {
        const availableScenarios = scenariosList.length > 0
          ? scenariosList
          : activeScenario
          ? [{ ...activeScenario, id: activeScenario.id || 'SCN-1', status: 'new' }]
          : [];
        const selectedScenario =
          availableScenarios.find((s) => s.id === selectedScenarioId) || availableScenarios[0] || null;

        const resolveWeatherLabel = (weatherVal) => {
          if (weatherVal === 'Cyclone Imminent' || weatherVal === 'Storm') return 'Cyclone';
          if (weatherVal === 'Deteriorating' || weatherVal === 'Rough') return 'Rough';
          return 'Calm';
        };

        return (
          <div ref={dispatchPopoverRef} className="sim-dispatch-popover">
            <div className="tdc-header">
              <div className="tdc-title-wrapper">
                <span className="tdc-signal-icon">
                  <Radio size={18} />
                </span>
                <h2>TACTICAL DISPATCH CENTER</h2>
              </div>
              <button
                className="tdc-close-btn"
                type="button"
                onClick={() => setIsDispatchPopoverOpen(false)}
                aria-label="Close Tactical Dispatch Center"
              >
                <X size={18} />
              </button>
            </div>

            {availableScenarios.length === 0 ? (
              <div style={{ padding: '40px 28px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, textAlign: 'center', gap: '12px' }}>
                <Bell color="#94a3b8" size={28} />
                <h3 style={{ margin: 0, color: '#94a3b8', fontSize: '14px', fontFamily: 'var(--font-mono)' }}>
                  STANDBY • NO DISPATCH
                </h3>
                <p style={{ margin: 0, color: '#cbd5e1', fontSize: '13px', maxWidth: '420px', lineHeight: 1.5 }}>
                  No tactical assessment scenario is currently deployed. Standing by for mission dispatch from the Instructor Portal.
                </p>
                <button
                  className="tdc-btn secondary"
                  type="button"
                  onClick={() => setIsDispatchPopoverOpen(false)}
                  style={{ marginTop: '8px' }}
                >
                  Dismiss <X size={14} />
                </button>
              </div>
            ) : (
              <div className="tdc-workspace">
                {/* LEFT PANE: ACTIVE ASSESSMENTS */}
                <div className="tdc-assessments-panel">
                  <span className="tdc-panel-label">ACTIVE ASSESSMENTS ({availableScenarios.length})</span>
                  <div className="tdc-assessments-list">
                    {availableScenarios.map((scenario) => {
                      const isSelected = selectedScenario?.id === scenario.id;
                      const statusKey = (scenario.status || 'new').toLowerCase();
                      return (
                        <button
                          key={scenario.id}
                          type="button"
                          className={`tdc-assessment-card status-${statusKey} ${isSelected ? 'active' : ''}`}
                          onClick={() => setSelectedScenarioId(scenario.id)}
                        >
                          <div className="tdc-card-header">
                            <h4 className="tdc-card-title">{scenario.name}</h4>
                            <span className={`tdc-status-badge ${statusKey}`}>
                              {statusKey === 'completed' ? 'COMPLETED' : statusKey === 'ongoing' ? 'ONGOING' : 'NEW'}
                            </span>
                          </div>
                          <span className="tdc-card-meta">
                            {resolveWeatherLabel(scenario.configuration?.weather)} • {scenario.configuration?.time_limit_minutes || 6} min
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* RIGHT PANE: SELECTED ASSESSMENT DETAILS */}
                <div className="tdc-details-panel">
                  {selectedScenario && (
                    <>
                      <div className="tdc-detail-card">
                        <div className="tdc-detail-header">
                          <h3>{selectedScenario.name}</h3>
                        </div>

                        <div className="tdc-detail-scroller">
                          <div className="tdc-section">
                            <span className="tdc-section-title">OBJECTIVES</span>
                            <ul className="tdc-objectives-list">
                              <li>Manual 3D Bridge Helm Navigation</li>
                              <li>Min Hull Health: {selectedScenario.configuration?.minimum_hull_health || 80}%</li>
                              <li>Max Entry Speed: {selectedScenario.configuration?.max_breakwater_speed || 8} KTS</li>
                            </ul>
                          </div>

                          <div className="tdc-section">
                            <span className="tdc-section-title">PARAMETERS</span>
                            <div className="tdc-params-grid">
                              <div className="tdc-param-item">
                                <span className="value">{resolveWeatherLabel(selectedScenario.configuration?.weather)}</span>
                                <span className="label">Hazard</span>
                              </div>
                              <div className="tdc-param-item">
                                <span className="value">{selectedScenario.configuration?.time_limit_minutes || 6}</span>
                                <span className="label">Minutes</span>
                              </div>
                              <div className="tdc-param-item">
                                <span className="value">{selectedScenario.configuration?.questions?.length || 1}</span>
                                <span className="label">Checkpoints</span>
                              </div>
                              <div className="tdc-param-item">
                                <span className="value">Instructor:</span>
                                <span className="label">{selectedScenario.configuration?.instructor || 'Assigned'}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="tdc-footer-actions">
                        <div className="tdc-button-group">
                          <button
                            type="button"
                            className="tdc-btn primary"
                            onClick={() => {
                              setScenariosList((prev) =>
                                prev.map((item) =>
                                  item.id === selectedScenario.id && item.status === 'new'
                                    ? { ...item, status: 'ongoing' }
                                    : item
                                )
                              );
                              setIsDispatchPopoverOpen(false);
                              setInstructorEvalScenario(selectedScenario);
                            }}
                          >
                            ENTER EVALUATION MODE <Compass size={15} />
                          </button>
                          <button
                            className="tdc-btn secondary"
                            type="button"
                            onClick={() => setIsDispatchPopoverOpen(false)}
                          >
                            Dismiss <X size={14} />
                          </button>
                        </div>
                        <span className="tdc-sync-tag">
                          <span className="tdc-sync-dot"></span> Multiplayer Sync: Active
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 🚛 3D INLAND TRUCK SIMULATOR (Warehouse -> Port Terminal) */}
      {truckSimEvent && (() => {
        const activeShip = truckSimEvent.event;
        const gateInRatio = getGateInProgress(activeShip.waypoints || []);
        const targetGateInTime = activeShip.startTime + (activeShip.duration * gateInRatio);
        const remainingMs = Math.max(0, targetGateInTime - (Date.now() + (activeShip.timeOffset || 0)));
        const remainingSeconds = Math.max(15, Math.ceil(remainingMs / 1000));

        return (
        <TruckHaul3D
          shipId={activeShip.id || `TRK-${activeShip.rawId}`}
          weatherState={globalWeather}
          cargo={activeShip.cargo}
          category={activeShip.category}
          weightKg={activeShip.weightKg}
          teuCount={activeShip.teu_count}
          originHub={
            activeShip.category && activeShip.category.includes('Perishable')
              ? 'Central Cold Storage'
              : 'Panabo North Facility'
          }
          initialHealth={truckSimEvent.health}
          remainingSeconds={remainingSeconds}
          onExit={() => {
            changeShipSpeed(truckSimEvent.event.id, 1);
            setTruckSimEvent(null);
          }}
          onComplete={(result) => {
            const activeShip = truckSimEvent.event;
            setTruckSimEvent(null);

            if (result.success) {
              // Advance shipment to exact Export Processing Zone waypoint progress
              const gateProgress = getGateInProgress(activeShip.waypoints || []);
              const targetElapsed = activeShip.duration * gateProgress;
              const newOffset = targetElapsed - (Date.now() - activeShip.startTime);
              localStorage.setItem(`offset_${activeShip.id}`, newOffset.toString());

              fetch(`${API_BASE}/ticketing/${activeShip.rawId}/gate_in`, { method: 'POST' })
                .then((res) => res.json())
                .then((data) => {
                  fetchTerminalQueue();
                  const nextStatus = data.status === 'Loading' ? 'Loading' : 'Queued';
                  const updatedShip = {
                    ...activeShip,
                    timeOffset: newOffset,
                    cargoHealth: result.finalHealth,
                    status: nextStatus
                  };
                  setActiveExports((prev) =>
                    prev.map((s) => (s.id === activeShip.id ? updatedShip : s))
                  );
                  localStorage.setItem(`wharf_stage_${activeShip.id}`, 'PORTFLOW');
                  changeShipSpeed(activeShip.id, 0);
                  const sortedBatch = buildSortedPortBatch(updatedShip, {
                    [activeShip.id]: updatedShip
                  });
                  addTerminalLog(
                    `> GATE-IN: ${activeShip.id} entered Export Processing Zone (${nextStatus.toUpperCase()}). Batch size: ${sortedBatch.length} bound for ${activeShip.destination}.`,
                    'highlight'
                  );
                  setPortFlowEvent({
                    batch: sortedBatch,
                    event: sortedBatch[0],
                    health: result.finalHealth
                  });
                });
            } else {
              processAssessmentResult(activeShip, 'PUSH', result);
            }
          }}
        />
        );
      })()}

      {/* 🎫 PHASE B: PORTFLOW PCS/TOS 5-TICKET CLEARANCE WORKFLOW */}
      {portFlowEvent && (() => {
        const activeBatch = portFlowEvent.batch || (portFlowEvent.event ? [portFlowEvent.event] : []);
        return (
          <PortFlowModal
            shipmentBatch={activeBatch}
            shipment={activeBatch[0]}
            initialHealth={portFlowEvent.health}
            weatherState={globalWeather}
            onClose={() => {
              activeBatch.forEach((s) => changeShipSpeed(s.id, 1));
              setPortFlowEvent(null);
            }}
            onComplete={(result) => {
              const completedBatch = result.shipmentBatch || activeBatch;
              const rootShip = completedBatch[0];
              setPortFlowEvent(null);

              const slots = result.stowageSlots || [
                result.stowageSlot || 'BAY 04 • ROW 02 • TIER 82'
              ];

              completedBatch.forEach((bShip, idx) => {
                localStorage.setItem(`wharf_stage_${bShip.id}`, 'QUAYSIDE_CRANE');
                localStorage.setItem(`wharf_stowage_${bShip.id}`, slots[idx] || slots[0]);
                localStorage.setItem(`wharf_stowage_batch_${bShip.id}`, JSON.stringify(slots));
              });

              addTerminalLog(
                `> QUAYSIDE: Batch stowage locked (${completedBatch.length} container${
                  completedBatch.length > 1 ? 's' : ''
                } • ${slots.join(' | ')}). Launching STS multi-lift crane sequence.`,
                'highlight'
              );
              setCraneSimEvent({
                batch: completedBatch,
                event: rootShip,
                health: result.finalHealth,
                stowageSlots: slots,
                stowageSlot: slots[0]
              });
            }}
          />
        );
      })()}

      {/* 🏗️ PHASE C: 3D QUAYSIDE GANTRY CRANE CONTAINER LOADING SIMULATION */}
      {craneSimEvent && (() => {
        const craneBatch = craneSimEvent.batch || (craneSimEvent.event ? [craneSimEvent.event] : []);
        const rootShip = craneBatch[0];
        return (
          <PortTerminal3D
            shipmentBatch={craneBatch}
            shipment={rootShip}
            stowageSlots={craneSimEvent.stowageSlots || [craneSimEvent.stowageSlot]}
            stowageSlot={craneSimEvent.stowageSlot}
            initialHealth={craneSimEvent.health}
            weatherState={globalWeather}
            onExit={() => {
              craneBatch.forEach((s) => changeShipSpeed(s.id, 1));
              setCraneSimEvent(null);
            }}
            onComplete={(result) => {
              setCraneSimEvent(null);

              // Synchronize Timers on Gantry Departure directly at DAVAO_PORT sea waypoint
              const updatedMap = {};
              const masterDuration = rootShip.duration;
              const masterStartTime = rootShip.startTime;
              const rootWps = rootShip.waypoints || [];
              const rootTotalSegs = Math.max(rootWps.length - 1, 1);
              const rootPortIdx = rootWps.findIndex(
                wp => Math.abs(wp[0] - 7.2808) < 0.02 && Math.abs(wp[1] - 125.7811) < 0.02
              );
              const seaStartProgress = rootPortIdx > 0 ? (rootPortIdx / rootTotalSegs) + 0.002 : 0.31;
              const targetElapsed = masterDuration * seaStartProgress;
              const masterOffset = targetElapsed - (Date.now() - masterStartTime);

              craneBatch.forEach((bShip) => {
                localStorage.setItem(`offset_${bShip.id}`, masterOffset.toString());
                localStorage.setItem(`wharf_stage_${bShip.id}`, 'OCEAN_TRANSIT');
                localStorage.setItem(`speed_${bShip.id}`, '1');

                updatedMap[bShip.id] = {
                  ...bShip,
                  status: 'Outbound',
                  duration: masterDuration,
                  startTime: masterStartTime,
                  timeOffset: masterOffset,
                  currentSpeed: 1,
                  cargoHealth: result.finalHealth
                };
              });

              setActiveExports((prev) =>
                prev.map((s) => (updatedMap[s.id] ? updatedMap[s.id] : s))
              );

              addTerminalLog(
                `> DEPARTURE: Consolidated batch (${craneBatch
                  .map((s) => s.id)
                  .join(', ')}) loaded aboard MV Wharf-Alpha. Underway to ${rootShip.destination}.`,
                'highlight'
              );

              // Release terminal berth lock for all batch consignments
              craneBatch.forEach((bShip) => {
                fetch(`${API_BASE}/ticketing/${bShip.rawId}/release_berth`, { method: 'POST' });
              });

              // Launch 3D Ocean Vessel Stage anchored to the Root (#1) vessel with full batch attached
              const updatedRoot = updatedMap[rootShip.id] || rootShip;
              const fullBatch = craneBatch.map(s => updatedMap[s.id] || s);
              setUseLegacyQuiz(false);
              setAssessmentConfig({
                event: updatedRoot,
                batch: fullBatch,
                type: 'PUSH',
                health: result.finalHealth
              });
            }}
          />
        );
      })()}

      {/* 🧠 3D HELM SIMULATOR (With Non-Destructive Toggle to Legacy Quiz) */}
      
      {assessmentConfig && (() => {
        const activeShip = assessmentConfig.event;
        return useLegacyQuiz ? (
          <AssessmentModal 
            mode={assessmentConfig.type} 
            cargo={activeShip.cargo}
            initialHealth={assessmentConfig.health}
            onComplete={(result) => processAssessmentResult(activeShip, assessmentConfig.type, result)}
          />
        ) : (
          <VesselHelm3D
            mode={assessmentConfig.type}
            weatherState={globalWeather}
            destination={assessmentConfig.event.destination}
            departureTime={assessmentConfig.event.startTime}
            totalDurationMs={assessmentConfig.event.duration}
            timeOffset={assessmentConfig.event.timeOffset || 0}
            cargo={assessmentConfig.event.cargo}
            category={assessmentConfig.event.category}
            weightKg={assessmentConfig.event.weightKg}
            teuCount={assessmentConfig.event.teu_count}
            batch={assessmentConfig.batch}
            initialHealth={assessmentConfig.health}
            onComplete={(result) => {
              if (assessmentConfig.type === 'REROUTE') {
                processAssessmentResult(assessmentConfig.event, assessmentConfig.type, result);
                return;
              }

              const activeShip = assessmentConfig.event;
              const finalBatch = assessmentConfig.batch || [activeShip];
              const finalHealthVal = result?.finalHealth ?? assessmentConfig.health ?? 100;
              setAssessmentConfig(null);

              // 🔥 OBJECTIVE 2: Unified Batch Arrival & Discharge
              const updatedMap = {};
              
              finalBatch.forEach(bShip => {
                const targetElapsed = bShip.duration;
                const newOffset = targetElapsed - (Date.now() - bShip.startTime);
                localStorage.setItem(`offset_${bShip.id}`, newOffset.toString());

                const shipKey = bShip.id;
                [
                  `wharf_stage_${shipKey}`,
                  `wharf_stowage_${shipKey}`,
                  `wharf_portflow_step_${shipKey}`,
                  `wharf_portflow_done_${shipKey}`,
                  `wharf_truck_${shipKey}_x`,
                  `wharf_truck_${shipKey}_z`,
                  `wharf_truck_${shipKey}_wp`,
                  `wharf_truck_${shipKey}_laps`,
                  `wharf_truck_${shipKey}_cab_hdg`,
                  `wharf_truck_${shipKey}_trl_hdg`
                ].forEach((k) => localStorage.removeItem(k));

                updatedMap[bShip.id] = {
                  ...bShip,
                  timeOffset: newOffset,
                  cargoHealth: finalHealthVal
                };
              });

              setActiveExports((prev) =>
                prev.map((s) => (updatedMap[s.id] ? updatedMap[s.id] : s))
              );

              const batchIds = finalBatch.map(s => s.id).join(', ');
              addTerminalLog(
                `> ARRIVAL: MV Wharf-Alpha berthed at ${activeShip.destination}. Discharged batch (${batchIds}) successfully.`,
                'highlight'
              );

              // Directly record delivery in database and update reputation for the ENTIRE batch
              finalBatch.forEach(bShip => {
                handleShipArrival(updatedMap[bShip.id] || bShip);
              });
            }}
            onSwitchToQuiz={() => setUseLegacyQuiz(true)}
            onExit={() => {
              changeShipSpeed(assessmentConfig.event.id, 1);
              setAssessmentConfig(null);
            }}
          />
        );
      })()}

      {/* 📊 PHASE D DEBRIEF TEMPORARILY DISABLED (Pending team consensus)
      {debriefEvent && (
        <VoyageDebriefModal
          shipment={debriefEvent.event}
          initialHealth={debriefEvent.initialHealth || 100}
          finalHealth={debriefEvent.health || 100}
          weatherState={globalWeather}
          onClose={() => setDebriefEvent(null)}
          onDischargeComplete={() => setDebriefEvent(null)}
        />
      )}
      */}
  
      {/* Mayday Modal Decommissioned — Handled via Autonomous Weather & Telematics */}

      {/* 🧭 PHASE 2: THE TACTICAL RELAUNCH MODAL */}
      {relaunchEvent && (
        <div className="modal-overlay" style={{ zIndex: 10000 }}>
          <div className="chaos-modal" style={{ borderTopColor: '#38bdf8', boxShadow: '0 20px 50px rgba(0,0,0,0.5), 0 0 40px rgba(56, 189, 248, 0.15)' }}>
            <h1 className="warning-title" style={{ color: '#38bdf8' }}>TACTICAL RELAUNCH</h1>
            <p style={{ color: '#94a3b8', marginBottom: '30px', fontSize: '14px' }}>Vessel <strong style={{color: '#fff'}}>{relaunchEvent.cargo}</strong> is holding position.</p>
            
            <div className="chaos-actions">
              <button className="btn-push info-btn" onClick={() => executeRelaunch('REROUTE')} style={{ flex: 1 }}>
                REROUTE 
                <span className="btn-subtext">Safe Channel Bypass<br/>Navigation Delay: +1 Day</span>
              </button>
              
              <button className="btn-push neutral-btn" onClick={() => executeRelaunch('WAIT')} style={{ flex: 1 }}>
                WAIT IT OUT 
                <span className="btn-subtext">Hold Position (Free)<br/>Delay: +2 Days</span>
              </button>
            </div>
            
            <button className="btn-cancel-tactical" onClick={() => setRelaunchEvent(null)}>CANCEL OPERATIONS</button>
          </div>
        </div>
      )}
      
      {notification && (
        <div className="modal-overlay" style={{ zIndex: 10000 }}>
          <div className={`custom-notification ${notification.type}`}>
            <div className="notif-header">
              <span className="notif-icon" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: notification.type === 'success' ? 'var(--accent-green)' : 'var(--accent-warning)' }}>
                {notification.type === 'success' ? <CheckCircle2 size={20} /> : <AlertTriangle size={20} />}
              </span>
              <h3>{notification.title}</h3>
            </div>
            <p className="notif-message">{notification.message}</p>
            <button className="notif-ack-btn" onClick={() => setNotification(null)}>COMMAND ACKNOWLEDGED</button>
          </div>
        </div>
      )}

      {/* Deliverable 4: Animated Slide-Over Drawer */}
      <aside className={`floating-side-panel ${activePanel ? 'is-open' : ''}`}>
        
        {/* 📍 MASTER TRACKING PANEL (List & Detail View) */}
        {activePanel === 'tracking' && (
          <>
            {!selectedTrackingId ? (
              <>
                <div className="panel-header">
                  <h3>Live Fleet Tracking</h3>
                  <span className="badge docked">{activeShipCount} Active</span>
                </div>
                
                <div className="status-filters">
                  <button className={`filter-pill ${fleetFilter === 'ALL' ? 'active' : ''}`} onClick={() => setFleetFilter('ALL')}>ALL</button>
                  <button className={`filter-pill ${fleetFilter === 'OUTBOUND' ? 'active' : ''}`} onClick={() => setFleetFilter('OUTBOUND')}>OUTBOUND</button>
                  <button className={`filter-pill ${fleetFilter === 'ARRIVED' ? 'active' : ''}`} onClick={() => setFleetFilter('ARRIVED')}>ARRIVED</button>
                  <button className={`filter-pill ${fleetFilter === 'EXCEPTIONS' ? 'active' : ''}`} onClick={() => setFleetFilter('EXCEPTIONS')}>EXCEPTIONS</button>
                </div>
                
                <div className="traffic-list" style={{ marginTop: '10px' }}>
                  {myShips.length === 0 ? (
                    <p style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: '20px', fontFamily: 'var(--font-sans)', fontSize: '13px' }}>No active logistics orders.</p>
                  ) : (
                    [...myShips]
                      .filter(ship => {
                        if (fleetFilter === 'ALL') return true;
                        if (fleetFilter === 'EXCEPTIONS') return ship.status === 'Failed' || ship.status === 'Sheltered';
                        return ship.status.toUpperCase() === fleetFilter;
                      })
                      .sort((a, b) => b.rawId - a.rawId)
                      .map(ship => {
                        return (
                          <div 
                            className="upgrade-card" 
                            key={ship.id} 
                            onClick={() => {
                              setSelectedTrackingId(ship.id);
                              if (ship.status === 'Outbound') {
                                setIsAutoFollow(true);
                                setManualPanToast(false);
                              }
                            }}
                            style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '8px' }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                              <div>
                                <h4 style={{ margin: '0 0 4px 0', color: 'var(--accent-blue)', textTransform: 'uppercase', fontFamily: 'var(--font-sans)', fontWeight: 700 }}>{ship.cargo}</h4>
                                <p style={{ margin: 0, fontSize: '11px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>{ship.id} • {ship.destination}</p>
                              </div>
                              <span className={`badge ${ship.status === 'Arrived' ? 'docked' : (ship.status === 'Queued' ? 'warning' : (ship.status === 'Failed' || ship.status === 'Sheltered' ? 'failed' : 'outbound'))}`}>
                                {ship.status === 'Queued'
                                  ? '3D CLEARANCE REQ'
                                  : ship.status === 'Loading'
                                  ? 'BERTH 02 • READY'
                                  : ship.status}
                              </span>
                            </div>

                            </div>
                        );
                      })
                  )}
                </div>
              </>
            ) : (
              trackedShip && trackedNav && (() => {
                return (
                <>
                  <div className="panel-header" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '12px', marginBottom: '15px' }}>
                    <button 
                      onClick={() => setSelectedTrackingId(null)} 
                      style={{ background: 'none', border: 'none', color: 'var(--accent-blue)', cursor: 'pointer', padding: 0, fontSize: '13px', fontWeight: 600, fontFamily: 'var(--font-sans)' }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}><ArrowLeft size={14} /> Back to Fleet</span>
                    </button>

                    <button 
                      className={`btn-auto-toggle ${isAutoFollow ? 'active' : ''}`}
                      onClick={() => {
                        const nextState = !isAutoFollow;
                        setIsAutoFollow(nextState);
                        if (nextState) setManualPanToast(false);
                      }}
                      disabled={trackedShip.status !== 'Outbound'}
                      style={{ opacity: trackedShip.status !== 'Outbound' ? 0.5 : 1, cursor: trackedShip.status !== 'Outbound' ? 'not-allowed' : 'pointer' }}
                    >
                      <span className={`nav-indicator-dot ${isAutoFollow ? 'dot-active' : ''}`} />
                      <span>{isAutoFollow ? 'AUTO: ON' : 'AUTO: OFF'}</span>
                    </button>
                  </div>
                  
                  <div className="tracking-info-header">
                    <h4 style={{ margin: '0 0 5px 0', textTransform: 'uppercase', fontFamily: 'var(--font-sans)', fontSize: '15px' }}>{trackedShip.cargo}</h4>
                    <p className="text-muted" style={{ margin: 0, fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>{trackedShip.id} • {trackedShip.destination}</p>

                    {['Outbound', 'Queued', 'Loading'].includes(trackedShip.status) && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
                        <button
                          type="button"
                          className="btn-launch-sim"
                          style={{
                            width: '100%',
                            padding: '10px',
                            fontSize: '12px',
                            backgroundColor:
                              trackedShip.status === 'Queued'
                                ? 'var(--accent-warning)'
                                : 'var(--accent-blue)',
                            color: '#0b0f19',
                            border: 'none',
                            borderRadius: '8px',
                            fontWeight: 'bold',
                            cursor: 'pointer'
                          }}
                          onClick={() => launchManual3DHelm(trackedShip, trackedNav.health)}
                        >
                          {trackedShip.status === 'Queued'
                            ? 'OPEN 3D CUSTOMS CLEARANCE'
                            : '3D SIMULATION'}
                        </button>
                      </div>
                    )}
                  </div>

                  {(() => {
                    const isAtPortQueue = trackedShip.status === 'Queued' || trackedShip.status === 'Loading';
                    const isSeaDeparted = trackedShip.status === 'Arrived' || (trackedShip.status === 'Outbound' && progress > 0.21);
                    const effectiveProgress = trackedShip.status === 'Arrived' ? 1.0 : isAtPortQueue ? 0.20 : progress;

                    const getStepStyle = (reached, stageColor) => ({
                      dotStyle: reached
                        ? { backgroundColor: stageColor, boxShadow: `0 0 8px ${stageColor}`, borderColor: stageColor }
                        : { backgroundColor: 'rgba(148, 163, 184, 0.2)', borderColor: 'rgba(148, 163, 184, 0.35)' },
                      lineStyle: reached
                        ? { backgroundColor: stageColor, opacity: 0.7 }
                        : { backgroundColor: 'rgba(148, 163, 184, 0.18)' },
                      contentStyle: reached
                        ? { opacity: 1 }
                        : { opacity: 0.42 }
                    });

                    const s8 = getStepStyle(effectiveProgress >= 0.95, '#38bdf8');
                    const s7 = getStepStyle(effectiveProgress >= 0.85, '#38bdf8');
                    const s6 = getStepStyle(isSeaDeparted, '#38bdf8');
                    const s5 = getStepStyle(effectiveProgress >= 0.20 || isAtPortQueue, '#facc15');
                    const s4 = getStepStyle(effectiveProgress >= 0.15 || isAtPortQueue, '#facc15');
                    const s3 = getStepStyle(effectiveProgress >= 0.10 || isAtPortQueue, '#2ecc71');
                    const s2 = getStepStyle(effectiveProgress >= 0.05 || isAtPortQueue, '#2ecc71');
                    const s1 = getStepStyle(true, '#2ecc71');

                    return (
                      <div className="scrollable-timeline-container">
                        <div className="shopee-timeline">

                          {/* Step 8: Cargo Discharged (Blue - Ocean/POD) */}
                          <div className={`timeline-step ship-step ${effectiveProgress >= 0.95 ? 'completed' : 'pending'}`}>
                            <div className="step-timestamp" style={s8.contentStyle}>
                              <span className="date">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.95), 'date')}</span>
                              <span className="time">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.95), 'time')}</span>
                            </div>
                            <div className="step-indicator"><div className="step-dot" style={s8.dotStyle}></div><div className="step-line" style={s8.lineStyle}></div></div>
                            <div className="step-content" style={s8.contentStyle}>
                              <strong style={{ color: effectiveProgress >= 0.95 ? '#38bdf8' : undefined }}>Cargo Discharged</strong>
                              <p>Consignment successfully handed over to the final consignee.</p>
                            </div>
                          </div>

                          {/* Step 7: Port of Discharge (Blue - Ocean/POD) */}
                          <div className={`timeline-step ship-step ${effectiveProgress >= 0.85 ? 'completed' : 'pending'}`}>
                            <div className="step-timestamp" style={s7.contentStyle}>
                              <span className="date">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.85), 'date')}</span>
                              <span className="time">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.85), 'time')}</span>
                            </div>
                            <div className="step-indicator"><div className="step-dot" style={s7.dotStyle}></div><div className="step-line" style={s7.lineStyle}></div></div>
                            <div className="step-content" style={s7.contentStyle}>
                              <strong style={{ color: effectiveProgress >= 0.85 ? '#38bdf8' : undefined }}>Port of Discharge</strong>
                              <p>Vessel berthed and freight unloaded at destination terminal in {trackedShip.destination}.</p>
                            </div>
                          </div>

                          {/* Exception Step (Only shows if storm hit) */}
                          {(trackedShip.status === 'Sheltered' || trackedShip.status === 'Failed') && (
                            <div className="timeline-step ship-step completed">
                              <div className="step-timestamp">
                                <span className="date">{formatShopeeTime(Date.now(), 'date')}</span>
                                <span className="time">{formatShopeeTime(Date.now(), 'time')}</span>
                              </div>
                              <div className="step-indicator"><div className="step-dot" style={{ backgroundColor: '#ef4444', boxShadow: '0 0 8px #ef4444' }}></div><div className="step-line"></div></div>
                              <div className="step-content">
                                <strong style={{ color: '#ef4444' }}>Navigational Exception</strong>
                                <p>Severe meteorological anomaly detected. Vessel executing holding pattern.</p>
                              </div>
                            </div>
                          )}

                          {/* Step 6: Deep Sea Transit (Blue - Ocean Vessel) */}
                          <div className={`timeline-step ship-step ${isSeaDeparted ? 'completed' : 'pending'}`}>
                            <div className="step-timestamp" style={s6.contentStyle}>
                              <span className="date">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.21), 'date')}</span>
                              <span className="time">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.21), 'time')}</span>
                            </div>
                            <div className="step-indicator"><div className="step-dot" style={s6.dotStyle}></div><div className="step-line" style={s6.lineStyle}></div></div>
                            <div className="step-content" style={s6.contentStyle}>
                              <strong style={{ color: isSeaDeparted ? '#38bdf8' : undefined }}>Deep Sea Transit</strong>
                              <p>Vessel navigating active maritime shipping lanes.</p>
                            </div>
                          </div>

                          {/* Step 5: Outbound Clearance (Yellow - Customs & TOS Berth) */}
                          <div className={`timeline-step ${effectiveProgress >= 0.20 || isAtPortQueue ? 'completed' : 'pending'}`}>
                            <div className="step-timestamp" style={s5.contentStyle}>
                              <span className="date">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.20), 'date')}</span>
                              <span className="time">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.20), 'time')}</span>
                            </div>
                            <div className="step-indicator"><div className="step-dot" style={s5.dotStyle}></div><div className="step-line" style={s5.lineStyle}></div></div>
                            <div className="step-content" style={s5.contentStyle}>
                              <strong style={{ color: effectiveProgress >= 0.20 || isAtPortQueue ? '#facc15' : undefined }}>Outbound Clearance</strong>
                              <p>Manifest approved by port authority. Vessel cleared at Port of Loading (POL).</p>
                            </div>
                          </div>

                          {/* Step 4: Export Customs (Yellow - Customs & TOS Queue) */}
                          <div className={`timeline-step ${effectiveProgress >= 0.15 || isAtPortQueue ? 'completed' : 'pending'}`}>
                            <div className="step-timestamp" style={s4.contentStyle}>
                              <span className="date">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.15), 'date')}</span>
                              <span className="time">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.15), 'time')}</span>
                            </div>
                            <div className="step-indicator"><div className="step-dot" style={s4.dotStyle}></div><div className="step-line" style={s4.lineStyle}></div></div>
                            <div className="step-content" style={s4.contentStyle}>
                              <strong style={{ color: effectiveProgress >= 0.15 || isAtPortQueue ? '#facc15' : undefined }}>Export Customs</strong>
                              <p>Consignment undergoing border security and export declaration.</p>
                            </div>
                          </div>

                          {/* Step 3: Terminal Gate-In (Green - Truck Haul) */}
                          <div className={`timeline-step truck-step ${effectiveProgress >= 0.10 || isAtPortQueue ? 'completed' : 'pending'}`}>
                            <div className="step-timestamp" style={s3.contentStyle}>
                              <span className="date">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.10), 'date')}</span>
                              <span className="time">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.10), 'time')}</span>
                            </div>
                            <div className="step-indicator"><div className="step-dot" style={s3.dotStyle}></div><div className="step-line" style={s3.lineStyle}></div></div>
                            <div className="step-content" style={s3.contentStyle}>
                              <strong style={{ color: effectiveProgress >= 0.10 || isAtPortQueue ? '#2ecc71' : undefined }}>Terminal Gate-In</strong>
                              {trackedShip.status === 'Queued' ? (
                                <p style={{ color: '#facc15' }}>Staged at Export Processing Zone — Open 3D Customs Clearance to proceed</p>
                              ) : (
                                <p>Freight arrived at Origin Container Yard / Export Zone.</p>
                              )}
                            </div>
                          </div>

                          {/* Step 2: Cargo Stuffing (Green - Truck Haul) */}
                          <div className={`timeline-step truck-step ${effectiveProgress >= 0.05 || isAtPortQueue ? 'completed' : 'pending'}`}>
                            <div className="step-timestamp" style={s2.contentStyle}>
                              <span className="date">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.05), 'date')}</span>
                              <span className="time">{formatShopeeTime(trackedShip.startTime + (trackedShip.duration * 0.05), 'time')}</span>
                            </div>
                            <div className="step-indicator"><div className="step-dot" style={s2.dotStyle}></div><div className="step-line" style={s2.lineStyle}></div></div>
                            <div className="step-content" style={s2.contentStyle}>
                              <strong style={{ color: effectiveProgress >= 0.05 || isAtPortQueue ? '#2ecc71' : undefined }}>Cargo Stuffing</strong>
                              <p>Freight forwarder consolidating cargo and generating Bill of Lading.</p>
                            </div>
                          </div>

                          {/* Step 1: Booking Confirmed (Green - Truck Haul) */}
                          <div className="timeline-step truck-step completed">
                            <div className="step-timestamp" style={s1.contentStyle}>
                              <span className="date">{formatShopeeTime(trackedShip.startTime, 'date')}</span>
                              <span className="time">{formatShopeeTime(trackedShip.startTime, 'time')}</span>
                            </div>
                            <div className="step-indicator"><div className="step-dot" style={s1.dotStyle}></div><div className="step-line" style={s1.lineStyle}></div></div>
                            <div className="step-content" style={s1.contentStyle}>
                              <strong style={{ color: '#2ecc71' }}>Booking Confirmed</strong>
                              <p>Transport order registered at {trackedShip.category && trackedShip.category.includes('Perishable') ? 'Central Cold Storage' : 'Panabo North Facility'}.</p>
                            </div>
                          </div>

                        </div>
                      </div>
                    );
                  })()}
                </>
                );
              })()
            )}
          </>
        )}

        {/* 🏠 FACILITY OPERATIONS PANEL (With Route Hover Previews) */}
        {activePanel === 'hubs' && (
          <>
            <div className="panel-header">
              <h3>Facility Operations</h3>
              <span className="badge docked">{PANABO_HUBS.length + NATIONAL_HUBS.length + GLOBAL_HUBS.length} Online</span>
            </div>
            
            <div className="traffic-list" style={{ marginTop: '10px' }}>
              <h4 className="hub-section-label">Origin Facilities (Local)</h4>
              {PANABO_HUBS.map(hub => (
                <div
                  className="upgrade-card"
                  key={hub.id}
                  onClick={() => setFlyTarget({ pos: hub.pos, zoom: 16 })}
                  onMouseEnter={() => handlePreviewHover(hub.pos)}
                  onMouseLeave={() => handlePreviewHover(null)}
                  style={{ cursor: 'pointer', padding: '12px' }}
                >
                  <div className="tc-top">
                    <h4>{hub.name}</h4>
                    <span className={`badge ${hub.status === 'Optimal' || hub.status === 'Active' ? 'docked' : 'outbound'}`}>{hub.status}</span>
                  </div>
                  <p className="upgrade-desc" style={{ color: 'var(--accent-blue)', fontWeight: 'bold' }}>
                    {hub.type} <span style={{ color: 'var(--text-secondary)', fontWeight: 'normal', fontFamily: 'var(--font-mono)' }}>• {hub.stat}</span>
                  </p>
                </div>
              ))}

              <h4 className="hub-section-label" style={{ marginTop: '15px' }}>Domestic Markets (National)</h4>
              {NATIONAL_HUBS.map(hub => (
                <div
                  className="upgrade-card"
                  key={hub.id}
                  onClick={() => setFlyTarget({ pos: hub.pos, zoom: 12 })}
                  onMouseEnter={() => handlePreviewHover(hub.pos)}
                  onMouseLeave={() => handlePreviewHover(null)}
                  style={{ cursor: 'pointer', padding: '12px', borderLeft: '3px solid var(--accent-green)' }}
                >
                  <div className="tc-top">
                    <h4>{hub.name}</h4>
                    <span className="badge docked">{hub.status}</span>
                  </div>
                  <p className="upgrade-desc" style={{ color: 'var(--accent-green)', fontWeight: 'bold' }}>
                    {hub.type} <span style={{ color: 'var(--text-secondary)', fontWeight: 'normal', fontFamily: 'var(--font-mono)' }}>• {hub.stat}</span>
                  </p>
                </div>
              ))}

              <h4 className="hub-section-label" style={{ marginTop: '15px' }}>Destination Markets (Global)</h4>
              {GLOBAL_HUBS.map(hub => (
                <div
                  className="upgrade-card"
                  key={hub.id}
                  onClick={() => setFlyTarget({ pos: hub.pos, zoom: 10 })}
                  onMouseEnter={() => handlePreviewHover(hub.pos)}
                  onMouseLeave={() => handlePreviewHover(null)}
                  style={{ cursor: 'pointer', padding: '12px', borderLeft: '3px solid var(--accent-warning)' }}
                >
                  <div className="tc-top">
                    <h4>{hub.name}</h4>
                    <span className="badge docked">{hub.status}</span>
                  </div>
                  <p className="upgrade-desc" style={{ color: 'var(--accent-warning)', fontWeight: 'bold' }}>
                    {hub.type} <span style={{ color: 'var(--text-secondary)', fontWeight: 'normal', fontFamily: 'var(--font-mono)' }}>• {hub.stat}</span>
                  </p>
                </div>
              ))}
            </div>
          </>
        )}

        {/* 📦 DEPLOY LOGISTICS PANEL (Deliverable 1 & 2: Custom Searchable Combobox + Route Hover Previews) */}
        {activePanel === 'export' && (
          <>
            <div className="panel-header"><h3>Deploy Logistics</h3></div>
            <form onSubmit={handleLaunchRoute} className="sim-export-form">
              <div className="form-group">
                <label>Cargo Specification</label>
                <select
                  value={ticketForm.cargo}
                  onChange={e => {
                    const newCargo = e.target.value;
                    let suggestedWeight = '25000';
                    if (newCargo.includes('Nickel') || newCargo.includes('Coal')) suggestedWeight = '50000';
                    else if (newCargo.includes('Machinery') || newCargo.includes('Steel')) suggestedWeight = '32000';
                    else if (newCargo.includes('Electronics')) suggestedWeight = '5000';
                    
                    setTicketForm({
                      ...ticketForm, 
                      cargo: newCargo,
                      type: resolveCategoryFromCommodity(newCargo),
                      weight: suggestedWeight
                    });
                  }}
                  className="modern-select"
                >
                  {COMMODITY_PRESETS.map(group => (
                    <optgroup key={group.group} label={group.group}>
                      {group.items.map(item => (
                        <option key={item} value={item}>{item}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              
              <div className="form-group">
                <label style={{ color: 'var(--accent-blue)' }}>Goods Category [AUTO-LOCKED]</label>
                <input
                  type="text"
                  disabled={true}
                  value={ticketForm.type}
                  className="modern-input"
                  style={{ opacity: 0.7, cursor: 'not-allowed', color: 'var(--accent-blue)' }}
                />
              </div>

              {/* Row A (Payload Specs): Weight (kg) & Vessel Stowage Allocation */}
              <div className="form-row">
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Gross Weight (kg)</label>
                  <select 
                    value={ticketForm.weight} 
                    onChange={e => {
                      const nextWeight = Number(e.target.value);
                      const recommendedTeu = Math.max(1, Math.ceil(nextWeight / 25000));
                      setTicketForm({
                        ...ticketForm,
                        weight: e.target.value,
                        teuCount: nextWeight > 25000 ? ticketForm.teuCount : recommendedTeu
                      });
                    }} 
                    className="modern-select"
                  >
                    <option value="1500">1,500 kg (Light)</option>
                    <option value="2000">2,000 kg (Standard)</option>
                    <option value="2500">2,500 kg (Heavy)</option>
                    <option value="5000">5,000 kg (Consolidated)</option>
                    <option value="15000">15,000 kg (15t Comm.)</option>
                    <option value="25000">25,000 kg (25t Limit)</option>
                    <option value="32000">32,000 kg (32t Bulk)</option>
                    <option value="50000">50,000 kg (50t Multi)</option>
                  </select>
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>
                    {COMMODITY_PRESETS[0].items.includes(ticketForm.cargo) ? 'Container Allocation (TEU)' : 'Vessel Stowage Allocation'}
                  </label>
                  <select
                    value={activeTeuCount}
                    onChange={e => setTicketForm({ ...ticketForm, teuCount: Number(e.target.value) })}
                    className="modern-select"
                  >
                    {COMMODITY_PRESETS[0].items.includes(ticketForm.cargo) ? (
                      <>
                        <option value={1}>1 TEU (20ft Std)</option>
                        <option value={2}>2 TEU (Dual)</option>
                        <option value={3}>3 TEU (Triple)</option>
                      </>
                    ) : COMMODITY_PRESETS[2].items.includes(ticketForm.cargo) ? (
                      <>
                        <option value={1}>Cargo Tank 1 (Port)</option>
                        <option value={2}>Cargo Tank 2 (Center)</option>
                      </>
                    ) : (
                      <>
                        <option value={1}>Cargo Hold 1 (Fwd)</option>
                        <option value={2}>Cargo Hold 2 (Mid)</option>
                        <option value={3}>Cargo Hold 3 (Aft)</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {/* Dynamic Compliance Pill based on Vessel Class */}
              <div className={`vgm-badge ${isVgmOverload && COMMODITY_PRESETS[0].items.includes(ticketForm.cargo) ? 'vgm-overload' : 'vgm-verified'}`}>
                {COMMODITY_PRESETS[0].items.includes(ticketForm.cargo) ? (
                  isVgmOverload ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                      <AlertTriangle size={13} /> VGM OVERLOAD: Exceeds 25,000 kg (25 Tons) crane safety limit
                    </span>
                  ) : (
                    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                      <CheckCircle2 size={13} /> [VGM VERIFIED: {activeTeuCount} TEU ({(weightKg / activeTeuCount / 1000).toFixed(1)}t / container)]
                    </span>
                  )
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <CheckCircle2 size={13} /> [CERTIFIED DRAFT SURVEY: {ticketForm.weight} kg CLEAR]
                  </span>
                )}
              </div>

              {/* Module 1: Incoterms 2020 Selector with Concise Option Labels */}
              <div className="form-group">
                <label>Incoterms</label>
                <select
                  value={ticketForm.incoterm}
                  onChange={e => setTicketForm({ ...ticketForm, incoterm: e.target.value })}
                  className="modern-select"
                >
                  <option value="EXW">EXW — Ex-Works</option>
                  <option value="FOB">FOB — Free on Board</option>
                  <option value="CIF">CIF — Cost, Insurance & Freight</option>
                  <option value="DDP">DDP — Delivered Duty Paid</option>
                </select>
                <div className="incoterm-advisory-tag">
                  {INCOTERM_ADVISORY[ticketForm.incoterm]}
                </div>
              </div>

              {/* Row B (Trade Scope): Scale & Destination Market */}
              <div className="form-row">
                <div className="form-group" style={{ flex: 0.85 }}>
                  <label>Scale</label>
                  <select
                    value={ticketForm.scale}
                    onChange={e => {
                      setTicketForm({...ticketForm, scale: e.target.value, destination: ''});
                      setDestinationSearch('');
                      setPreviewRoute(null);
                    }}
                    className="modern-select"
                  >
                    <option value="Local">Local</option>
                    <option value="National">National</option>
                    <option value="Global">Global</option>
                  </select>
                </div>

                {/* Deliverable 1: Custom Searchable Destination Combobox */}
                <div className="form-group combobox-container" ref={comboboxRef} style={{ flex: 1.45 }}>
                  <label>Destination Market</label>
                  <div className={`combobox-input-wrapper ${isComboboxOpen ? 'focused' : ''}`}>
                    <input
                      type="text"
                      required
                      placeholder="Select port..."
                      value={isComboboxOpen ? destinationSearch : (ticketForm.destination || destinationSearch)}
                      onFocus={() => {
                        setIsComboboxOpen(true);
                        setDestinationSearch('');
                      }}
                      onChange={e => {
                        setDestinationSearch(e.target.value);
                        setTicketForm({...ticketForm, destination: e.target.value});
                        setIsComboboxOpen(true);
                      }}
                      className="modern-input combobox-input"
                    />
                    <button
                      type="button"
                      className="combobox-chevron-btn"
                      onClick={() => setIsComboboxOpen(!isComboboxOpen)}
                      tabIndex={-1}
                      >
                      <ChevronDown size={14} />
                    </button>
                  </div>

                  {isComboboxOpen && (
                    <div className="combobox-popover">
                      {filteredDestinations.length === 0 ? (
                        <div className="combobox-empty">No available ports matching filter</div>
                      ) : (
                        filteredDestinations.map(port => {
                          const tier = getPortTier(port);
                          const isSelected = ticketForm.destination === port;
                          return (
                            <div
                              key={port}
                              className={`combobox-option ${isSelected ? 'active' : ''}`}
                              onMouseEnter={() => handlePreviewHover(DESTINATION_COORDINATES[port])}
                              onMouseLeave={() => handlePreviewHover(null)}
                              onClick={() => {
                                setTicketForm({ ...ticketForm, destination: port });
                                setDestinationSearch(port);
                                setIsComboboxOpen(false);
                                handlePreviewHover(null);
                              }}
                            >
                              <span className="combobox-port-name">{port}</span>
                              <span className={`tier-badge tier-${tier.toLowerCase()}`}>{tier}</span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                className={`btn-launch-sim ${isFleetFull ? 'state-deployed' : ''}`}
                disabled={isFleetFull || isVgmOverload}
              >
                {isFleetFull ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <Clock size={14} /> FLEET AT CAPACITY ({activeShipCount}/{MAX_ACTIVE_FLEET})
                  </span>
                ) : isVgmOverload ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                    <AlertTriangle size={14} /> VGM CRANE OVERLOAD (&gt;25t/TEU)
                  </span>
                ) : (
                  "Confirm Order"
                )}
              </button>
            </form>
          </>
        )}
      </aside>

      {/* Deliverable 3: Centered Floating Navigation Pill */}
      <nav className="sim-bottom-bar">
        <button 
          className={`action-btn ${activePanel === 'tracking' ? 'active-blue tracking-active-pulse' : ''}`} 
          onClick={() => setActivePanel(activePanel === 'tracking' ? '' : 'tracking')}
        >
          <span className={`nav-indicator-dot ${activePanel === 'tracking' || activeShipCount > 0 ? 'dot-live' : ''}`}></span>
          <span>Live Tracking</span>
        </button>
        <button 
          className={`action-btn ${activePanel === 'hubs' ? 'active-blue' : ''}`} 
          onClick={() => setActivePanel(activePanel === 'hubs' ? '' : 'hubs')}
        >
          <span className={`nav-indicator-dot ${activePanel === 'hubs' ? 'dot-active' : ''}`}></span>
          <span>Facility Ops</span>
        </button>
        <button 
          className={`action-btn ${activePanel === 'export' ? 'active-blue' : ''}`} 
          onClick={() => setActivePanel(activePanel === 'export' ? '' : 'export')}
        >
          <span className={`nav-indicator-dot ${activePanel === 'export' ? 'dot-active' : ''}`}></span>
          <span>Logistics</span>
        </button>
      </nav>

      <main className="sim-map-fullscreen">
        <MapContainer 
          center={portPosition} 
          zoom={5} 
          minZoom={4} 
          maxZoom={18}
          maxBounds={SEA_BOUNDS} 
          maxBoundsViscosity={1.0} 
          className="leaflet-container" 
          zoomControl={false} 
          zoomSnap={0.5} 
          zoomDelta={0.5}
        >
          <TileLayer 
            url={isLightMode 
              ? "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}" 
              : "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"} 
            attribution='Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ' 
          />
          
          <MapFlyToHandler target={flyTarget} />
          
          <AutoFollowCamera
            targetPos={trackedNav?.pos}
            isAutoFollow={isAutoFollow} 
            transportType={trackedNav?.phase.type}
            currentSpeed={trackedShip?.currentSpeed}
            isWarpFlying={isWarpFlying}
          />

          {!isAutoFollow && <CustomSimControls isLightMode={isLightMode} setIsLightMode={setIsLightMode} />}
          
          <MapEventsTracker
            setZoomLevel={setZoomLevel}
            setIsAutoFollow={setIsAutoFollow}
            isAutoFollow={isAutoFollow}
            setManualPanToast={setManualPanToast}
          />

          {/* Deliverable 2: Interactive Route Hover Preview Polyline */}
          {previewRoute && previewRoute.length > 1 && (
            <Polyline
              positions={previewRoute}
              pathOptions={{
                color: '#38bdf8',
                dashArray: '8, 12',
                weight: 3,
                opacity: 0.9
              }}
            />
          )}

          {zoomLevel > 10 && PANABO_HUBS.map(hub => (
            <Marker key={hub.id} position={hub.pos} icon={createHouseIcon()}>
              <Popup className="custom-popup dark-popup">
                <div style={{ padding: '5px' }}>
                  <h4 style={{ margin: '0 0 5px 0', color: 'var(--accent-blue)' }}>{hub.name}</h4>
                  <p style={{ margin: 0, fontSize: '12px', color: '#ccc' }}>{hub.type} • {hub.stat}</p>
                </div>
              </Popup>
            </Marker>
          ))}

          {zoomLevel < 25 && NATIONAL_HUBS.map(hub => (
            <Marker key={hub.id} position={hub.pos} icon={createHouseIcon()}>
              <Popup className="custom-popup dark-popup">
                <div style={{ padding: '5px' }}>
                  <h4 style={{ margin: '0 0 5px 0', color: '#2ecc71' }}>{hub.name}</h4>
                  <p style={{ margin: 0, fontSize: '12px', color: '#ccc' }}>{hub.type} • {hub.stat}</p>
                </div>
              </Popup>
            </Marker>
          ))}

          {zoomLevel < 25 && GLOBAL_HUBS.map(hub => (
            <Marker key={hub.id} position={hub.pos} icon={createHouseIcon()}>
              <Popup className="custom-popup dark-popup">
                <div style={{ padding: '5px' }}>
                  <h4 style={{ margin: '0 0 5px 0', color: '#f1c40f' }}>{hub.name}</h4>
                  <p style={{ margin: 0, fontSize: '12px', color: '#ccc' }}>{hub.type} • {hub.stat}</p>
                </div>
              </Popup>
            </Marker>
          ))}

          {activeExports.map((exp) => {
            const nav = calculateNavigation(exp);
            let displayWaypoints = exp.waypoints ? [...exp.waypoints] : [];
            const isActiveRoute = ['Outbound', 'Queued', 'Loading'].includes(exp.status);

            // Split strictly at Export Processing Zone (7.290, 125.711) so coastal/gulf water renders Blue
            const epzSplitIdx = displayWaypoints.findIndex(
              wp => Math.abs(wp[0] - 7.290) < 0.015 && Math.abs(wp[1] - 125.711) < 0.015
            );
            const landWaypoints = epzSplitIdx > 0 ? displayWaypoints.slice(0, epzSplitIdx + 1) : [];
            const seaWaypoints = epzSplitIdx > 0 ? displayWaypoints.slice(epzSplitIdx) : displayWaypoints;

            const isCustomsStage = exp.status === 'Queued' || exp.status === 'Loading';
            const isTruckStage = !isCustomsStage && nav.phase?.type === 'truck';

            const activeStageColor = isCustomsStage
              ? '#facc15'
              : isTruckStage
              ? '#2ecc71'
              : '#38bdf8';

            return (
              <React.Fragment key={exp.id}>
                {displayWaypoints.length > 0 && isActiveRoute && (
                  epzSplitIdx > 0 ? (
                    <>
                      <Polyline
                        positions={landWaypoints}
                        pathOptions={{
                          color: isCustomsStage ? '#facc15' : '#2ecc71',
                          dashArray: isCustomsStage ? '6, 8' : '5, 10',
                          weight: isCustomsStage ? 3 : 2.5,
                          opacity: isCustomsStage ? 0.9 : 0.8
                        }}
                      />
                      <Polyline
                        positions={seaWaypoints}
                        pathOptions={{
                          color: isCustomsStage ? '#facc15' : '#38bdf8',
                          dashArray: isCustomsStage ? '4, 10' : '6, 10',
                          weight: isCustomsStage ? 2 : 2.5,
                          opacity: isCustomsStage ? 0.45 : 0.8
                        }}
                      />
                    </>
                  ) : (
                    <Polyline
                      positions={displayWaypoints}
                      pathOptions={{
                        color: activeStageColor,
                        dashArray: '5, 10',
                        weight: 2.5,
                        opacity: 0.8
                      }}
                    />
                  )
                )}
                
                {isActiveRoute && displayWaypoints.map((wp, i) => (
                  <Marker key={`dot-${i}`} position={wp} icon={createDotIcon()} />
                ))}

                <Marker 
                  position={nav.pos} 
                  icon={createTransportIcon(nav.phase.type, exp.status, nav.angle, nav.health)}
                  eventHandlers={{ click: () => { 
                    if (exp.commander === userId) {
                      setSelectedTrackingId(exp.id); 
                      setActivePanel('tracking'); 
                    }
                  } }}
                >
                  {!(isAutoFollow && selectedTrackingId === exp.id) && (
                    <Popup className="custom-popup dark-popup">
                      <div style={{ padding: '12px', textAlign: 'left', minWidth: '190px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                          <div>
                            <h4 style={{ margin: 0, color: 'var(--accent-blue)', textTransform: 'uppercase' }}>{exp.cargo}</h4>
                            <span style={{ fontSize: '10px', color: '#888', fontFamily: 'var(--font-mono)' }}>{exp.id} • Cmdr: {exp.commander}</span>
                          </div>
                          <span style={{ fontSize: '10px', color: '#ccc', marginTop: '2px' }}>{exp.status}</span>
                        </div>
                        
                        {exp.commander !== userId ? (
                           <div style={{ textAlign: 'center', padding: '10px 0', borderTop: '1px solid #333', marginTop: '10px' }}>
                             <p style={{ color: 'var(--text-secondary)', fontSize: '11px', margin: 0 }}>Restricted Access.</p>
                             <p style={{ color: 'var(--accent-blue)', fontSize: '10px', margin: '4px 0 0 0', textTransform: 'uppercase' }}>Vessel belongs to allied commander.</p>
                           </div>
                        ) : exp.status === 'Sheltered' ? (
                           <div className="relaunch-container">
                             <p className="relaunch-warning-text" style={{ color: '#ef4444' }}>VESSEL BLOWN BACK</p>
                             <button className="btn-launch-sim relaunch-btn" onClick={() => setRelaunchEvent(exp)}>
                               Review Tactical Options
                             </button>
                           </div>
                        ) : exp.status === 'Failed' ? (
                           <p style={{ color: '#ef4444', fontWeight: 'bold', textAlign: 'center' }}>CONTRACT TERMINATED</p>
                        ) : (
                           <>
                              <div style={{ marginBottom: '12px', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#aaa', textTransform: 'uppercase', marginBottom: '4px' }}>
                                  <span>Goods Health</span><span style={{ fontFamily: 'var(--font-mono)' }}>{nav.health}%</span>
                                </div>
                                <div style={{ width: '100%', height: '6px', background: '#333', borderRadius: '3px', overflow: 'hidden' }}>
                                  <div style={{ width: `${nav.health}%`, height: '100%', background: nav.health < 70 ? '#ef4444' : 'var(--accent-blue)', transition: 'width 0.3s' }}></div>
                                </div>
                              </div>

                              <div className="telemetry-grid">
                                <div className="telemetry-box">
                                  <span className="tele-label">DIST TO PORT</span>
                                  <span className="tele-val">{exp.status === 'Arrived' ? '0' : Math.max(1, Math.round(1000 - ((Math.min(((Date.now() + (exp.timeOffset || 0)) - exp.startTime) / exp.duration, 1)) * 1000)))} <small>NM</small></span>
                                </div>
                                <div className="telemetry-box">
                                  <span className="tele-label">HEADING</span>
                                  <span className="tele-val">{Math.round(nav.angle)}°</span>
                                </div>
                                <div className="telemetry-box">
                                  <span className="tele-label">LATITUDE</span>
                                  <span className="tele-val">{nav.pos[0].toFixed(4)}</span>
                                </div>
                                <div className="telemetry-box">
                                  <span className="tele-label">LONGITUDE</span>
                                  <span className="tele-val">{nav.pos[1].toFixed(4)}</span>
                                </div>
                              </div>
                           </>
                        )}
                      </div>
                    </Popup>
                  )}
                </Marker>
              </React.Fragment>
            );
          })}
        </MapContainer>

        {/* 🔥 THE NEW TARGET HUD */}
        {isAutoFollow && trackedNav && trackedShip && (
          <div className="target-hud-overlay">
            <div style={{ padding: '15px', textAlign: 'left' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                <div>
                  <h4 style={{ margin: 0, color: 'var(--accent-blue)', textTransform: 'uppercase', fontSize: '16px', fontFamily: 'var(--font-sans)' }}>{trackedShip.cargo}</h4>
                  <span style={{ fontSize: '11px', color: '#888', fontFamily: 'var(--font-mono)' }}>{trackedShip.id} • Cmdr: {userId}</span>
                </div>
                <span className={`badge ${trackedShip.status === 'Failed' || trackedShip.status === 'Sheltered' ? 'failed' : 'outbound'}`} style={{ marginTop: '2px' }}>{trackedShip.status}</span>
              </div>
              
              <div style={{ marginBottom: '15px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#aaa', textTransform: 'uppercase', marginBottom: '6px' }}>
                  <span>Goods Health</span><span style={{ fontFamily: 'var(--font-mono)' }}>{trackedNav.health}%</span>
                </div>
                <div style={{ width: '100%', height: '6px', background: '#333', borderRadius: '3px', overflow: 'hidden' }}>
                  <div style={{ width: `${trackedNav.health}%`, height: '100%', background: trackedNav.health < 70 ? '#ef4444' : 'var(--accent-blue)', transition: 'width 0.3s' }}></div>
                </div>
              </div>

              <div style={{ padding: '8px', borderRadius: '6px', marginBottom: '15px', border: '1px solid var(--border-color)', background: 'rgba(255, 255, 255, 0.02)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#888', textTransform: 'uppercase', marginBottom: '4px' }}>
                  <span>Current Phase</span>
                  <span>Progress</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-primary)', fontWeight: 'bold' }}>
                    {trackedShip.status === 'Arrived' ? 'DELIVERED' : (trackedNav.phase?.label || 'IN TRANSIT').toUpperCase()}
                  </span>
                  <strong style={{ color: 'var(--accent-blue)', fontSize: '12px', fontFamily: 'var(--font-mono)' }}>
                    {trackedShip.status === 'Arrived' ? '100.0' : ((Math.min(((Date.now() + (trackedShip.timeOffset || 0)) - trackedShip.startTime) / trackedShip.duration, 1)) * 100).toFixed(1)}%
                  </strong>
                </div>
              </div>

              {trackedShip.status === 'Outbound' && (
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '8px' }}>
                    <button type="button" disabled={Boolean(relaunchEvent)} className={`time-opt-btn ${trackedShip.currentSpeed === 1 ? 'active-blue' : ''}`} style={{ padding: '8px 16px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', opacity: relaunchEvent ? 0.3 : 1 }} onClick={() => triggerWarpSequence(trackedShip.id, 1)} title="Standard Speed (1x)">
                      <Play size={15} />
                    </button>
                    <button type="button" disabled={Boolean(relaunchEvent)} className={`time-opt-btn ${trackedShip.currentSpeed > 1 && trackedShip.currentSpeed < 1800 ? 'active-blue' : ''}`} style={{ padding: '8px 16px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', opacity: relaunchEvent ? 0.3 : 1 }} onClick={() => triggerWarpSequence(trackedShip.id, Math.max(2, Math.floor(trackedShip.duration * 0.01 / 3000)))} title="Cruise Step">
                      <FastForward size={15} />
                    </button>
                    <button type="button" disabled={Boolean(relaunchEvent)} className={`time-opt-btn ${trackedShip.currentSpeed >= 1800 ? 'active-blue' : ''}`} style={{ padding: '8px 16px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', opacity: relaunchEvent ? 0.3 : 1 }} onClick={() => triggerWarpSequence(trackedShip.id, 21600)} title="Checkpoint Warp">
                      <Zap size={15} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        
      </main>
    </div>
  );
};

export default Simulation;