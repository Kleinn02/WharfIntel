import React, { useState, useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { 
  Ship, 
  MapPin, 
  AlertTriangle, 
  CheckCircle2, 
  ShieldAlert, 
  SlidersHorizontal, 
  Search, 
  X, 
  RotateCcw,
  Compass,
  CloudSun,
  Gauge,
  Wind,
  Waves
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './Dashboard.css'; 
import { Area, AreaChart, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { 
  MapContainer, 
  TileLayer, 
  Marker, 
  Popup, 
  useMap, 
  Circle, 
  Polyline, 
  CircleMarker, 
  Tooltip as LeafletTooltip 
} from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import LiveWeatherWidget from './LiveWeatherWidget'; 
import Profile from './Profile';
import VesselTelemetryModal from './VesselTelemetryModal';
import PassagePlannerWidget from './PassagePlannerWidget';

// --- MATH HELPER: HAVERSINE DISTANCE ---
const calculateDistanceNM = (lat1, lon1, lat2, lon2) => {
  const R = 3440.065; // Radius of the Earth in Nautical Miles
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return (R * c).toFixed(1);
};

// --- MARITIME VESSEL CLASSIFICATION ENGINE ---
const resolveVesselCargoClass = (vessel) => {
  if (!vessel) return 'GENERAL';
  const typeStr = (vessel.ship_type || vessel.type || '').toUpperCase();
  const nameStr = (vessel.name || '').toUpperCase();

  // Tier 1: Explicit Type Matches
  if (typeStr.includes('TANKER')) return 'TANKER';
  if (typeStr.includes('CONTAINER')) return 'CONTAINER';
  if (typeStr.includes('BULK') || typeStr.includes('ORE')) return 'BULK';

  // Tier 2: Name Prefix & Keyword Heuristics
  if (nameStr.startsWith('MT ') || nameStr.startsWith('M/T ') || /TANKER|GAS|OIL|CHEM|PETRO|ENERGY/.test(nameStr)) return 'TANKER';
  if (/CONTAINER|EXPRESS|BRIDGE|FEEDER|LINE|BOX|MAERSK|MSC|CMA|COSCO|EVER|ONE|SITC|WAN HAI/.test(nameStr)) return 'CONTAINER';
  if (/BULK|CARRIER|ORE|MINERAL|MARU|TRANSPORTER|PACIFIC|OCEAN|STAR|GLORY/.test(nameStr)) return 'BULK';
  if (nameStr.startsWith('TB ') || nameStr.startsWith('KT ') || nameStr.startsWith('KM ') || /TUG|BARGE|KENDHAGA|PERMATA/.test(nameStr)) return 'GENERAL';

  // Tier 3: Kinematics (Fast = Container)
  if (vessel.sog > 14) return 'CONTAINER';

  // Tier 4: Deterministic MMSI Hash Fallback (Distributes generic "Cargo" vessels evenly)
  const idNum = Math.abs(Number(vessel.mmsi || vessel.id || 0));
  const hash = idNum % 4;
  if (hash === 0) return 'CONTAINER';
  if (hash === 1) return 'BULK';
  if (hash === 2) return 'TANKER';
  return 'GENERAL';
};

// --- HELPER: CARGO ACCENT CLASS FOR VESSEL LIST CARDS ---
const getCargoAccentClass = (cargoClass) => {
  if (cargoClass === 'CONTAINER') return 'cargo-accent-container';
  if (cargoClass === 'BULK') return 'cargo-accent-bulk';
  if (cargoClass === 'TANKER') return 'cargo-accent-tanker';
  return 'cargo-accent-general';
};

const createVesselIcon = (status, heading, cargoClass, isAnimated = true) => {
  let strokeColor = '#94a3b8'; // Fallback / Unspecified (Slate)
  let fillColor = 'rgba(148, 163, 184, 0.25)';

  if (cargoClass === 'CONTAINER') {
    strokeColor = '#38bdf8'; // Sky Blue
    fillColor = 'rgba(56, 189, 248, 0.25)';
  } else if (cargoClass === 'BULK') {
    strokeColor = '#34d399'; // Emerald
    fillColor = 'rgba(52, 211, 153, 0.25)';
  } else if (cargoClass === 'TANKER') {
    strokeColor = '#f59e0b'; // Amber
    fillColor = 'rgba(245, 158, 11, 0.25)';
  } else if (cargoClass === 'GENERAL') {
    strokeColor = '#a855f7'; // Purple
    fillColor = 'rgba(168, 85, 247, 0.25)';
  }

  const opacityClass = isAnimated ? '' : 'radar-paused';

  return L.divIcon({
    className: 'live-radar-icon-container',
    html: `
      <div class="radar-vessel-wrapper ${opacityClass}" style="transform: rotate(${heading}deg);">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M12 2L4 20L12 17L20 20L12 2Z" fill="${fillColor}" stroke="${strokeColor}" stroke-width="2" stroke-linejoin="round"/>
        </svg>
      </div>
    `,
    iconSize: [20, 20],
    iconAnchor: [10, 10], 
  });
};

const CustomMapControls = ({ isLightMode, setIsLightMode }) => {
  const map = useMap();
  return (
    <div className="custom-map-controls">
      <button className="control-btn" title="Zoom In" onClick={() => map.zoomIn(2)}>+</button>
      <button className="control-btn" title="Zoom Out" onClick={() => map.zoomOut(3)}>−</button>
      <button className="control-btn theme-map-btn" title="Toggle Theme" onClick={() => setIsLightMode(!isLightMode)}>
        {isLightMode ? <MoonIcon /> : <SunIcon />}
      </button>
    </div>
  );
};

const FlyToVessel = ({ focusedVessel }) => {
  const map = useMap();
  useEffect(() => {
    if (focusedVessel) {
      map.flyTo([focusedVessel.lat, focusedVessel.lng], 16, { animate: true, duration: 0.9 });
    }
  }, [focusedVessel, map]);
  return null;
};

// --- ICON COMPONENTS ---
const UserIcon = () => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const MapIcon = () => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 20L3 17V4L9 7M9 20L15 17M9 20V7M15 17L21 20V7L15 4M15 17V4" />
    <circle cx="15" cy="9" r="2" fill="currentColor" />
  </svg>
);

const ShipIcon = () => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 17L2 12L12 2L22 12L20 17" />
    <path d="M7 10h10M9 6h6" />
    <path d="M2 20c2 0 4-1 6-1s4 1 6 1 4-1 6-1 4 1 6 1" />
    <path d="M12 2v8" />
  </svg>
);

const PieChartIcon = () => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
    <path d="M22 12A10 10 0 0 0 12 2v10z" />
  </svg>
);

