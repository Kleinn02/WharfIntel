import React, { useState, useEffect, useRef } from 'react';
import { Wind, Waves, Gauge, Thermometer, ChevronDown, ChevronUp, CloudSun } from 'lucide-react';
import './LiveWeatherWidget.css';

// --- PREMIUM MULTI-LAYERED METEOROLOGICAL SVGS ---
const WeatherIconClear = () => (
  <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="16" cy="16" r="8" fill="#F59E0B" />
    <path d="M16 4V6M16 26V28M4 16H6M26 16H28M7.5 7.5L9 9M23 23L24.5 24.5M7.5 24.5L9 23M23 9L24.5 7.5" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const WeatherIconPartlyCloudy = () => (
  <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="12" cy="12" r="6" fill="#F59E0B" />
    <path d="M10 20C10 16.6863 12.6863 14 16 14C18.8415 14 21.2212 15.9754 21.8427 18.6322C24.1611 18.966 26 20.957 26 23.3333C26 25.9107 23.9107 28 21.3333 28H11.6667C8.53705 28 6 25.4629 6 22.3333C6 19.3496 8.30403 16.9038 11.2312 16.6841" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const WeatherIconRain = () => (
  <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M10 18C10 14.6863 12.6863 12 16 12C18.8415 12 21.2212 13.9754 21.8427 16.6322C24.1611 16.966 26 18.957 26 21.3333C26 23.9107 23.9107 26 21.3333 26H11.6667C8.53705 26 6 23.4629 6 20.3333C6 17.3496 8.30403 14.9038 11.2312 14.6841" fill="#64748B" stroke="#475569" strokeWidth="1.5" />
    <path d="M13 26L11 30M17 26L15 30M21 26L19 30" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

const WeatherIconThunderstorm = () => (
  <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M10 18C10 14.6863 12.6863 12 16 12C18.8415 12 21.2212 13.9754 21.8427 16.6322C24.1611 16.966 26 18.957 26 21.3333C26 23.9107 23.9107 26 21.3333 26H11.6667C8.53705 26 6 23.4629 6 20.3333C6 17.3496 8.30403 14.9038 11.2312 14.6841" fill="#334155" stroke="#1E293B" strokeWidth="1.5" />
    <path d="M16 24L12 28H16L15 32L20 27H16L17 24H16Z" fill="#FBBF24" stroke="#F59E0B" strokeWidth="1" strokeLinejoin="round" />
  </svg>
);

const WeatherIconOvercast = () => (
  <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M10 20C10 16.6863 12.6863 14 16 14C18.8415 14 21.2212 15.9754 21.8427 18.6322C24.1611 18.966 26 20.957 26 23.3333C26 25.9107 23.9107 28 21.3333 28H11.6667C8.53705 28 6 25.4629 6 22.3333C6 19.3496 8.30403 16.9038 11.2312 16.6841" fill="#94A3B8" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const WindArrow = ({ degree }) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#82a0ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${degree}deg)` }}>
    <line x1="12" y1="19" x2="12" y2="5"></line>
    <polyline points="5 12 12 5 19 12"></polyline>
  </svg>
);

// --- METEOROLOGY ENGINES ---
const getVectorIcon = (code) => {
  if (code === 0) return <WeatherIconClear />;
  if (code >= 1 && code <= 3) return <WeatherIconPartlyCloudy />;
  if (code >= 51 && code <= 67) return <WeatherIconRain />;
  if (code >= 80 && code <= 82) return <WeatherIconRain />;
  if (code >= 95) return <WeatherIconThunderstorm />;
  return <WeatherIconOvercast />;
};

const getOffsetDateString = (offsetDays) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const calculateBeaufort = (windKts) => {
  if (windKts < 7) return { force: 2, label: 'LIGHT', color: 'emerald' };
  if (windKts <= 10) return { force: 3, label: 'GENTLE', color: 'emerald' };
  if (windKts <= 16) return { force: 4, label: 'MODERATE', color: 'amber' };
  if (windKts <= 21) return { force: 5, label: 'FRESH', color: 'amber' };
  if (windKts <= 27) return { force: 6, label: 'STRONG', color: 'coral' };
  return { force: '7+', label: 'GALE', color: 'coral' };
};

const calculateKwonPenalty = (waveHs) => {
  return Math.min(0, -(0.5 * waveHs)).toFixed(2);
};

const LiveWeatherWidget = () => {
  const [envData, setEnvData] = useState({ windSpeed: 0, windDir: 'N', waveHeight: '0.0', pressure: 1013, temp: 28 });
  const [dailyForecast, setDailyForecast] = useState([]);
  const [isExpanded, setIsExpanded] = useState(false);
  const widgetRef = useRef(null);

  // --- DUAL-MODE STATES ---
  const [activeTab, setActiveTab] = useState('FORECAST'); // 'FORECAST' or 'ARCHIVE'
  const [historicalData, setHistoricalData] = useState([]);
  const [historicalRange, setHistoricalRange] = useState('YESTERDAY'); 
  const [customStartDate, setCustomStartDate] = useState(getOffsetDateString(-7));
  const [customEndDate, setCustomEndDate] = useState(getOffsetDateString(-1));
  const [queryTrigger, setQueryTrigger] = useState(0);
  const [isArchiveLoading, setIsArchiveLoading] = useState(false);
  
  // 1. Live Weather & 7-Day Forecast (Forward Mode)
  useEffect(() => {
    const fetchLiveWeather = async () => {
      try {
        const res = await fetch(
          'https://api.open-meteo.com/v1/forecast?latitude=6.9534&longitude=126.2166&current=temperature_2m,surface_pressure,wind_speed_10m,wind_direction_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_direction_10m_dominant&wind_speed_unit=kn&timezone=auto&forecast_days=7'
        );
        if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
        const data = await res.json();
        if (data.error || !data.current || !data.daily?.time) {
          throw new Error(data.reason || 'Malformed Open-Meteo response');
        }

        const current = data.current;
        const windSpeedKts = Number(current.wind_speed_10m) || 0;
        const hsMeters = (0.0246 * Math.pow(windSpeedKts, 2)) / 9.81;
        const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        const dirText = dirs[Math.round((Number(current.wind_direction_10m) || 0) / 45) % 8];

        setEnvData({
          windSpeed: Math.round(windSpeedKts),
          windDir: dirText,
          waveHeight: hsMeters.toFixed(1),
          pressure: Math.round(Number(current.surface_pressure) || 1013),
          temp: Math.round(Number(current.temperature_2m) || 28)
        });

        const codes = data.daily.weather_code || data.daily.weathercode || [];
        const forecast = data.daily.time.map((dateStr, i) => {
          const dayWindKnots = Number(data.daily.wind_speed_10m_max?.[i]) || 0;
          const dayHs = (0.0246 * Math.pow(dayWindKnots, 2)) / 9.81;
          const date = new Date(`${dateStr}T00:00:00`);
          const dow = date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
          const dayName = i === 0 ? 'TODAY' : dow;

          return {
            day: dayName,
            weatherCode: codes[i] ?? 2,
            windSpeed: Math.round(dayWindKnots),
            windDirDeg: Number(data.daily.wind_direction_10m_dominant?.[i]) || 0,
            waveHs: dayHs.toFixed(1),
            tempMax: Math.round(Number(data.daily.temperature_2m_max?.[i]) || 31),
            tempMin: Math.round(Number(data.daily.temperature_2m_min?.[i]) || 25)
          };
        });
        setDailyForecast(forecast.slice(0, 7));
      } catch (e) {
        console.warn('Live weather telemetry fetch failed. Using regional Davao Gulf baseline.', e);
        setDailyForecast((prev) =>
          prev.length > 0
            ? prev
            : Array.from({ length: 7 }, (_, i) => {
                const d = new Date();
                d.setDate(d.getDate() + i);
                const dow = i === 0 ? 'TODAY' : d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
                return {
                  day: dow,
                  weatherCode: i % 3 === 0 ? 1 : 2,
                  windSpeed: 9 + (i % 4),
                  windDirDeg: 65,
                  waveHs: '0.3',
                  tempMax: 31,
                  tempMin: 25
                };
              })
        );
      }
    };
    fetchLiveWeather();
    const interval = setInterval(fetchLiveWeather, 300000);
    return () => clearInterval(interval);
  }, []);

  // 2. Historical Archive Reanalysis Fetcher (Archive Mode)
  useEffect(() => {
    if (activeTab !== 'ARCHIVE') return;

    let start, end;
    if (historicalRange === 'YESTERDAY') {
      start = end = getOffsetDateString(-1);
    } else if (historicalRange === 'PAST_7') {
      start = getOffsetDateString(-7);
      end = getOffsetDateString(-1);
    } else if (historicalRange === 'PAST_30') {
      start = getOffsetDateString(-30);
      end = getOffsetDateString(-1);
    } else if (historicalRange === '1_YEAR_AGO') {
      start = getOffsetDateString(-372); // Exactly 1 year back, 7 day window
      end = getOffsetDateString(-365);
    } else if (historicalRange === 'CUSTOM') {
      if (customStartDate && customEndDate) {
        start = customStartDate;
        end = customEndDate;
      } else return;
    }

    const fetchHistoricalArchive = async () => {
      setIsArchiveLoading(true);
      try {
        const res = await fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=6.9534&longitude=126.2166&start_date=${start}&end_date=${end}&daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_direction_10m_dominant&wind_speed_unit=kn&timezone=auto`);
        const data = await res.json();
        
        if (data.daily) {
          const histCodes = data.daily.weather_code || data.daily.weathercode || [];
          const hist = data.daily.time.map((dateStr, i) => {
            const dayWindKnots = data.daily.wind_speed_10m_max[i] || 0;
            const dayHs = (0.0246 * Math.pow(dayWindKnots, 2)) / 9.81;
            const date = new Date(`${dateStr}T00:00:00`);
            const dow = date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
            const currentYear = new Date().getFullYear();
            const yearStr = date.getFullYear() !== currentYear ? ` '${String(date.getFullYear()).slice(2)}` : '';
            const formattedDate = date.toLocaleDateString('en-US', { month: 'short', day: '2-digit' }).toUpperCase() + yearStr;

            return {
              dow,
              date: formattedDate,
              weatherCode: histCodes[i] || 0,
              windSpeed: Math.round(dayWindKnots),
              windDirDeg: data.daily.wind_direction_10m_dominant[i] || 0,
              waveHs: dayHs.toFixed(1),
              tempMax: Math.round(data.daily.temperature_2m_max[i] || 0),
              tempMin: Math.round(data.daily.temperature_2m_min[i] || 0)
            };
          });
          setHistoricalData(hist);
        }
      } catch (e) {
        console.error("Historical archive fetch failed.", e);
      }
      setIsArchiveLoading(false);
    };

    fetchHistoricalArchive();
  }, [activeTab, historicalRange, queryTrigger]);

  const historicalSummary = React.useMemo(() => {
    if (!historicalData.length) return null;
    let peakWind = 0;
    let peakWindDate = '';
    let maxHs = 0.0;
    let adverseDays = 0;

    historicalData.forEach(day => {
       if (day.windSpeed > peakWind) {
           peakWind = day.windSpeed;
           peakWindDate = `${day.dow}, ${day.date}`;
       }
       if (parseFloat(day.waveHs) > maxHs) {
           maxHs = parseFloat(day.waveHs);
       }
       if (day.windSpeed >= 17 || parseFloat(day.waveHs) >= 1.0) {
           adverseDays++;
       }
    });
    
    return {
        totalDays: historicalData.length,
        peakWind,
        peakWindDate,
        maxHs: maxHs.toFixed(1),
        adverseDays
    };
  }, [historicalData]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (widgetRef.current && !widgetRef.current.contains(event.target)) {
        setIsExpanded(false);
      }
    };
    if (isExpanded) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExpanded]);

  return (
    <div className="live-weather-wrapper" ref={widgetRef}>
      
      {/* 1. COMPACT LIVE HUD CAPSULE */}
      <div className={`c2-environmental-hud ${isExpanded ? 'open' : ''}`} onClick={() => setIsExpanded(!isExpanded)}>
        <div className="c2-env-live-badge">
          <span className="c2-pulse-dot"></span>
          DAVAO GULF • LIVE
        </div>
        
        <div className="c2-hud-metrics-row">
          <div className="c2-env-divider"></div>
          <div className="c2-env-metric">
            <Wind size={13} color="#38bdf8" />
            <span style={{ color: '#38bdf8' }}>{envData.windSpeed} KTS {envData.windDir}</span>
          </div>
          <div className="c2-env-divider"></div>
          <div className="c2-env-metric">
            <Waves size={13} color="#38bdf8" />
            <span style={{ color: '#38bdf8' }}>{envData.waveHeight}M HS</span>
          </div>
          <div className="c2-env-divider"></div>
          <div className="c2-env-metric">
            <Gauge size={13} color="var(--text-secondary)" />
            <span>{envData.pressure} HPA</span>
          </div>
          <div className="c2-env-divider"></div>
          <div className="c2-env-metric">
            <Thermometer size={13} color="var(--text-secondary)" />
            <span>{envData.temp}°C</span>
          </div>
          <div className="c2-env-divider"></div>
          
          <div className="c2-env-metric c2-hud-toggle">
            <CloudSun size={13} color="var(--text-primary)" />
            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </div>
        </div>
      </div>

      {/* 2. DUAL-MODE EXPANDED DRAWER */}
      {isExpanded && (
        <div className="c2-hydro-drawer">
          
          {/* TAB STRIP */}
          <div className="c2-weather-mode-strip">
            <button 
              className={`c2-weather-tab-btn ${activeTab === 'FORECAST' ? 'active' : ''}`} 
              onClick={() => setActiveTab('FORECAST')}
            >
              7-DAY FORECAST
            </button>
            <button 
              className={`c2-weather-tab-btn ${activeTab === 'ARCHIVE' ? 'active' : ''}`} 
              onClick={() => setActiveTab('ARCHIVE')}
            >
              HISTORICAL ARCHIVE
            </button>
          </div>

          {/* TAB CONTENT: FORECAST */}
          {activeTab === 'FORECAST' && dailyForecast.length === 0 && (
            <div className="c2-hist-loading">SYNCING DAVAO GULF METEOROLOGICAL OUTLOOK...</div>
          )}
          {activeTab === 'FORECAST' && dailyForecast.length > 0 && (
            <>
              <div className="c2-hydro-header">7-DAY HYDRO-METEOROLOGICAL OUTLOOK • DAVAO CORRIDOR</div>
              <div className="c2-hydro-grid">
                {dailyForecast.map((day, idx) => (
                  <div key={idx} className="c2-hydro-col" style={{ minWidth: '80px' }}>
                    <span className="c2-hydro-day">{day.day}</span>
                    <div className="c2-hydro-icon-wrap">
                      {getVectorIcon(day.weatherCode)}
                    </div>
                    <div className="c2-hydro-wind">
                      <span>{day.windSpeed} KTS PEAK</span>
                      <WindArrow degree={day.windDirDeg} />
                    </div>
                    <span className="c2-hydro-wave">{day.waveHs}m Hs</span>
                    <div className="c2-hydro-temp">
                      <span className="hi">{day.tempMax}°</span> / <span className="lo">{day.tempMin}°</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* TAB CONTENT: HISTORICAL ARCHIVE */}
          {activeTab === 'ARCHIVE' && (
            <>
              <div className="c2-historical-controls">
                <div className="c2-hist-row-presets">
                  <button className={`c2-hist-pill ${historicalRange === 'YESTERDAY' ? 'active' : ''}`} onClick={() => setHistoricalRange('YESTERDAY')}>YESTERDAY</button>
                  <button className={`c2-hist-pill ${historicalRange === 'PAST_7' ? 'active' : ''}`} onClick={() => setHistoricalRange('PAST_7')}>PAST 7 DAYS</button>
                  <button className={`c2-hist-pill ${historicalRange === 'PAST_30' ? 'active' : ''}`} onClick={() => setHistoricalRange('PAST_30')}>PAST 30 DAYS</button>
                  <button className={`c2-hist-pill ${historicalRange === '1_YEAR_AGO' ? 'active' : ''}`} onClick={() => setHistoricalRange('1_YEAR_AGO')}>1 YEAR AGO (SEASONAL)</button>
                  <button className={`c2-hist-pill ${historicalRange === 'CUSTOM' ? 'active' : ''}`} onClick={() => setHistoricalRange('CUSTOM')}>CUSTOM RANGE</button>
                </div>
                <div className={`c2-hist-row-dates ${historicalRange !== 'CUSTOM' ? 'disabled-visuals' : ''}`}>
                  <span style={{color: 'var(--text-muted)', fontSize: '10px', fontFamily: 'var(--font-mono)'}}>FROM</span>
                  <input type="date" className="c2-hist-date-input" value={customStartDate} onChange={e => {setHistoricalRange('CUSTOM'); setCustomStartDate(e.target.value);}} />
                  <span style={{color: 'var(--text-muted)', fontSize: '10px', fontFamily: 'var(--font-mono)'}}>TO</span>
                  <input type="date" className="c2-hist-date-input" value={customEndDate} onChange={e => {setHistoricalRange('CUSTOM'); setCustomEndDate(e.target.value);}} />
                  <button className="c2-hist-query-btn" onClick={() => {setHistoricalRange('CUSTOM'); setQueryTrigger(prev => prev + 1);}}>QUERY ARCHIVE</button>
                </div>
              </div>

              {historicalSummary && !isArchiveLoading && (
                <div className="c2-hist-summary-strip">
                  <span>TOTAL DAYS: <strong>{historicalSummary.totalDays}</strong></span>
                  <span>PEAK WIND: <strong>{historicalSummary.peakWind} KTS ({historicalSummary.peakWindDate})</strong></span>
                  <span>MAX HS: <strong>{historicalSummary.maxHs}M</strong></span>
                  <span>ADVERSE WEATHER: <strong className={historicalSummary.adverseDays > 0 ? 'adverse-count' : ''}>{historicalSummary.adverseDays} DAYS</strong></span>
                </div>
              )}

              {isArchiveLoading ? (
                <div className="c2-hist-loading">QUERYING ARCHIVE TELEMETRY...</div>
              ) : (
                <div className="c2-hist-scroll-area">
                  <div className="c2-hydro-grid" style={{ width: 'max-content', gap: '24px' }}>
                    {historicalData.map((day, idx) => {
                      const beaufort = calculateBeaufort(day.windSpeed);
                      const kwonPenalty = calculateKwonPenalty(parseFloat(day.waveHs));
                      const isAdverse = parseFloat(day.waveHs) >= 0.8;

                      return (
                        <div key={idx} className="c2-hydro-col">
                          <div className="c2-hydro-day-group">
                            <span className="dow">{day.dow}</span>
                            <span className="date">{day.date}</span>
                          </div>
                          
                          <div className={`c2-hist-badge ${beaufort.color}`}>
                            FORCE {beaufort.force} • {beaufort.label}
                          </div>

                          <div className="c2-hydro-icon-wrap">
                            {getVectorIcon(day.weatherCode)}
                          </div>
                          
                          <div className="c2-hydro-wind">
                            <span>{day.windSpeed} KTS PEAK</span>
                            <WindArrow degree={day.windDirDeg} />
                          </div>
                          
                          <span className="c2-hydro-wave">{day.waveHs}m Hs</span>
                          
                          {parseFloat(kwonPenalty) < 0 && (
                            <div className="c2-kwon-penalty">
                              {kwonPenalty} KTS LOSS
                            </div>
                          )}
                          
                          <div className="c2-hydro-temp">
                            <span className="hi">{day.tempMax}°</span> / <span className="lo">{day.tempMin}°</span>
                          </div>

                          <div className={`c2-demurrage-tag ${isAdverse ? 'verified' : 'nominal'}`}>
                            {isAdverse ? 'WEATHER DELAY VERIFIED' : 'NOMINAL PASSAGE'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

        </div>
      )}
    </div>
  );
};

export default LiveWeatherWidget;