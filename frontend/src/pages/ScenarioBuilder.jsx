import React, { useState } from 'react';
import ScenarioPreview3D from './ScenarioPreview3D';
import {
  CloudLightning,
  SlidersHorizontal,
  Rocket,
  Gauge,
  Timer,
  ShieldCheck,
  HelpCircle,
  Plus,
  Trash2,
} from 'lucide-react';

const WEATHER_PRESETS = [
  {
    value: 'Nominal',
    label: 'Calm',
    detail: 'Clear sky · Wind < 10 kts · Low swell (0.4 m)',
    color: 'safe',
  },
  {
    value: 'Deteriorating',
    label: 'Rough',
    detail: 'Light rain · Wind 22 kts · Sea swell 0.8 m',
    color: 'warning',
  },
  {
    value: 'Cyclone Imminent',
    label: 'Storm',
    detail: 'Heavy rain · Gale wind · 1.4 m waves',
    color: 'critical',
  },
];

const SECTOR_2_CHECKPOINT = 'Sector 2: Checkpoint Evaluation Zone (450m)';

const createEmptyQuestion = () => ({
  checkpoint: SECTOR_2_CHECKPOINT,
  prompt: '',
  options: {
    A: '',
    B: '',
    C: '',
    D: '',
  },
  correctAnswer: 'A',
});