// (Delete this block entirely)

const LogoutIcon = () => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);

const SimIcon = () => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="6" width="20" height="12" rx="2" ry="2"/>
    <circle cx="16" cy="14" r="1"/>
    <circle cx="18" cy="12" r="1"/>
    <path d="M6 12h4M8 10v4"/>
  </svg>
);

const SunIcon = () => (
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ margin: 0 }}>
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
  <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ margin: 0 }}>
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </svg>
);

const CARGO_FILTER_OPTIONS = [
  { id: 'ALL', label: 'All Cargo Classes', dotClass: 'dot-all' },
  { id: 'CONTAINER', label: 'Container', dotClass: 'dot-container' },
  { id: 'BULK', label: 'Bulk Carrier', dotClass: 'dot-bulk' },
  { id: 'TANKER', label: 'Product Tanker', dotClass: 'dot-tanker' },
  { id: 'GENERAL', label: 'General Cargo', dotClass: 'dot-cargo' }
];

const CARGO_CHIP_LABELS = {
  CONTAINER: 'Container',
  BULK: 'Bulk Carrier',
  TANKER: 'Product Tanker',
  GENERAL: 'General Cargo'
};

const WEATHER_LOCATIONS = [
  { id: 'PH_MNL', country: 'Philippines', name: 'Port of Manila', latitude: 14.5826, longitude: 120.9630 },
  { id: 'PH_CEB', country: 'Philippines', name: 'Cebu International Port', latitude: 10.3010, longitude: 123.9100 },
  { id: 'PH_BAT', country: 'Philippines', name: 'Batangas Terminal', latitude: 13.7560, longitude: 121.0580 },
  { id: 'SGP_PSA', country: 'Singapore', name: 'Port of Singapore', latitude: 1.2644, longitude: 103.8220 },
  { id: 'VNM_SGN', country: 'Vietnam', name: 'Ho Chi Minh Terminal', latitude: 10.7600, longitude: 106.7900 },
  { id: 'THA_LCH', country: 'Thailand', name: 'Bangkok Logistics', latitude: 13.0830, longitude: 100.8830 },
  { id: 'IDN_JKT', country: 'Indonesia', name: 'Jakarta Tanjung Priok', latitude: -6.1010, longitude: 106.8820 },
  { id: 'BRN_MUA', country: 'Brunei', name: 'Muara Port', latitude: 5.0250, longitude: 115.0680 },
  { id: 'MMR_RGN', country: 'Myanmar', name: 'Yangon Port', latitude: 16.7650, longitude: 96.1620 },
  { id: 'TLS_DIL', country: 'Timor-Leste', name: 'Port of Dili', latitude: -8.5580, longitude: 125.5000 }
];
const WEATHER_THRESHOLDS = {
  elevated: { windKts: 25, waveM: 3.5 },
  critical: { windKts: 40, waveM: 6 }
};

function AnalyticsTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="analytics-chart-tooltip">
      <p>{label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} style={{ color: entry.color }}>
          {entry.name}: {Number.isFinite(Number(entry.value))
            ? Number(entry.value).toFixed(entry.dataKey === 'waveM' ? 1 : 0)
            : entry.value}
          {entry.dataKey === 'windKts' ? ' KTS' : entry.dataKey === 'waveM' ? ' M' : ''}
        </p>
      ))}
    </div>
  );
}

