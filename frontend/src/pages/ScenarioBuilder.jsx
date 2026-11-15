import React, { useState } from 'react';
import ScenarioPreview3D from './ScenarioPreview3D';
import {
  AlertTriangle,
  Anchor,
  CloudLightning,
  Sun,
  Moon,
  Ship,
  SlidersHorizontal,
  Rocket,
  Gauge,
  Timer,
  ShieldCheck,
  Eye,
} from 'lucide-react';

const WEATHER_PRESETS = [
  { value: 'Nominal', label: 'Nominal (Calm)', detail: 'Wind < 10 kts · Low swell (0.4 m)', color: 'safe' },
  { value: 'Deteriorating', label: 'Deteriorating', detail: 'Wind 22 kts · Sea swell 0.8 m', color: 'warning' },
  { value: 'Cyclone Imminent', label: 'Cyclone Imminent', detail: 'Force 9 gale · 1.4 m breakers', color: 'critical' },
];

const ScenarioBuilder = ({ onDeploy }) => {
  const [name, setName] = useState('Coastal Fairway Night Transit');
  const [isSaving, setIsSaving] = useState(false);
  const [weather, setWeather] = useState('Nominal');
  const [timeOfDay, setTimeOfDay] = useState('Night');
  const [scenarioTrack, setScenarioTrack] = useState('Comprehensive Multi-Leg Capstone Assessment');
  const [activeLeg, setActiveLeg] = useState(0);
  const [questions, setQuestions] = useState([
    {
      leg: 'Leg 1: Collision Avoidance',
      hazardType: 'Crossing Vessel',
      title: 'COLREGs: Rule 15 Crossing Situation',
      description: 'A power-driven vessel is crossing your port bow at 2.4 NM, bearing steady. Radar indicates a CPA of 0.1 NM in 8 minutes. You are the stand-on vessel, but the give-way vessel has not altered course.',
      options: {
        A: 'Maintain course and speed; wait 4 more minutes.',
        B: 'Sound 5 short blasts; prepare to alter course to starboard.',
        C: 'Alter course to port to increase CPA.',
        D: 'Reduce speed to 0 KTS immediately.'
      },
      correctAnswer: 'B'
    },
    {
      leg: 'Leg 2: Shoal Navigation',
      hazardType: 'Shallow Reef',
      title: 'Shallow Reef Avoidance',
      description: 'Echo sounder indicates rapidly decreasing depth (UKC 2.1m). Chart shows an unmarked reef formation 0.5 NM directly ahead. Wind is NW 15 KTS.',
      options: {
        A: 'Increase speed to clear the area quickly.',
        B: 'Execute emergency hard-to-starboard turn.',
        C: 'Order engines full astern immediately.',
        D: 'Switch off echo sounder to reset calibration.'
      },
      correctAnswer: 'C'
    },
    {
      leg: 'Leg 3: Fairway Entry',
      hazardType: 'Harbor Breakwaters',
      title: 'Harbor Entry: Fog Bank',
      description: 'Visibility drops to < 0.2 NM entering the fairway. Pilot boarding is scheduled in 15 minutes. VTS is attempting to contact you on VHF Ch 12.',
      options: {
        A: 'Maintain speed to reach pilot on time.',
        B: 'Proceed visually from bridge wings.',
        C: 'Commence fog signals, reduce to safe speed, answer VTS.',
        D: 'Anchor immediately in the fairway.'
      },
      correctAnswer: 'C'
    }
  ]);
  const [timeLimit, setTimeLimit] = useState(6);
  const [minimumHullHealth, setMinimumHullHealth] = useState(80);
  const [maxBreakwaterSpeed, setMaxBreakwaterSpeed] = useState(8);

  const handleQuestionChange = (field, value) => {
    const updated = [...questions];
    updated[activeLeg] = { ...updated[activeLeg], [field]: value };
    setQuestions(updated);
  };

  const handleOptionChange = (optionLetter, value) => {
    const updated = [...questions];
    updated[activeLeg] = { 
      ...updated[activeLeg], 
      options: { ...updated[activeLeg].options, [optionLetter]: value } 
    };
    setQuestions(updated);
  };

  const addEncounter = () => {
    if (questions.length >= 5) return;
    const newIdx = questions.length;
    setQuestions([...questions, {
      leg: `Encounter ${String(newIdx + 1).padStart(2, '0')}`,
      hazardType: 'Crossing Vessel',
      title: 'New Tactical Dilemma',
      description: 'Describe the situational conditions...',
      options: { A: 'Option A', B: 'Option B', C: 'Option C', D: 'Option D' },
      correctAnswer: 'A'
    }]);
    setActiveLeg(newIdx);
  };

  const removeEncounter = (indexToRemove) => {
    if (questions.length <= 1) return;
    const updated = questions.filter((_, idx) => idx !== indexToRemove);
    // Renumber remaining legs
    const renumbered = updated.map((q, idx) => ({ ...q, leg: `Encounter ${String(idx + 1).padStart(2, '0')}` }));
    setQuestions(renumbered);
    setActiveLeg(Math.max(0, activeLeg >= indexToRemove ? activeLeg - 1 : activeLeg));
  };

  const handleTrackChange = (e) => {
    const track = e.target.value;
    setScenarioTrack(track);
    setActiveLeg(0); // Reset tab safely

    if (track === 'Malacca Strait TSS High-Density Transit') {
      setName('Malacca Strait Inbound TSS Transit');
      setWeather('Nominal');
      setTimeOfDay('Day');
      setQuestions([
        { leg: 'Encounter 01', hazardType: 'Crossing Vessel', title: 'TSS Crossing Traffic', description: 'Vessel crossing TSS lane from starboard.', options: { A: 'Maintain course and speed', B: 'Sound 5 short blasts', C: 'Alter course to starboard', D: 'Stop engines' }, correctAnswer: 'C' },
        { leg: 'Encounter 02', hazardType: 'Overtaking Situation', title: 'Overtaking in Fairway', description: 'Slower vessel ahead in the same lane.', options: { A: 'Overtake on port', B: 'Overtake on starboard', C: 'Sound warning', D: 'Reduce speed and follow' }, correctAnswer: 'A' }
      ]);
    } else if (track === 'Restricted Visibility & Blind Radar Fairway') {
      setName('Coastal Fairway Blind Navigation in Dense Fog');
      setWeather('Deteriorating');
      setTimeOfDay('Night');
      setQuestions([
        { leg: 'Encounter 01', hazardType: 'Crossing Vessel', title: 'Radar Contact Forward', description: 'Target detected on radar, 3 NM ahead.', options: { A: 'Maintain speed', B: 'Reduce to safe speed', C: 'Alter course to port', D: 'Stop engines' }, correctAnswer: 'B' },
        { leg: 'Encounter 02', hazardType: 'Head-On Situation', title: 'Restricted Visibility Meeting', description: 'Vessel approaching head-on in fog.', options: { A: 'Alter course to starboard', B: 'Alter course to port', C: 'Sound 1 prolonged blast', D: 'Maintain course' }, correctAnswer: 'A' }
      ]);
    } else if (track === 'Port Approach & Breakwater Entry') {
      setName('Harbor Basin Entry & Berthing Approach');
      setWeather('Nominal');
      setTimeOfDay('Night');
      setQuestions([
        { leg: 'Encounter 01', hazardType: 'Shallow Reef', title: 'Shoal Waters Ahead', description: 'Approaching shallow bank near fairway.', options: { A: 'Increase speed', B: 'Monitor UKC and steer clear', C: 'Drop anchor', D: 'Ignore sounder' }, correctAnswer: 'B' },
        { leg: 'Encounter 02', hazardType: 'Harbor Breakwaters', title: 'Breakwater Approach', description: 'Entering the harbor breakwaters.', options: { A: 'Full ahead', B: 'Reduce speed to 6 kts', C: 'Hard to port', D: 'Reverse engines' }, correctAnswer: 'B' }
      ]);
    } else if (track === 'Heavy Weather & Anti-Heel Emergency') {
      setName('Open Ocean Heavy Swell Survival Drill');
      setWeather('Cyclone Imminent');
      setTimeOfDay('Night');
      setQuestions([
        { leg: 'Encounter 01', hazardType: 'Restricted Maneuverability', title: 'Broach Avoidance', description: 'Heavy following seas causing yaw.', options: { A: 'Maintain course', B: 'Adjust heading to ride swells', C: 'Stop engines', D: 'Turn beam to sea' }, correctAnswer: 'B' }
      ]);
    } else if (track === 'Coastal Night Watchkeeping & AtoN Drill') {
      setName('Archipelagic Passage Night Watch');
      setWeather('Nominal');
      setTimeOfDay('Night');
      setQuestions([
        { leg: 'Encounter 01', hazardType: 'Crossing Vessel', title: 'Light Recognition', description: 'Red light observed on starboard bow.', options: { A: 'Stand on', B: 'Give way', C: 'Sound horn', D: 'Call Master' }, correctAnswer: 'B' },
        { leg: 'Encounter 02', hazardType: 'Shallow Reef', title: 'Flashing Beacon', description: 'Uncharted flashing light ahead.', options: { A: 'Maintain course', B: 'Verify chart and alter course', C: 'Increase speed', D: 'Turn off lights' }, correctAnswer: 'B' }
      ]);
    } else if (track === 'Comprehensive Multi-Leg Capstone Assessment') {
      setName('Coastal Fairway Night Transit & Collision Avoidance');
      setWeather('Nominal');
      setTimeOfDay('Night');
      setQuestions([
        {
          leg: 'Encounter 01', hazardType: 'Crossing Vessel', title: 'COLREGs: Rule 15 Crossing Situation', description: 'A power-driven vessel is crossing your port bow at 2.4 NM, bearing steady. Radar indicates a CPA of 0.1 NM in 8 minutes. You are the stand-on vessel, but the give-way vessel has not altered course.',
          options: { A: 'Maintain course and speed; wait 4 more minutes.', B: 'Sound 5 short blasts; prepare to alter course to starboard.', C: 'Alter course to port to increase CPA.', D: 'Reduce speed to 0 KTS immediately.' }, correctAnswer: 'B'
        },
        {
          leg: 'Encounter 02', hazardType: 'Shallow Reef', title: 'Shallow Reef Avoidance', description: 'Echo sounder indicates rapidly decreasing depth (UKC 2.1m). Chart shows an unmarked reef formation 0.5 NM directly ahead. Wind is NW 15 KTS.',
          options: { A: 'Increase speed to clear the area quickly.', B: 'Execute emergency hard-to-starboard turn.', C: 'Order engines full astern immediately.', D: 'Switch off echo sounder to reset calibration.' }, correctAnswer: 'C'
        },
        {
          leg: 'Encounter 03', hazardType: 'Harbor Breakwaters', title: 'Harbor Entry: Fog Bank', description: 'Visibility drops to < 0.2 NM entering the fairway. Pilot boarding is scheduled in 15 minutes. VTS is attempting to contact you on VHF Ch 12.',
          options: { A: 'Maintain speed to reach pilot on time.', B: 'Proceed visually from bridge wings.', C: 'Commence fog signals, reduce to safe speed, answer VTS.', D: 'Anchor immediately in the fairway.' }, correctAnswer: 'C'
        }
      ]);
    }
  };

  const deploy = async (event) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      await onDeploy({
        name: name.trim(),
        weather,
        time_of_day: timeOfDay,
        scenario_track: scenarioTrack,
        questions,
        time_limit_minutes: Number(timeLimit),
        minimum_hull_health: Number(minimumHullHealth),
        max_breakwater_speed: Number(maxBreakwaterSpeed),
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form className="instructor-scenario-form" onSubmit={deploy}>
      <div className="scenario-title-field instructor-panel">
        <label className="scenario-input-field" htmlFor="scenario-name">
          <span className="scenario-label">SCENARIO NAME</span>
          <input
            id="scenario-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Coastal departure in deteriorating swell"
            minLength={2}
            maxLength={160}
            required
          />
        </label>
        <span className="scenario-ready-status">
          <i aria-hidden="true" />
          Ready to configure
        </span>
      </div>

      <div className="instructor-scenario-grid">
        <section className="instructor-panel scenario-config-panel">
          <div className="instructor-section-head">
            <div>
              <p className="instructor-eyebrow">METEOROLOGICAL DECK</p>
              <h2>Weather &amp; ocean dynamics</h2>
            </div>
            <CloudLightning size={18} aria-hidden="true" />
          </div>

          <div className="scenario-field-group">
            <span className="scenario-label">ATMOSPHERIC PRESET</span>
            <div className="scenario-weather-options">
              {WEATHER_PRESETS.map((preset) => (
                <button
                  type="button"
                  key={preset.value}
                  className={`scenario-weather-option ${preset.color} ${weather === preset.value ? 'selected' : ''}`}
                  onClick={() => setWeather(preset.value)}
                  aria-pressed={weather === preset.value}
                >
                  <strong>{preset.label}</strong>
                  <small>{preset.detail}</small>
                </button>
              ))}
            </div>
          </div>

          <div className="scenario-field-group">
            <span className="scenario-label">SCENARIO TRACK / MISSION PROFILE</span>
            <select
              className="scenario-select-field"
              style={{ width: '100%', padding: '12px', background: 'rgba(255, 255, 255, 0.05)', color: '#fff', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '6px', fontSize: '14px', marginTop: '6px' }}
              value={scenarioTrack}
              onChange={handleTrackChange}
            >
              <option value="Comprehensive Multi-Leg Capstone Assessment">Comprehensive Multi-Leg Capstone Assessment</option>
              <option value="Malacca Strait TSS High-Density Transit">Malacca Strait TSS High-Density Transit</option>
              <option value="Restricted Visibility & Blind Radar Fairway">Restricted Visibility & Blind Radar Fairway</option>
              <option value="Port Approach & Breakwater Entry">Port Approach & Breakwater Entry</option>
              <option value="Heavy Weather & Anti-Heel Emergency">Heavy Weather & Anti-Heel Emergency</option>
              <option value="Coastal Night Watchkeeping & AtoN Drill">Coastal Night Watchkeeping & AtoN Drill</option>
            </select>
          </div>

          <div className="scenario-time-toggle">
            <span className="scenario-label">TIME OF DAY</span>
            <div role="group" aria-label="Time of day">
              <button
                type="button"
                className={timeOfDay === 'Day' ? 'selected' : ''}
                onClick={() => setTimeOfDay('Day')}
                aria-pressed={timeOfDay === 'Day'}
              >
                <Sun size={14} aria-hidden="true" /> Day
              </button>
              <button
                type="button"
                className={timeOfDay === 'Night' ? 'selected' : ''}
                onClick={() => setTimeOfDay('Night')}
                aria-pressed={timeOfDay === 'Night'}
              >
                <Moon size={14} aria-hidden="true" /> Night
              </button>
            </div>
          </div>

          <ScenarioPreview3D 
            weather={weather} 
            timeOfDay={timeOfDay} 
            hazardType={questions[activeLeg].hazardType} 
          />
        </section>

        <section className="instructor-panel scenario-config-panel">
          <div className="instructor-section-head">
            <div>
              <p className="instructor-eyebrow">TACTICAL ENCOUNTER BUILDER</p>
              <h2>Dilemmas &amp; 3D Hazards</h2>
            </div>
            <Ship size={18} aria-hidden="true" />
          </div>

          <div className="scenario-leg-tabs" style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
            {questions.map((_, idx) => (
              <div key={idx} style={{ display: 'flex', flex: 1, minWidth: '110px' }}>
                <button
                  type="button"
                  style={{
                    flex: 1, padding: '10px 6px', borderRadius: '6px 0 0 6px',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    backgroundColor: activeLeg === idx ? '#38bdf8' : 'transparent',
                    color: activeLeg === idx ? '#050811' : '#cbd5e1',
                    cursor: 'pointer', fontWeight: 'bold', fontSize: '12px'
                  }}
                  onClick={() => setActiveLeg(idx)}
                >
                  Encounter {String(idx + 1).padStart(2, '0')}
                </button>
                {questions.length > 1 && (
                  <button
                    type="button"
                    title="Remove encounter"
                    style={{
                      padding: '10px 8px', borderRadius: '0 6px 6px 0',
                      border: '1px solid rgba(56, 189, 248, 0.3)', borderLeft: 'none',
                      backgroundColor: activeLeg === idx ? '#2096ca' : 'rgba(255,255,255,0.05)',
                      color: activeLeg === idx ? '#000' : '#cbd5e1',
                      cursor: 'pointer', fontSize: '12px'
                    }}
                    onClick={() => removeEncounter(idx)}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
            {questions.length < 5 && (
              <button
                type="button"
                style={{
                  padding: '10px 14px', borderRadius: '6px', border: '1px dashed rgba(56, 189, 248, 0.5)',
                  backgroundColor: 'transparent', color: '#38bdf8', cursor: 'pointer',
                  fontWeight: 'bold', fontSize: '12px'
                }}
                onClick={addEncounter}
              >
                + Add
              </button>
            )}
          </div>

          <div className="scenario-builder-content" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="scenario-field-group">
              <span className="scenario-label">LINKED 3D HAZARD TYPE</span>
              <select
                className="scenario-select-field"
                style={{ width: '100%', padding: '12px', background: 'rgba(255, 255, 255, 0.05)', color: '#fff', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '6px' }}
                value={questions[activeLeg].hazardType}
                onChange={(e) => handleQuestionChange('hazardType', e.target.value)}
              >
                <option value="Crossing Vessel">Crossing Vessel (COLREGs Rule 15)</option>
                <option value="Head-On Situation">Head-On Situation (COLREGs Rule 14)</option>
                <option value="Overtaking Situation">Overtaking Situation (COLREGs Rule 13)</option>
                <option value="Restricted Maneuverability">Restricted Maneuverability (Rule 27)</option>
                <option value="Shallow Reef">Shallow Reef</option>
                <option value="Harbor Breakwaters">Harbor Breakwaters</option>
              </select>
            </div>

            <label className="scenario-input-field">
              <span className="scenario-label">QUESTION TITLE</span>
              <input
                type="text"
                value={questions[activeLeg].title}
                onChange={(e) => handleQuestionChange('title', e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box' }}
              />
            </label>

            <label className="scenario-input-field">
              <span className="scenario-label">TACTICAL BRIEFING / DILEMMA DESCRIPTION</span>
              <textarea
                rows={3}
                value={questions[activeLeg].description}
                onChange={(e) => handleQuestionChange('description', e.target.value)}
                style={{ width: '100%', padding: '12px', background: 'rgba(255, 255, 255, 0.05)', color: '#fff', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '6px', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
              />
            </label>

            <div className="scenario-options-grid">
              <span className="scenario-label" style={{ display: 'block', marginBottom: '8px' }}>MULTIPLE CHOICE OPTIONS &amp; CORRECT ANSWER</span>
              {['A', 'B', 'C', 'D'].map((opt) => (
                <div key={opt} className="scenario-option-row" style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
                  <input
                    type="radio"
                    name={`correctAnswer-${activeLeg}`}
                    checked={questions[activeLeg].correctAnswer === opt}
                    onChange={() => handleQuestionChange('correctAnswer', opt)}
                    aria-label={`Set option ${opt} as correct`}
                    style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#38bdf8' }}
                  />
                  <span className="scenario-opt-label" style={{ fontWeight: 'bold', color: '#94a3b8' }}>{opt})</span>
                  <input
                    type="text"
                    className="scenario-opt-input"
                    value={questions[activeLeg].options[opt]}
                    onChange={(e) => handleOptionChange(opt, e.target.value)}
                    style={{ flex: 1, padding: '10px', background: 'rgba(255, 255, 255, 0.05)', color: '#fff', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '6px' }}
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="instructor-panel scenario-config-panel scenario-assessment-panel">
          <div className="instructor-section-head">
            <div>
              <p className="instructor-eyebrow">TRAINEE BENCHMARKS</p>
              <h2>Pass / fail thresholds</h2>
            </div>
            <SlidersHorizontal size={18} aria-hidden="true" />
          </div>

          <div className="scenario-criteria-grid">
            <label className="scenario-input-field" htmlFor="scenario-time-limit">
              <span><Timer size={13} aria-hidden="true" /> BERTHING TIME LIMIT</span>
              <span className="scenario-input-with-unit">
                <input
                  id="scenario-time-limit"
                  type="number"
                  min="1"
                  max="60"
                  value={timeLimit}
                  onChange={(event) => setTimeLimit(event.target.value)}
                />
                <small>MINUTES</small>
              </span>
            </label>

            <label className="scenario-input-field" htmlFor="scenario-min-hull">
              <span><ShieldCheck size={13} aria-hidden="true" /> MINIMUM HULL HEALTH</span>
              <span className="scenario-input-with-unit">
                <input
                  id="scenario-min-hull"
                  type="number"
                  min="1"
                  max="100"
                  value={minimumHullHealth}
                  onChange={(event) => setMinimumHullHealth(event.target.value)}
                />
                <small>% INTEGRITY</small>
              </span>
            </label>

            <label className="scenario-input-field" htmlFor="scenario-max-speed">
              <span><Gauge size={13} aria-hidden="true" /> MAX BREAKWATER SPEED</span>
              <span className="scenario-input-with-unit">
                <input
                  id="scenario-max-speed"
                  type="number"
                  min="1"
                  max="25"
                  value={maxBreakwaterSpeed}
                  onChange={(event) => setMaxBreakwaterSpeed(event.target.value)}
                />
                <small>KNOTS (SOG)</small>
              </span>
            </label>
          </div>

          <p className="scenario-field-note">
            Trainees fail if hull health falls below the threshold, capsize exceeds 42°, or harbor entry speed is breached.
          </p>
        </section>
      </div>

      <div className="scenario-deploy-row">
        <div className="scenario-deploy-copy" role="status">
          <i aria-hidden="true" />
          <span>
            <strong>Configuration ready</strong>
            Review the conditions, then deploy this scenario to the trainee workspace.
          </span>
        </div>
        <button
          className="instructor-button primary scenario-deploy-button"
          type="submit"
          disabled={isSaving}
        >
          <Rocket size={15} aria-hidden="true" />
          {isSaving ? 'Deploying…' : 'Deploy scenario'}
        </button>
      </div>
    </form>
  );
};

export default ScenarioBuilder;