const ScenarioBuilder = ({ onDeploy }) => {
  const [name, setName] = useState('Davao Gulf Crossing & Breakwater Entry');
  const [weather, setWeather] = useState('Nominal');
  const [timeLimit, setTimeLimit] = useState(6);
  const [minimumHullHealth, setMinimumHullHealth] = useState(80);
  const [maxBreakwaterSpeed, setMaxBreakwaterSpeed] = useState(8);
  const [isSaving, setIsSaving] = useState(false);
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(0);

  const [questions, setQuestions] = useState([
    {
      checkpoint: SECTOR_2_CHECKPOINT,
      prompt:
        'A commercial steamer is crossing from your port side on a steady bearing. Under COLREGs Rule 15, what is the safest bridge action?',
      options: {
        A: 'Maintain current course and full sea speed without signaling.',
        B: 'Alter course to starboard to pass astern and reduce speed if needed.',
        C: 'Alter course sharply to port directly across its bow.',
        D: 'Stop engines immediately in the middle of the fairway.',
      },
      correctAnswer: 'B',
    },
  ]);

  const handleQuestionChange = (qIdx, field, value) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === qIdx ? { ...q, [field]: value } : q))
    );
  };

  const handleOptionChange = (qIdx, optionLetter, value) => {
    setQuestions((prev) =>
      prev.map((q, idx) =>
        idx === qIdx
          ? { ...q, options: { ...q.options, [optionLetter]: value } }
          : q
      )
    );
  };

  const addQuestion = () => {
    if (questions.length >= 8) return;
    setQuestions((prev) => [...prev, createEmptyQuestion()]);
  };

  const removeQuestion = (qIdx) => {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((_, idx) => idx !== qIdx));
  };

  const deploy = async (event) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      await onDeploy({
        name: name.trim(),
        scenario_type: 'vessel',
        weather,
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
      {/* SCENARIO TITLE BAR */}
      <div className="scenario-title-field instructor-panel">
        <label className="scenario-input-field" htmlFor="scenario-name">
          <span className="scenario-label">SCENARIO TITLE</span>
          <input
            id="scenario-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Davao Gulf Crossing & Breakwater Entry"
            minLength={2}
            maxLength={160}
            required
          />
        </label>
        <span className="scenario-ready-status">
          <i aria-hidden="true" />
          Vessel Helm Assessment ({questions.length} {questions.length === 1 ? 'Question' : 'Questions'})
        </span>
      </div>

      {/* 2-COLUMN WORKSPACE: LEFT = VESSEL WEATHER & RULES | RIGHT = QUESTION MAKER */}
      <div className="instructor-scenario-grid">
        {/* LEFT COLUMN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
          {/* WEATHER PRESET CARD */}
          <section className="instructor-panel scenario-config-panel">
            <div className="instructor-section-head">
              <div>
                <p className="instructor-eyebrow">VESSEL CONDITIONS</p>
                <h2>Weather Preset</h2>
              </div>
              <CloudLightning size={18} aria-hidden="true" />
            </div>

            <div className="scenario-field-group">
              <span className="scenario-label">SELECT SEA &amp; WEATHER CONDITION</span>
              <div className="scenario-weather-options">
                {WEATHER_PRESETS.map((preset) => (
                  <button
                    type="button"
                    key={preset.value}
                    className={`scenario-weather-option ${preset.color} ${
                      weather === preset.value ? 'selected' : ''
                    }`}
                    onClick={() => setWeather(preset.value)}
                    aria-pressed={weather === preset.value}
                  >
                    <strong>{preset.label}</strong>
                    <small>{preset.detail}</small>
                  </button>
                ))}
              </div>
            </div>

            <ScenarioPreview3D
              weather={weather}
              checkpoint="Sector 3: Crossing Vessel"
            />
          </section>

          {/* PASS / FAIL RULES CARD */}
          <section className="instructor-panel scenario-config-panel">
            <div className="instructor-section-head">
              <div>
                <p className="instructor-eyebrow">GRADING RULES</p>
                <h2>Pass / Fail Rules</h2>
              </div>
              <SlidersHorizontal size={18} aria-hidden="true" />
            </div>

            <div
              className="scenario-criteria-grid"
              style={{ gridTemplateColumns: '1fr', gap: '12px' }}
            >
              <label className="scenario-input-field" htmlFor="scenario-time-limit">
                <span>
                  <Timer size={13} aria-hidden="true" /> TIME LIMIT
                </span>
                <span className="scenario-input-with-unit">
                  <input
                    id="scenario-time-limit"
                    type="number"
                    min="1"
                    max="60"
                    value={timeLimit}
                    onChange={(event) => setTimeLimit(event.target.value)}
                    required
                  />
                  <small>MINUTES</small>
                </span>
              </label>

              <label className="scenario-input-field" htmlFor="scenario-min-hull">
                <span>
                  <ShieldCheck size={13} aria-hidden="true" /> MINIMUM HULL HEALTH
                </span>
                <span className="scenario-input-with-unit">
                  <input
                    id="scenario-min-hull"
                    type="number"
                    min="1"
                    max="100"
                    value={minimumHullHealth}
                    onChange={(event) => setMinimumHullHealth(event.target.value)}
                    required
                  />
                  <small>% HEALTH</small>
                </span>
              </label>

              <label className="scenario-input-field" htmlFor="scenario-max-speed">
                <span>
                  <Gauge size={13} aria-hidden="true" /> MAX ENTRY SPEED
                </span>
                <span className="scenario-input-with-unit">
                  <input
                    id="scenario-max-speed"
                    type="number"
                    min="1"
                    max="25"
                    value={maxBreakwaterSpeed}
                    onChange={(event) => setMaxBreakwaterSpeed(event.target.value)}
                    required
                  />
                  <small>KNOTS (KTS)</small>
                </span>
              </label>
            </div>

            <p className="scenario-field-note">
              Students fail the run if hull health drops below the minimum, vessel heel exceeds 42°, time runs out, or harbor entry speed is exceeded.
            </p>
          </section>
        </div>

        {/* RIGHT COLUMN: QUESTION MAKER */}
        <section
          className="instructor-panel scenario-config-panel"
          style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
        >
          <div className="instructor-section-head">
            <div>
              <p className="instructor-eyebrow">CHECKPOINT ASSESSMENT</p>
              <h2>Question Maker</h2>
            </div>
            <button
              type="button"
              className="instructor-button secondary"
              onClick={addQuestion}
              disabled={questions.length >= 8}
              style={{ minHeight: '34px', padding: '0 12px' }}
            >
              <Plus size={14} aria-hidden="true" />
              <span>Add Question ({questions.length}/8)</span>
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              maxHeight: '560px',
              overflowY: 'auto',
              paddingRight: '4px',
            }}
          >
            {questions.map((q, qIdx) => (
              <div
                key={qIdx}
                onClick={() => setActiveQuestionIdx(qIdx)}
                style={{
                  border: `1px solid ${
                    activeQuestionIdx === qIdx
                      ? 'rgba(130, 160, 255, 0.55)'
                      : 'var(--instructor-border)'
                  }`,
                  borderRadius: '8px',
                  padding: '14px',
                  background: 'var(--scenario-control-bg)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  cursor: 'pointer',
                }}
              >
                {/* Question Card Header */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontFamily: "'Space Mono', monospace",
                      fontSize: '11px',
                      fontWeight: 700,
                      color: '#82a0ff',
                    }}
                  >
                    <HelpCircle size={13} />
                    QUESTION {String(qIdx + 1).padStart(2, '0')}
                  </span>

                  {questions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeQuestion(qIdx)}
                      title="Remove question"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        background: 'rgba(239, 68, 68, 0.08)',
                        color: '#fda4af',
                        borderRadius: '6px',
                        padding: '4px 8px',
                        fontSize: '11px',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={12} />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {/* Fixed Sector 2 Trigger Indicator */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 10px',
                    borderRadius: '5px',
                    border: '1px solid rgba(56, 189, 248, 0.25)',
                    background: 'rgba(56, 189, 248, 0.07)',
                    fontFamily: "'Space Mono', monospace",
                    fontSize: '10.5px',
                    color: '#38bdf8',
                  }}
                >
                  <span>TRIGGER: SECTOR 2 CHECKPOINT ZONE (450m)</span>
                  <span>PAUSE #{qIdx + 1}</span>
                </div>

                {/* Question Prompt */}
                <label className="scenario-input-field">
                  <span className="scenario-label">QUESTION PROMPT</span>
                  <textarea
                    rows={2}
                    value={q.prompt}
                    onChange={(e) =>
                      handleQuestionChange(qIdx, 'prompt', e.target.value)
                    }
                    placeholder="Enter the navigation or COLREGs question shown when the vessel pauses at this checkpoint..."
                    required
                    style={{
                      width: '100%',
                      padding: '9px 10px',
                      borderRadius: '5px',
                      border: '1px solid var(--instructor-border)',
                      background: 'var(--instructor-panel)',
                      color: 'var(--instructor-text)',
                      fontSize: '12px',
                      resize: 'vertical',
                    }}
                  />
                </label>

                {/* Answer Choices A-D */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                  <span className="scenario-label">
                    ANSWER CHOICES (SELECT CORRECT ANSWER)
                  </span>
                  {['A', 'B', 'C', 'D'].map((opt) => {
                    const isCorrect = q.correctAnswer === opt;
                    return (
                      <div
                        key={opt}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <input
                          type="radio"
                          name={`correctAnswer-${qIdx}`}
                          checked={isCorrect}
                          onChange={() =>
                            handleQuestionChange(qIdx, 'correctAnswer', opt)
                          }
                          aria-label={`Mark option ${opt} as correct for question ${qIdx + 1}`}
                          style={{
                            width: '16px',
                            height: '16px',
                            cursor: 'pointer',
                            accentColor: '#10b981',
                          }}
                        />
                        <span
                          style={{
                            fontFamily: "'Space Mono', monospace",
                            fontSize: '11px',
                            fontWeight: 700,
                            color: isCorrect ? '#10b981' : 'var(--instructor-muted)',
                            width: '18px',
                          }}
                        >
                          {opt})
                        </span>
                        <input
                          type="text"
                          value={q.options[opt]}
                          onChange={(e) =>
                            handleOptionChange(qIdx, opt, e.target.value)
                          }
                          placeholder={`Choice ${opt}`}
                          required
                          style={{
                            flex: 1,
                            height: '34px',
                            padding: '0 10px',
                            borderRadius: '5px',
                            border: `1px solid ${
                              isCorrect
                                ? 'rgba(16, 185, 129, 0.5)'
                                : 'var(--instructor-border)'
                            }`,
                            background: 'var(--instructor-panel)',
                            color: 'var(--instructor-text)',
                            fontSize: '12px',
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* DEPLOY BAR */}
      <div className="scenario-deploy-row">
        <div className="scenario-deploy-copy" role="status">
          <i aria-hidden="true" />
          <span>
            <strong>Ready to deploy</strong>
            Students will run the Vessel Helm simulation under {weather} weather with{' '}
            {questions.length} checkpoint {questions.length === 1 ? 'question' : 'questions'}.
          </span>
        </div>
        <button
          className="instructor-button primary scenario-deploy-button"
          type="submit"
          disabled={isSaving}
        >
          <Rocket size={15} aria-hidden="true" />
          {isSaving ? 'Deploying…' : 'Deploy Scenario'}
        </button>
      </div>
    </form>
  );
};

export default ScenarioBuilder;