const Dashboard = () => {
  const navigate = useNavigate(); 
  const location = useLocation();
  
  // --- MAP CONSTRAINTS ---
  const SEA_BOUNDS = [
    [-15.0, 90.0], 
    [21.5, 150.0]  
  ];
  const SEA_CENTER = [5.0, 120.0];
  const portPosition = [7.284, 125.681]; 
  
  // Existing System States
  const [vessels, setVessels] = useState([]);
  const [forecastData, setForecastData] = useState([]);
  const [congestionZones, setCongestionZones] = useState([]); 
  const [riskTrend, setRiskTrend] = useState('CALCULATING...'); 
  const [activeMenu, setActiveMenu] = useState('live_map'); 
  const [analyticsView, setAnalyticsView] = useState('traffic');
  const [searchTerm, setSearchTerm] = useState(''); 
  const [filterStatus, setFilterStatus] = useState('ALL'); 
  const [showLogout, setShowLogout] = useState(false); 
  const [isLightMode, setIsLightMode] = useState(false); 
  const [focusedVessel, setFocusedVessel] = useState(null); 
  const [logModalVessel, setLogModalVessel] = useState(null); 
  const [showProfile, setShowProfile] = useState(false);
  const currentUsername = localStorage.getItem('username') || 'Commander';

  const [telemetryVessel, setTelemetryVessel] = useState(null);
  const [activeNauticalRoute, setActiveNauticalRoute] = useState(null);
  const [cargoFilter, setCargoFilter] = useState('ALL');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterPopoverRef = useRef(null);
  const [utcTime, setUtcTime] = useState('');
  const [weatherForecastData, setWeatherForecastData] = useState([]);
  const [weatherFeedStatus, setWeatherFeedStatus] = useState('LOADING');
  const [weatherFeedError, setWeatherFeedError] = useState('');
  const [weatherUpdatedAt, setWeatherUpdatedAt] = useState('');
  const [weatherCurrentPressure, setWeatherCurrentPressure] = useState(null);
  const [weatherLocationId, setWeatherLocationId] = useState('PH_MNL');
  const selectedWeatherLocation = WEATHER_LOCATIONS.find(({ id }) => id === weatherLocationId) || WEATHER_LOCATIONS[0];

  // Live PHT Clock (Philippine Standard Time, 24-Hour Format)
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      
      const yyyy = now.getFullYear();
      const mm = pad(now.getMonth() + 1);
      const dd = pad(now.getDate());
      const hh = pad(now.getHours());
      const min = pad(now.getMinutes());
      const ss = pad(now.getSeconds());

      setUtcTime(`${yyyy}-${mm}-${dd} ${hh}:${min}:${ss} PHT`);
    };
    updateTime();
    const ticker = setInterval(updateTime, 1000);
    return () => clearInterval(ticker);
  }, []);

  // Close contextual filter flyout when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (filterPopoverRef.current && !filterPopoverRef.current.contains(event.target)) {
        setIsFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const fetchAllData = async () => {
      try {
        const vesselRes = await fetch('http://127.0.0.1:8000/api/vessels/active');
        if (vesselRes.ok) setVessels(await vesselRes.json());

        const forecastRes = await fetch('http://127.0.0.1:8000/api/analytics/forecast');
        if (forecastRes.ok) {
          const data = await forecastRes.json();
          setForecastData(data.forecast);
          setRiskTrend(data.risk_trend);
        }

        const zonesRes = await fetch('http://127.0.0.1:8000/api/analytics/congestion_zones');
        if (zonesRes.ok) setCongestionZones(await zonesRes.json());

      } catch (error) {
        console.error("Command Center Data Sync Failed:", error);
      }
    };
    fetchAllData(); 
    const interval = setInterval(fetchAllData, 10000); 
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    let activeController;

    setWeatherForecastData([]);
    setWeatherCurrentPressure(null);
    setWeatherUpdatedAt('');
    setWeatherFeedError('');
    setWeatherFeedStatus('LOADING');

    const fetchWeatherForecast = async () => {
      activeController?.abort();
      activeController = new AbortController();
      try {
        const coordinates = `latitude=${selectedWeatherLocation.latitude}&longitude=${selectedWeatherLocation.longitude}`;
        const forecastUrl = `https://api.open-meteo.com/v1/forecast?${coordinates}&current=surface_pressure&hourly=wind_speed_10m,surface_pressure&wind_speed_unit=kn&timezone=auto&forecast_days=7`;
        const marineUrl = `https://marine-api.open-meteo.com/v1/marine?${coordinates}&hourly=wave_height&timezone=auto&forecast_days=7`;
        const [forecastResponse, marineResponse] = await Promise.all([
          fetch(forecastUrl, { signal: activeController.signal }),
          fetch(marineUrl, { signal: activeController.signal })
        ]);
        if (!forecastResponse.ok || !marineResponse.ok) {
          throw new Error(`Forecast services returned ${forecastResponse.status}/${marineResponse.status}`);
        }

        const [forecast, marine] = await Promise.all([
          forecastResponse.json(),
          marineResponse.json()
        ]);
        if (!forecast.hourly?.time?.length || !marine.hourly?.time?.length) {
          throw new Error('Forecast services returned incomplete hourly data');
        }

        const marineIndexByTime = new Map(marine.hourly.time.map((time, index) => [time, index]));
        const startTime = forecast.current?.time || forecast.hourly.time[0];
        const startIndex = forecast.hourly.time.findIndex((time) => time >= startTime);
        if (startIndex < 0) throw new Error('No forecast hours are available for the current time');

        const points = Array.from({ length: 25 }, (_, step) => {
          const index = startIndex + step * 3;
          const time = forecast.hourly.time[index];
          const marineIndex = marineIndexByTime.get(time);
          const windKts = forecast.hourly.wind_speed_10m?.[index];
          const waveM = marineIndex === undefined ? null : marine.hourly.wave_height?.[marineIndex];
          const pressureHpa = forecast.hourly.surface_pressure?.[index];
          if (!time || !Number.isFinite(windKts) || !Number.isFinite(waveM) || !Number.isFinite(pressureHpa)) return null;

          return {
            hour: `+${String(step * 3).padStart(2, '0')}h`,
            validAt: time,
            windKts: Math.round(windKts),
            waveM: Number(waveM.toFixed(1)),
            pressureHpa: Math.round(pressureHpa)
          };
        }).filter(Boolean);

        if (!points.length) throw new Error('No matching wind and wave forecast points were returned');
        if (!active) return;

        setWeatherForecastData(points);
        setWeatherCurrentPressure(Number.isFinite(forecast.current?.surface_pressure)
          ? Math.round(forecast.current.surface_pressure)
          : points[0].pressureHpa);
        setWeatherUpdatedAt(new Date().toLocaleTimeString('en-PH', {
          timeZone: 'Asia/Manila',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        }));
        setWeatherFeedError('');
        setWeatherFeedStatus('LIVE');
      } catch (error) {
        if (!active || error.name === 'AbortError') return;
        console.error(`${selectedWeatherLocation.name} weather forecast fetch failed:`, error);
        setWeatherFeedError(error.message);
        setWeatherFeedStatus((current) => current === 'LIVE' || current === 'STALE' ? 'STALE' : 'ERROR');
      }
    };

    fetchWeatherForecast();
    const interval = setInterval(fetchWeatherForecast, 300000);
    return () => {
      active = false;
      activeController?.abort();
      clearInterval(interval);
    };
  }, [selectedWeatherLocation]);

  const handleSignOut = () => {
    localStorage.removeItem('username'); 
    setShowLogout(false);
    navigate('/');
  };

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const sidebarTimer = useRef(null);

  const handleSidebarEnter = () => {
    if (sidebarTimer.current) clearTimeout(sidebarTimer.current);
    setIsSidebarOpen(true);
  };

  const handleSidebarLeave = () => {
    sidebarTimer.current = setTimeout(() => {
      setIsSidebarOpen(false);
    }, 2000); 
  };
  
  const filteredVessels = vessels.filter(v => {
    const query = searchTerm.toLowerCase();
    const mmsiStr = String(v.mmsi || v.id || '');
    const imoStr = String(v.imo || '');
    const cargoClass = resolveVesselCargoClass(v);
    const cargoLabel = CARGO_CHIP_LABELS[cargoClass].toLowerCase();

    const matchesSearch =
      (v.name || '').toLowerCase().includes(query) ||
      cargoLabel.includes(query) ||
      mmsiStr.includes(query) ||
      imoStr.includes(query);

    const matchesStatus =
      filterStatus === 'ALL' || (v.status || '').toUpperCase() === filterStatus;

    const matchesCargo = cargoFilter === 'ALL' || cargoFilter === cargoClass;

    return matchesSearch && matchesStatus && matchesCargo;
  });

  const activeFilterCount = (filterStatus !== 'ALL' ? 1 : 0) + (cargoFilter !== 'ALL' ? 1 : 0);
  const weatherExtremes = weatherForecastData.reduce((extremes, point) => ({
    peakWind: Math.max(extremes.peakWind, point.windKts),
    peakWave: Math.max(extremes.peakWave, point.waveM)
  }), { peakWind: 0, peakWave: 0 });
  const weatherRiskLevel = !weatherForecastData.length ? null
    : weatherExtremes.peakWind >= WEATHER_THRESHOLDS.critical.windKts || weatherExtremes.peakWave >= WEATHER_THRESHOLDS.critical.waveM
      ? 'CRITICAL'
      : weatherExtremes.peakWind >= WEATHER_THRESHOLDS.elevated.windKts || weatherExtremes.peakWave >= WEATHER_THRESHOLDS.elevated.waveM
        ? 'ELEVATED'
        : 'NOMINAL';
  const pressureTrend = weatherForecastData.length > 1
    ? weatherForecastData[0].pressureHpa - weatherForecastData[weatherForecastData.length - 1].pressureHpa
    : null;

  const handleResetFilters = () => {
    setFilterStatus('ALL');
    setCargoFilter('ALL');
  };

  return (
    <div className={`dashboard-wrapper ${isLightMode ? 'light-mode' : 'dark-mode'}`}>
      
      {/* VOYAGE LOG MODAL */}
      {logModalVessel && (
        <div className="logout-overlay" onClick={() => setLogModalVessel(null)}>
          <div className="logout-modal log-modal" onClick={e => e.stopPropagation()}>
            <div className="log-header">
              <h3>Voyage History: {logModalVessel.name}</h3>
              <span className="mmsi-badge">MMSI: {logModalVessel.id}</span>
            </div>
            <div className="log-timeline">
              <div className="log-entry">
                <span className="log-time">Now</span>
                <span className="log-event">Current Position (Live)</span>
                <span className="log-loc">{logModalVessel.lat.toFixed(2)}, {logModalVessel.lng.toFixed(2)}</span>
              </div>
              <div className="log-entry historical">
                <span className="log-time">-4 hrs</span>
                <span className="log-event">Entered Coastal Waters</span>
                <span className="log-loc">Database Cache</span>
              </div>
              <div className="log-entry historical">
                <span className="log-time">-24 hrs</span>
                <span className="log-event">Origin Port Departure</span>
                <span className="log-loc">Database Cache</span>
              </div>
            </div>
            <button className="notif-ack-btn mt-4" onClick={() => setLogModalVessel(null)}>CLOSE LOG</button>
          </div>
        </div>
      )}

      {/* RENDER LIVE VESSEL TELEMETRY MODAL */}
      {telemetryVessel && (
        <VesselTelemetryModal
          vessel={telemetryVessel}
          onClose={() => setTelemetryVessel(null)}
        />
      )}

      {/* RENDER PROFILE MODAL */}
      {showProfile && (
        <Profile 
          onClose={() => setShowProfile(false)} 
          username={currentUsername} 
        />
      )}

      {showLogout && (
        <div className="logout-overlay session-confirm-overlay" onClick={() => setShowLogout(false)}>
          <section
            className="logout-modal command-center-logout session-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dashboard-signout-title"
            aria-describedby="dashboard-signout-description"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="session-confirm-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M10 17l5-5-5-5M15 12H3m9-8h6a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-6" />
              </svg>
            </span>
            <h3 id="dashboard-signout-title">Sign out of WharfIntel?</h3>
            <p id="dashboard-signout-description">
              You are signed in as <strong>{currentUsername}</strong>. Any unsaved dashboard progress will be lost.
            </p>
            <span className="session-confirm-badge"><i /> Active session · Command Center</span>
            <div className="session-confirm-actions">
              <button type="button" className="session-confirm-cancel" onClick={() => setShowLogout(false)}>
                Stay signed in
              </button>
              <button type="button" className="session-confirm-action" onClick={handleSignOut}>
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M10 17l5-5-5-5M15 12H3m9-8h6a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-6" />
                </svg>
                Sign out
              </button>
            </div>
          </section>
        </div>
      )}

      <aside 
        className={`sidebar ${isSidebarOpen ? 'expanded' : 'collapsed'}`}
        onMouseEnter={handleSidebarEnter}
        onMouseLeave={handleSidebarLeave}
      >
        <div className="sidebar-header">
          <div className="brand-logo">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M10 4L10 13L3 13L10 4Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M13 6L13 13L19 13L13 6Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M2 15L22 15C22 15 19 18 12 18C5 18 2 15 2 15Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M2 21.5 Q 4.5 19.5 7 21.5 T 12 21.5 T 17 21.5 T 22 21.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <div className="brand-text">
            <h2>Wharf<span>Intel</span></h2>
            <p>COMMAND CENTER</p>
          </div>
        </div>
        
        <div className="sidebar-content">
          <div className="nav-group">
            <p className="nav-title">MAIN MENU</p>
            <nav className="side-nav">
              <button onClick={() => setShowProfile(true)}>
                <UserIcon /> 
                <span className="nav-text" style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                  Profile
                  <span style={{ width: '6px', height: '6px', background: '#10b981', borderRadius: '50%', boxShadow: '0 0 6px #10b981' }}></span>
                </span>
              </button>
              <button className={activeMenu === 'live_map' ? 'active' : ''} onClick={() => { setActiveMenu('live_map'); navigate('/dashboard'); }}>
                <MapIcon /> <span className="nav-text">Live Map</span>
              </button>
              <button className={activeMenu === 'traffic' ? 'active' : ''} onClick={() => { setActiveMenu('traffic'); navigate('/dashboard'); }}>
                <ShipIcon /> <span className="nav-text">Vessel Traffic</span>
              </button>
              <button className={activeMenu === 'analytics' ? 'active' : ''} onClick={() => { setActiveMenu('analytics'); navigate('/dashboard'); }}>
                <PieChartIcon /> <span className="nav-text">Analytics</span>
              </button>
              <button className={activeMenu === 'routing' ? 'active' : ''} onClick={() => { setActiveMenu('routing'); navigate('/dashboard'); }}>
                <Compass size={20} className="nav-icon" /> <span className="nav-text">Route Planner</span>
              </button>
            </nav>
          </div>

          <div className="nav-group bottom-group">
            <nav className="side-nav">
              <button className="sim-btn" onClick={() => navigate('/simulation')}>
                <SimIcon /> <span className="nav-text">Enter Simulation</span>
              </button>
              <button className="logout-btn" onClick={() => setShowLogout(true)}>
                <LogoutIcon /> <span className="nav-text">Sign Out</span>
              </button>
            </nav>
          </div>
        </div>
      </aside>
      
      <main className={`map-view ${isSidebarOpen ? 'sidebar-expanded' : ''}`}>
        <div className="radar-grid-overlay"></div>
        <LiveWeatherWidget />
        
        <MapContainer 
          center={SEA_CENTER} 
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
          
          <CustomMapControls isLightMode={isLightMode} setIsLightMode={setIsLightMode} />
          <FlyToVessel focusedVessel={focusedVessel} />

          <MarkerClusterGroup chunkedLoading maxClusterRadius={40} showCoverageOnHover={false}>
            {vessels.map((vessel) => (
              <Marker 
                key={vessel.id} 
                position={[vessel.lat, vessel.lng]}
                icon={createVesselIcon(vessel.status, vessel.heading, resolveVesselCargoClass(vessel), true)}
                ref={(ref) => { if (ref && focusedVessel?.id === vessel.id) setTimeout(() => ref.openPopup(), 1000); }}
              >
                <Popup className={`mt-style-popup ${isLightMode ? 'light-popup' : 'dark-popup'}`}>
                  <div className="mt-header">
                    <div className="mt-title">
                      <span className="mt-icon" style={{ display: 'inline-flex', alignItems: 'center', color: 'var(--accent-color)' }}>
                        <Ship size={20} />
                      </span>
                      <div><strong>{vessel.name}</strong><span className="mt-type">{CARGO_CHIP_LABELS[resolveVesselCargoClass(vessel)]}</span></div>
                    </div>
                    <span className={`badge ${vessel.status.toLowerCase()}`}>{vessel.status}</span>
                  </div>
                  <div className="mt-data-grid">
                    <div className="mt-data-item"><label>DIST TO PORT</label><span>{calculateDistanceNM(vessel.lat, vessel.lng, portPosition[0], portPosition[1])} NM</span></div>
                    <div className="mt-data-item"><label>HEADING</label><span>{vessel.heading}°</span></div>
                    <div className="mt-data-item"><label>LATITUDE</label><span>{vessel.lat.toFixed(4)}</span></div>
                    <div className="mt-data-item"><label>LONGITUDE</label><span>{vessel.lng.toFixed(4)}</span></div>
                  </div>
                  <div className="mt-actions">
                    <button
                      className="mt-btn primary"
                      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                      onClick={() => {
                        setFocusedVessel(vessel);
                        setTelemetryVessel(vessel);
                      }}
                    >
                      <MapPin size={13} /> Track
                    </button>
                    <button className="mt-btn secondary" onClick={() => setTelemetryVessel(vessel)}>
                      View Telemetry
                    </button>
                  </div>
                </Popup>
              </Marker>
            ))}
          </MarkerClusterGroup>

          {/* AI-Detected Congestion Zones */}
          {congestionZones.map(zone => (
            <Circle 
              key={`zone-${zone.id}`}
              center={zone.center}
              radius={zone.radius_meters}
              pathOptions={{ color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.25, weight: 2, dashArray: '5, 5' }}
            >
              <Popup className={`mt-style-popup ${isLightMode ? 'light-popup' : 'dark-popup'}`}>
                <div style={{ padding: '15px', textAlign: 'center' }}>
                  <strong style={{ color: '#ef4444', display: 'block', marginBottom: '8px', fontSize: '14px', letterSpacing: '1px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                      <AlertTriangle size={15} /> HIGH CONGESTION ZONE
                    </span>
                  </strong>
                  <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-secondary)' }}>
                    DBSCAN algorithm detected <strong style={{color: 'var(--text-primary)'}}>{zone.vessel_count} vessels</strong> bottlenecked in this sector.
                  </p>
                </div>
              </Popup>
            </Circle>
          ))}

          {/* RENDER COMPUTED NAUTICAL PASSAGE ROUTE & WAYPOINTS */}
          {activeNauticalRoute && activeNauticalRoute.coordinates && (
            <>
              <Polyline
                positions={activeNauticalRoute.coordinates}
                pathOptions={{ color: '#38bdf8', weight: 3, dashArray: '8, 8' }}
              />
              {activeNauticalRoute.waypoints?.map((wp, idx) => (
                <CircleMarker
                  key={`wp-${idx}`}
                  center={wp.coords}
                  radius={5}
                  pathOptions={{
                    color: '#38bdf8',
                    fillColor: '#0a0c10',
                    fillOpacity: 1,
                    weight: 2
                  }}
                >
                  <LeafletTooltip direction="top" offset={[0, -6]} opacity={0.95}>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>
                      <strong>{idx + 1}. {wp.name}</strong>
                      <div>Leg: {wp.leg_distance_nm ?? 0} NM</div>
                      <div>Sea: {wp.wave_state || 'Beaufort 3 (Moderate)'}</div>
                    </div>
                  </LeafletTooltip>
                </CircleMarker>
              ))}
            </>
          )}
          
        </MapContainer>

        <div className="c2-tactical-footer-strip">
          <div className="c2-footer-left">
            <span className="c2-footer-pulse-dot"></span>
            <span className="c2-footer-badge">DATA LINK: AISSTREAM LIVE</span>
            <div className="c2-footer-divider"></div>
            <span className="c2-footer-item">
              RADAR BLIPS: <strong>{vessels.length}</strong>
            </span>
            <div className="c2-footer-divider"></div>
            <span className="c2-footer-item">
              DBSCAN CLUSTERS: <strong className={congestionZones.length > 0 ? 'text-amber' : ''}>{congestionZones.length}</strong>
            </span>
          </div>

          <div className="c2-footer-center">
            <span className="c2-footer-muted">SURVEILLANCE SECTOR:</span>
            <span className="c2-footer-item">BIMP-EAGA / ASEAN GATEWAY</span>
            <div className="c2-footer-divider"></div>
            <span className="c2-footer-muted">ENGINES:</span>
            <span className="c2-footer-accent">RF ETA + DBSCAN ACTIVE</span>
          </div>

          <div className="c2-footer-right">
            <span className="c2-utc-clock">{utcTime}</span>
          </div>
        </div>

        {/* OPTION B: UNIFIED RIGHT WORKBENCH WITH SEGMENTED TAB HEADER */}
        {activeMenu !== 'live_map' && (
          <div className="floating-panel unified-workbench">

            {/* TAB 1: ACTIVE TRAFFIC */}
            {activeMenu === 'traffic' && (
              <div className="workbench-tab-body">
                <div className="traffic-filter-bar-wrapper" ref={filterPopoverRef}>
                  <div className="traffic-search-row">
                    <div className="traffic-search-input-wrap">
                      <Search size={14} className="traffic-search-icon" />
                      <input
                        type="text"
                        className="traffic-search"
                        placeholder="Search name, IMO, MMSI..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                      />
                      {searchTerm && (
                        <button
                          type="button"
                          className="search-clear-btn"
                          onClick={() => setSearchTerm('')}
                          aria-label="Clear search"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      className={`filter-toggle-btn ${isFilterOpen || activeFilterCount > 0 ? 'active' : ''}`}
                      onClick={() => setIsFilterOpen(!isFilterOpen)}
                    >
                      <SlidersHorizontal size={14} />
                      <span>Filters</span>
                      {activeFilterCount > 0 && (
                        <span className="filter-count-badge">{activeFilterCount}</span>
                      )}
                    </button>
                  </div>

                  {isFilterOpen && (
                    <div className="filter-popover">
                      <div className="filter-section">
                        <span className="filter-section-title">NAVIGATION STATUS</span>
                        <div className="filter-segmented-control">
                          {['ALL', 'INBOUND', 'DOCKED'].map((status) => (
                            <button
                              key={status}
                              type="button"
                              className={`seg-btn ${filterStatus === status ? 'active' : ''}`}
                              onClick={() => setFilterStatus(status)}
                            >
                              {status}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="filter-section">
                        <span className="filter-section-title">CARGO CLASSIFICATION</span>
                        <div className="filter-checkbox-grid">
                          {[
                            { id: 'ALL', label: 'All Cargo Classes', dot: 'dot-all' },
                            { id: 'CONTAINER', label: 'Container', dot: 'dot-container' },
                            { id: 'BULK', label: 'Bulk Carrier', dot: 'dot-bulk' },
                            { id: 'TANKER', label: 'Product Tanker', dot: 'dot-tanker' },
                            { id: 'GENERAL', label: 'General Cargo', dot: 'dot-cargo' }
                          ].map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className={`cargo-chip-btn ${cargoFilter === item.id ? 'active' : ''}`}
                              onClick={() => setCargoFilter(item.id)}
                            >
                              <span className={`cargo-dot ${item.dot}`}></span>
                              <span>{item.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="filter-popover-footer">
                        <button
                          type="button"
                          className="filter-reset-link"
                          onClick={() => {
                            setFilterStatus('ALL');
                            setCargoFilter('ALL');
                          }}
                        >
                          <RotateCcw size={11} /> Reset Filters
                        </button>
                        <button
                          type="button"
                          className="filter-done-btn"
                          onClick={() => setIsFilterOpen(false)}
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {activeFilterCount > 0 && (
                  <div className="active-filter-chips">
                    {filterStatus !== 'ALL' && (
                      <span className="active-chip">
                        {filterStatus}
                        <button type="button" className="chip-remove" onClick={() => setFilterStatus('ALL')}>×</button>
                      </span>
                    )}
                    {cargoFilter !== 'ALL' && (
                      <span className="active-chip">
                        {cargoFilter}
                        <button type="button" className="chip-remove" onClick={() => setCargoFilter('ALL')}>×</button>
                      </span>
                    )}
                  </div>
                )}

                <div className="traffic-list">
                  {filteredVessels.length > 0 ? (
                    filteredVessels.map(v => {
                      const computedClass = resolveVesselCargoClass(v);
                      return (
                      <div
                        className={`traffic-card ${getCargoAccentClass(computedClass)}`}
                        key={v.id}
                        onClick={() => setFocusedVessel(v)}
                      >
                        <div className="tc-top">
                          <h4>{v.name}</h4>
                          <span className={`badge ${v.status.toLowerCase()}`}>{v.status}</span>
                        </div>
                        <div className="tc-bottom">
                          <span>{CARGO_CHIP_LABELS[computedClass]}</span>
                          <span>HDG: {v.heading}°</span>
                        </div>
                      </div>
                    )})
                  ) : (
                    <div className="no-results">No vessels found.</div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: PREDICTIVE ANALYTICS */}
            {activeMenu === 'analytics' && (
              <div className="workbench-tab-body">
                <div className="panel-header" style={{ marginBottom: '12px' }}>
                  <h3>Predictive Analytics</h3>
                  <span className={`badge ${analyticsView === 'weather' ? `weather-risk-badge weather-risk-${weatherRiskLevel?.toLowerCase() || 'loading'}` : 'outbound'}`}>
                    {analyticsView === 'weather' ? `${weatherRiskLevel || weatherFeedStatus} • WEATHER` : 'RF ACTIVE'}
                  </span>
                </div>

                <div className="analytics-view-tabs" role="tablist" aria-label="Analytics view">
                  <button
                    type="button"
                    id="analytics-traffic-tab"
                    className={analyticsView === 'traffic' ? 'active' : ''}
                    role="tab"
                    aria-selected={analyticsView === 'traffic'}
                    aria-controls="analytics-traffic-panel"
                    onClick={() => setAnalyticsView('traffic')}
                  >
                    <Ship size={14} /> Traffic &amp; Congestion
                  </button>
                  <button
                    type="button"
                    id="analytics-weather-tab"
                    className={analyticsView === 'weather' ? 'active' : ''}
                    role="tab"
                    aria-selected={analyticsView === 'weather'}
                    aria-controls="analytics-weather-panel"
                    onClick={() => setAnalyticsView('weather')}
                  >
                    <CloudSun size={15} /> Weather Monitoring
                  </button>
                </div>

                {analyticsView === 'traffic' ? (
                  <div
                    className="analytics-view-content traffic-analytics-view"
                    id="analytics-traffic-panel"
                    role="tabpanel"
                    aria-labelledby="analytics-traffic-tab"
                  >
                    <div className="stats-grid" style={{ marginBottom: '16px' }}>
                      <div className="stat-box"><span className="stat-label">Live Traffic</span><span className="stat-value">{vessels.length}</span></div>
                      <div className="stat-box">
                        <span className="stat-label">72h Risk Trend</span>
                        <span className="stat-value" style={{
                          color: riskTrend === 'CRITICAL' ? '#ef4444' : riskTrend === 'ELEVATED' ? '#f59e0b' : '#10b981'
                        }}>
                          {riskTrend}
                        </span>
                      </div>
                    </div>

                    <h4 className="section-title">Congestion Forecast (Time-Series)</h4>
                    <div className="traffic-chart-wrap">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <LineChart data={forecastData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                          <XAxis dataKey="day" stroke="#94a3b8" fontSize={11} tickLine={false} />
                          <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                          <Tooltip content={<AnalyticsTooltip />} cursor={{ stroke: 'rgba(255,255,255,0.1)', strokeWidth: 2 }} />
                          <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '5px' }} />
                          <Line type="monotone" name="Actual Traffic" dataKey="historical" stroke="#3b82f6" strokeWidth={3} dot={{ r: 4, fill: '#3b82f6', strokeWidth: 0 }} />
                          <Line type="monotone" name="AI Forecast" dataKey="predicted" stroke="#f59e0b" strokeWidth={3} strokeDasharray="5 5" dot={{ r: 4, fill: '#f59e0b', strokeWidth: 0 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="threat-matrix-legend">
                      <div className="tm-item">
                        <div className="tm-color-bar" style={{ background: '#10b981' }}></div>
                        <div className="tm-info">
                          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <CheckCircle2 size={14} color="#10b981" /> NOMINAL
                          </strong>
                          <p>Standard traffic flow. Minimal bottleneck probability.</p>
                        </div>
                      </div>
                      <div className="tm-item">
                        <div className="tm-color-bar" style={{ background: '#f59e0b' }}></div>
                        <div className="tm-info">
                          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <AlertTriangle size={14} color="#f59e0b" /> ELEVATED
                          </strong>
                          <p>Developing bottleneck. Route deviations recommended.</p>
                        </div>
                      </div>
                      <div className="tm-item">
                        <div className="tm-color-bar" style={{ background: '#ef4444' }}></div>
                        <div className="tm-info">
                          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <ShieldAlert size={14} color="#ef4444" /> CRITICAL
                          </strong>
                          <p>Severe gridlock detected. Imminent logistics delays.</p>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    className="analytics-view-content analytics-weather-view"
                    id="analytics-weather-panel"
                    role="tabpanel"
                    aria-labelledby="analytics-weather-tab"
                  >
                    <div className="weather-scope-control">
                      <div className="weather-scope-copy">
                        <label htmlFor="weather-location-select">FORECAST LOCATION</label>
                        <span>Choose from 10 ports across 7 ASEAN countries and Timor-Leste.</span>
                      </div>
                      <select
                        id="weather-location-select"
                        value={weatherLocationId}
                        onChange={(event) => setWeatherLocationId(event.target.value)}
                      >
                        {WEATHER_LOCATIONS.map((weatherLocation) => (
                          <option key={weatherLocation.id} value={weatherLocation.id}>
                            {weatherLocation.name} — {weatherLocation.country}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="weather-module-heading">
                      <div>
                        <span className={`weather-live-indicator feed-${weatherFeedStatus.toLowerCase()}`}>
                          <i /> {selectedWeatherLocation.name.toUpperCase()} • {weatherFeedStatus === 'LIVE' ? 'LIVE MODEL' : weatherFeedStatus}
                          {weatherUpdatedAt && <span className="weather-updated-at">UPDATED {weatherUpdatedAt} PHT</span>}
                        </span>
                        <h4>Local Weather Forecast</h4>
                      </div>
                      <span className={`weather-front-chip weather-status-${weatherRiskLevel?.toLowerCase() || 'loading'}`}>
                        <i /> {weatherRiskLevel ? `72H PEAK: ${weatherRiskLevel}` : 'WAITING FOR FEED'}
                      </span>
                    </div>

                    <div className="weather-kpi-grid">
                      <article className="weather-kpi-card wind-kpi">
                        <span className="weather-kpi-icon"><Wind size={16} /></span>
                        <span className="weather-kpi-label">PEAK WIND</span>
                        <strong>{weatherForecastData.length ? weatherExtremes.peakWind : '—'}<small> KTS</small></strong>
                        <span className="weather-kpi-note">MAX OVER NEXT 72H</span>
                      </article>
                      <article className="weather-kpi-card swell-kpi">
                        <span className="weather-kpi-icon"><Waves size={16} /></span>
                        <span className="weather-kpi-label">MAX WAVE (HS)</span>
                        <strong>{weatherForecastData.length ? weatherExtremes.peakWave.toFixed(1) : '—'}<small> M</small></strong>
                        <span className="weather-kpi-note">MAX OVER NEXT 72H</span>
                      </article>
                      <article className="weather-kpi-card pressure-kpi">
                        <span className="weather-kpi-icon"><Gauge size={16} /></span>
                        <span className="weather-kpi-label">CURRENT PRESSURE</span>
                        <strong>{weatherCurrentPressure ?? '—'}<small> HPA</small></strong>
                        <span className="weather-kpi-note">
                          {pressureTrend === null ? '72H TREND PENDING'
                            : `${pressureTrend > 0 ? '↓' : pressureTrend < 0 ? '↑' : '→'} ${Math.abs(pressureTrend)} HPA / 72H`}
                        </span>
                      </article>
                    </div>

                    <div className="weather-chart-heading">
                      <h4 className="section-title">Meteorological Forecast (72-Hour)</h4>
                      <span>OPEN-METEO MODEL • 3-HOUR INTERVALS</span>
                    </div>
                    <div className="weather-chart-wrap">
                      {weatherForecastData.length ? (
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <AreaChart data={weatherForecastData} margin={{ top: 8, right: 0, left: -18, bottom: 0 }}>
                          <defs>
                            <linearGradient id="windForecastFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.28} />
                              <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.01} />
                            </linearGradient>
                            <linearGradient id="waveForecastFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#f5b84b" stopOpacity={0.19} />
                              <stop offset="95%" stopColor="#f5b84b" stopOpacity={0.01} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke="#94a3b8" strokeOpacity={0.13} strokeDasharray="3 5" vertical={false} />
                          <XAxis
                            dataKey="hour"
                            interval={5}
                            tick={{ fill: '#8497a4', fontSize: 9, fontFamily: 'Space Mono, Consolas, monospace' }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            yAxisId="wind"
                            domain={[0, 60]}
                            ticks={[0, 20, 40, 60]}
                            tick={{ fill: '#56c9f4', fontSize: 9, fontFamily: 'Space Mono, Consolas, monospace' }}
                            tickLine={false}
                            axisLine={false}
                            width={32}
                          />
                          <YAxis
                            yAxisId="wave"
                            orientation="right"
                            domain={[0, 10]}
                            ticks={[0, 5, 10]}
                            tick={{ fill: '#f4bd57', fontSize: 9, fontFamily: 'Space Mono, Consolas, monospace' }}
                            tickLine={false}
                            axisLine={false}
                            width={26}
                          />
                          <Tooltip
                            content={<AnalyticsTooltip />}
                            cursor={{ stroke: 'rgba(226, 239, 244, 0.24)', strokeDasharray: '3 3' }}
                          />
                          <Legend
                            verticalAlign="bottom"
                            height={28}
                            iconType="circle"
                            wrapperStyle={{ color: '#a5b4c0', fontSize: '10px', fontFamily: 'Space Mono, Consolas, monospace' }}
                          />
                          <Area
                            yAxisId="wind"
                            type="monotone"
                            dataKey="windKts"
                            name="Wind Speed (KTS)"
                            stroke="#38bdf8"
                            strokeWidth={2.5}
                            fill="url(#windForecastFill)"
                            activeDot={{ r: 4, fill: '#7dd3fc', stroke: '#07131c', strokeWidth: 2 }}
                          />
                          <Area
                            yAxisId="wave"
                            type="monotone"
                            dataKey="waveM"
                            name="Wave Height (Hs)"
                            stroke="#f5b84b"
                            strokeWidth={2.5}
                            fill="url(#waveForecastFill)"
                            activeDot={{ r: 4, fill: '#fcd28b', stroke: '#07131c', strokeWidth: 2 }}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                      ) : (
                        <div className="weather-feed-message" role="status">
                          {weatherFeedStatus === 'LOADING'
                            ? `Loading ${selectedWeatherLocation.name} weather forecast…`
                            : `Weather forecast unavailable${weatherFeedError ? `: ${weatherFeedError}` : '.'}`}
                        </div>
                      )}
                    </div>

                    <div className="threat-matrix-legend weather-threats">
                      <div className={`tm-item threat-nominal ${weatherRiskLevel === 'NOMINAL' ? 'is-current' : ''}`}>
                        <div className="tm-color-bar" style={{ background: '#10b981' }}></div>
                        <div className="tm-info">
                          <strong><CheckCircle2 size={14} color="#10b981" /> NOMINAL</strong>
                          <p>Wind &lt; 25 KTS and waves &lt; 3.5 M.</p>
                        </div>
                      </div>
                      <div className={`tm-item threat-elevated ${weatherRiskLevel === 'ELEVATED' ? 'is-current' : ''}`}>
                        <div className="tm-color-bar" style={{ background: '#f59e0b' }}></div>
                        <div className="tm-info">
                          <strong><AlertTriangle size={14} color="#f59e0b" /> ELEVATED</strong>
                          <p>Wind 25–39 KTS or waves 3.5–5.9 M.</p>
                        </div>
                      </div>
                      <div className={`tm-item threat-critical ${weatherRiskLevel === 'CRITICAL' ? 'is-current' : ''}`}>
                        <div className="tm-color-bar" style={{ background: '#ef4444' }}></div>
                        <div className="tm-info">
                          <strong><ShieldAlert size={14} color="#ef4444" /> CRITICAL</strong>
                          <p>Wind ≥ 40 KTS or waves ≥ 6.0 M.</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: ROUTE PLANNER */}
            {activeMenu === 'routing' && (
              <div className="workbench-tab-body">
                <div className="panel-header" style={{ marginBottom: '12px' }}>
                  <h3>Passage Planner</h3>
                </div>
                <PassagePlannerWidget
                  onRouteCalculated={setActiveNauticalRoute}
                  onClearRoute={() => setActiveNauticalRoute(null)}
                />
              </div>
            )}
          </div>
        )}

        <div className="radar-grid-overlay"></div>
      </main>
    </div>
  );
};

export default Dashboard;