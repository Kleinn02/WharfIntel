import React, { createElement, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Compass,
  FileText,
  Gauge,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Ship,
  Users,
  X,
} from 'lucide-react';
import ScenarioBuilder from './ScenarioBuilder';
import StudentPerformanceTable from './StudentPerformanceTable';
import WorkspaceThemeToggle from './WorkspaceThemeToggle';
import useWorkspaceTheme from './useWorkspaceTheme';
import './InstructorDashboard.css';

const SECTION_COPY = {
  overview: ['Command Overview', 'Training operations and live helm assessment telemetry at a glance.'],
  scenario: ['Scenario Builder', 'Configure environmental conditions and simulation pass criteria.'],
  students: ['Student Roster', 'Review trainee performance, active statuses, and simulation telemetry.'],
  records: ['Assessment Records', 'Inspect detailed pass/fail results from completed vessel simulations.'],
};

const API_BASE = 'http://127.0.0.1:8000';

const fetchInstructorDashboard = async () => {
  const response = await fetch(`${API_BASE}/api/instructor/dashboard`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('access_token') || ''}` },
  });
  if (!response.ok) {
    throw new Error(response.status === 401 ? 'Your session expired. Please sign in again.' : 'Unable to load instructor data.');
  }
  return response.json();
};

const SIDEBAR_ITEMS = [
  { id: 'overview', label: 'Command Overview', icon: LayoutDashboard },
  { id: 'scenario', label: 'Scenario Builder', icon: Ship },
  { id: 'students', label: 'Student Roster', icon: Users },
  { id: 'records', label: 'Assessment Records', icon: FileText },
];

const DedicatedSidebar = ({
  activeSection,
  onNavigate,
  onRequestSignOut,
  pendingCount,
  recordsCount,
  username,
}) => (
  <aside className="instructor-workspace-sidebar">
    <div className="instructor-brand">
      <span className="instructor-brand-mark" aria-hidden="true">
        <Compass size={19} color="#ffffff" />
      </span>
      <span>
        <strong>WharfIntel</strong>
        <small>INSTRUCTOR PORTAL</small>
      </span>
    </div>

    <nav className="instructor-workspace-nav" aria-label="Simulation workspace navigation">
      <span className="instructor-nav-heading">SIMULATION WORKSPACE</span>
      {SIDEBAR_ITEMS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className={`instructor-workspace-nav-item ${activeSection === id ? 'is-active' : ''}`}
          onClick={() => onNavigate(id)}
          aria-current={activeSection === id ? 'page' : undefined}
        >
          <Icon size={16} />
          <span>{label}</span>
          {id === 'students' && pendingCount > 0 && (
            <span className="instructor-nav-count">{pendingCount}</span>
          )}
          {id === 'records' && (
            <span className="instructor-nav-badge">{recordsCount}</span>
          )}
        </button>
      ))}
    </nav>

    <div className="instructor-sidebar-footer">
      <div className="instructor-sidebar-profile">
        <span className="instructor-avatar">{username.slice(0, 1).toUpperCase()}</span>
        <span>
          <strong>{username}</strong>
          <small>Instructor</small>
        </span>
      </div>
      <button className="instructor-sidebar-logout" type="button" onClick={onRequestSignOut}>
        <LogOut size={16} />
        <span>Sign out</span>
      </button>
    </div>
  </aside>
);

const InstructorDashboard = () => {
  const navigate = useNavigate();
  const [isLightMode, toggleTheme] = useWorkspaceTheme();
  const [activeSection, setActiveSection] = useState('overview');
  const [search, setSearch] = useState('');
  const [rosterStatusFilter, setRosterStatusFilter] = useState('all');
  const [recordResultFilter, setRecordResultFilter] = useState('all');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [notice, setNotice] = useState('');
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [dashboard, setDashboard] = useState({ students: [], scenarios: [], assessments: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const username = localStorage.getItem('username') || 'Instructor';
  const role = (localStorage.getItem('role') || '').toLowerCase();

  const { students, scenarios, assessments } = dashboard;
  const activeStudentsCount = students.filter((s) => (s.status || 'Active') === 'Active').length;
  const pendingReviews = students.filter((student) => student.status === 'Needs review').length;
  const averageScore = assessments.length
    ? Math.round(assessments.reduce((sum, record) => sum + record.score, 0) / assessments.length)
    : 0;

  const passedRecordsCount = assessments.filter((r) => r.result === 'Passed').length;
  const failedRecordsCount = assessments.filter((r) => r.result === 'Failed').length;

  const records = useMemo(
    () =>
      assessments.map((record) => ({
        ...record,
        student:
          students.find((student) => student.studentId === record.studentId) || {
            studentId: record.studentId,
            name: record.student,
            finalHealth: record.finalHealth,
            timeTaken: record.timeSeconds,
            maxHeel: record.maxHeel,
            collisions: record.collisions,
            history: [],
          },
      })),
    [assessments, students]
  );

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((record) => {
      const matchesResult =
        recordResultFilter === 'all' ||
        (record.result || '').toLowerCase() === recordResultFilter.toLowerCase();
      const matchesQuery =
        !q ||
        `${record.student.name} ${record.student.studentId} ${record.scenario} ${record.result}`
          .toLowerCase()
          .includes(q);
      return matchesResult && matchesQuery;
    });
  }, [records, recordResultFilter, search]);

  const refreshDashboard = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setDashboard(await fetchInstructorDashboard());
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchInstructorDashboard()
      .then((data) => {
        if (active) setDashboard(data);
      })
      .catch((error) => {
        if (active) setLoadError(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const navigateSection = (section) => {
    setActiveSection(section);
    setSearch('');
    setRosterStatusFilter('all');
    setRecordResultFilter('all');
    document.querySelector('.instructor-content-scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showNotice = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3500);
  };

  const logout = () => {
    localStorage.removeItem('username');
    localStorage.removeItem('role');
    localStorage.removeItem('access_token');
    navigate('/');
  };

  if (role !== 'instructor' && role !== 'admin') {
    return (
      <div className="instructor-page instructor-workspace-layout theme-dark">
        <section className="instructor-access-panel">
          <p className="instructor-eyebrow">RESTRICTED WORKSPACE</p>
          <h1>Instructor access required</h1>
          <p>Sign in with an instructor account to open simulation operations.</p>
          <button className="instructor-button primary" type="button" onClick={() => navigate('/')}>
            Back to home page
          </button>
        </section>
      </div>
    );
  }

  const [title, description] = SECTION_COPY[activeSection];
  const metrics = [
    {
      label: 'Total Active Students',
      value: students.length,
      detail: 'Registered student accounts',
      icon: Users,
      tone: 'cyan',
    },
    {
      label: 'Scenarios Deployed',
      value: scenarios.length,
      detail: 'Saved scenario configurations',
      icon: Ship,
      tone: 'blue',
    },
    {
      label: 'Average Assessment Score',
      value: assessments.length ? `${averageScore}%` : '—',
      detail: assessments.length ? `Across ${assessments.length} completed runs` : 'Awaiting completed runs',
      icon: Gauge,
      tone: 'amber',
    },
    {
      label: 'Pending Reviews',
      value: pendingReviews,
      detail: pendingReviews > 0 ? 'Failed runs need attention' : 'All runs reviewed',
      icon: AlertTriangle,
      tone: 'rose',
    },
  ];

  return (
    <div className={`instructor-page instructor-workspace-layout ${isLightMode ? '' : 'theme-dark'}`}>
      <DedicatedSidebar
        activeSection={activeSection}
        onNavigate={navigateSection}
        onRequestSignOut={() => setShowSignOutConfirm(true)}
        pendingCount={pendingReviews}
        recordsCount={assessments.length}
        username={username}
      />

      <div className="instructor-shell">
        <header className="instructor-topbar">
          <span className="instructor-breadcrumb">
            VESSEL SIMULATION <span>/</span> {title.toUpperCase()}
          </span>
          <div className="instructor-topbar-actions">
            <WorkspaceThemeToggle isLightMode={isLightMode} onToggle={toggleTheme} />
            <span className="instructor-topbar-user">
              <i /> {username} (Instructor)
            </span>
          </div>
        </header>

        <main
          className={`instructor-content-scroll ${
            activeSection === 'overview' ? 'is-overview-view' : ''
          } ${activeSection === 'scenario' ? 'is-scenario-view' : ''}`}
        >
          {loadError && (
            <div className="overview-error-banner" role="alert">
              <AlertTriangle size={14} />
              <span>{loadError}</span>
              <button type="button" className="overview-error-retry" onClick={refreshDashboard}>
                <RefreshCw size={12} /> Retry
              </button>
            </div>
          )}
          {loading && (
            <p className="instructor-data-note" role="status">
              Loading instructor data…
            </p>
          )}

          <section className="instructor-heading">
            <div>
              <p className="instructor-eyebrow">
                <span /> SIMULATION OPERATIONS / INSTRUCTOR
              </p>
              <h1>{title}</h1>
              <p>{description}</p>
            </div>
            {activeSection === 'overview' && (
              <div className="instructor-quick-actions">
                <button
                  type="button"
                  className="instructor-button primary"
                  onClick={() => navigateSection('scenario')}
                >
                  <Ship size={14} /> Create scenario
                </button>
                <button
                  type="button"
                  className="instructor-button secondary"
                  onClick={() => navigateSection('students')}
                >
                  <Users size={14} /> View student roster
                </button>
              </div>
            )}
          </section>

          {activeSection === 'overview' && !loading && !loadError && (
            <div className="overview-status-strip">
              <span className="overview-status-dot" />
              <span>System operational</span>
              <span className="overview-status-sep" />
              <span>
                {students.length} student{students.length !== 1 ? 's' : ''} registered
              </span>
              <span className="overview-status-sep" />
              <span>
                {scenarios.length} scenario{scenarios.length !== 1 ? 's' : ''} deployed
              </span>
              {pendingReviews > 0 && (
                <>
                  <span className="overview-status-sep" />
                  <span className="overview-status-alert">
                    <AlertTriangle size={11} /> {pendingReviews} pending review
                    {pendingReviews !== 1 ? 's' : ''}
                  </span>
                </>
              )}
            </div>
          )}

          {/* 1. COMMAND OVERVIEW TAB */}
          {activeSection === 'overview' && (
            <div className="overview-fill-wrapper">
              <section className="instructor-metrics" aria-label="Simulation operations metrics">
                {metrics.map(({ label, value, detail, icon, tone }) => (
                  <article className="instructor-metric-card" key={label}>
                    <div className="instructor-metric-copy">
                      <span>{label}</span>
                      <strong>{value}</strong>
                      <small>{detail}</small>
                    </div>
                    <span className={`instructor-metric-icon tone-${tone}`}>
                      {createElement(icon)}
                    </span>
                  </article>
                ))}
              </section>

              <div className="instructor-overview-grid instructor-overview-grid--two-col">
                {/* LEFT — Simulation Activity */}
                <section className="instructor-panel instructor-activity-panel">
                  <div className="instructor-section-head">
                    <div>
                      <p className="instructor-eyebrow">
                        <span /> RECENT TELEMETRY
                      </p>
                      <h2>Simulation activity</h2>
                    </div>
                    <button
                      className="instructor-panel-link"
                      type="button"
                      onClick={() => navigateSection('records')}
                    >
                      Assessment records <ArrowRight size={12} />
                    </button>
                  </div>

                  {assessments.length > 0 ? (
                    <div className="instructor-activity-list">
                      {assessments.slice(0, 6).map((item) => (
                        <article
                          className="instructor-activity-row simulation-activity-row"
                          key={`${item.student}-${item.scenario}-${item.date}`}
                        >
                          <span
                            className={`instructor-activity-avatar ${
                              item.result === 'Failed' ? 'is-pending' : ''
                            }`}
                          >
                            {item.student.slice(0, 1).toUpperCase()}
                          </span>
                          <div>
                            <strong>{item.student}</strong>
                            <span>
                              {item.scenario} · {item.score}%
                            </span>
                          </div>
                          <span
                            className={`instructor-activity-status ${
                              item.result === 'Passed' ? 'is-complete' : 'is-pending'
                            }`}
                          >
                            {item.result}
                          </span>
                          <time>{new Date(item.date).toLocaleString()}</time>
                        </article>
                      ))}
                    </div>
                  ) : !loading ? (
                    <div className="overview-empty-state">
                      <span className="overview-empty-icon">
                        <Activity size={22} />
                      </span>
                      <p>No completed simulation assessments yet.</p>
                      <small>
                        Assessments will appear here automatically once students complete runs.
                      </small>
                      <button
                        type="button"
                        className="instructor-button primary overview-empty-cta"
                        onClick={() => navigateSection('scenario')}
                      >
                        <Ship size={14} /> Build &amp; Deploy a Scenario
                      </button>
                    </div>
                  ) : null}
                </section>

                {/* RIGHT — Deployed Scenarios */}
                <section className="instructor-panel instructor-agenda-panel">
                  <div className="instructor-section-head">
                    <div>
                      <p className="instructor-eyebrow">
                        <span /> SCENARIO LIBRARY
                      </p>
                      <h2>Deployed scenarios</h2>
                    </div>
                    <button
                      className="instructor-panel-link"
                      type="button"
                      onClick={() => navigateSection('scenario')}
                    >
                      Open builder <ArrowRight size={12} />
                    </button>
                  </div>

                  {scenarios.length > 0 ? (
                    <div className="scenario-deployed-list">
                      {scenarios.slice(0, 6).map((scenario) => (
                        <article className="scenario-deployed-row" key={scenario.name}>
                          <span className="scenario-deployed-icon">
                            <Ship size={15} />
                          </span>
                          <div>
                            <strong>{scenario.name}</strong>
                            <small>
                              {scenario.configuration?.weather || 'Standard'} ·{' '}
                              {scenario.configuration?.time_of_day || 'Day'}
                            </small>
                          </div>
                          <span className="instructor-status status-active">
                            {scenario.status || 'Active'}
                          </span>
                        </article>
                      ))}
                    </div>
                  ) : !loading ? (
                    <div className="overview-empty-state">
                      <span className="overview-empty-icon">
                        <Ship size={22} />
                      </span>
                      <p>No scenarios deployed yet.</p>
                      <small>
                        Create a custom weather and obstacle course for student helm evaluation.
                      </small>
                      <button
                        type="button"
                        className="instructor-button primary overview-empty-cta"
                        onClick={() => navigateSection('scenario')}
                      >
                        <Plus size={14} /> Create First Scenario
                      </button>
                    </div>
                  ) : null}
                </section>
              </div>
            </div>
          )}

          {/* 2. SCENARIO BUILDER TAB */}
          {activeSection === 'scenario' && (
            <ScenarioBuilder
              onDeploy={async (configuration) => {
                try {
                  const response = await fetch(`${API_BASE}/api/instructor/scenarios`, {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${localStorage.getItem('access_token') || ''}`,
                    },
                    body: JSON.stringify(configuration),
                  });
                  const data = await response.json();
                  if (!response.ok) throw new Error(data.detail || 'Scenario deployment failed.');
                  await refreshDashboard();
                  showNotice(`“${data.name}” deployed successfully.`);
                } catch (error) {
                  showNotice(error.message);
                }
              }}
            />
          )}

          {/* 3. STUDENT ROSTER TAB */}
          {activeSection === 'students' && (
            <section className="instructor-panel instructor-students-panel">
              <div className="instructor-table-toolbar">
                <div className="instructor-tabs" role="tablist" aria-label="Filter student status">
                  <button
                    type="button"
                    className={rosterStatusFilter === 'all' ? 'selected' : ''}
                    onClick={() => setRosterStatusFilter('all')}
                  >
                    All Students ({students.length})
                  </button>
                  <button
                    type="button"
                    className={rosterStatusFilter === 'Active' ? 'selected' : ''}
                    onClick={() => setRosterStatusFilter('Active')}
                  >
                    Active ({activeStudentsCount})
                  </button>
                  <button
                    type="button"
                    className={rosterStatusFilter === 'Needs review' ? 'selected' : ''}
                    onClick={() => setRosterStatusFilter('Needs review')}
                  >
                    Needs Review ({pendingReviews})
                  </button>
                </div>

                <label className="instructor-search">
                  <Search size={15} />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search student or ID..."
                    aria-label="Search students"
                  />
                </label>
              </div>

              <StudentPerformanceTable
                students={students}
                search={search}
                statusFilter={rosterStatusFilter}
                onSelectStudent={setSelectedStudent}
              />
            </section>
          )}

          {/* 4. ASSESSMENT RECORDS TAB */}
          {activeSection === 'records' && (
            <section className="instructor-panel instructor-students-panel">
              <div className="instructor-table-toolbar">
                <div className="instructor-tabs" role="tablist" aria-label="Filter assessment result">
                  <button
                    type="button"
                    className={recordResultFilter === 'all' ? 'selected' : ''}
                    onClick={() => setRecordResultFilter('all')}
                  >
                    All Runs ({records.length})
                  </button>
                  <button
                    type="button"
                    className={recordResultFilter === 'Passed' ? 'selected' : ''}
                    onClick={() => setRecordResultFilter('Passed')}
                  >
                    Passed ({passedRecordsCount})
                  </button>
                  <button
                    type="button"
                    className={recordResultFilter === 'Failed' ? 'selected' : ''}
                    onClick={() => setRecordResultFilter('Failed')}
                  >
                    Failed ({failedRecordsCount})
                  </button>
                </div>

                <label className="instructor-search">
                  <Search size={15} />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search records..."
                    aria-label="Search assessment records"
                  />
                </label>
              </div>

              <div className="instructor-table-wrap">
                {records.length > 0 ? (
                  <>
                    <table className="instructor-table performance-table">
                      <thead>
                        <tr>
                          <th>Student</th>
                          <th>Scenario</th>
                          <th>Score</th>
                          <th>Result</th>
                          <th>Completed</th>
                          <th>Final health</th>
                          <th>
                            <span className="sr-only">Details</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRecords.map((record) => (
                          <tr
                            key={record.id}
                            onClick={() => setSelectedStudent(record.student)}
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedStudent(record.student);
                              }
                            }}
                          >
                            <td>
                              <span className="instructor-student-name">
                                <i>{(record.student.name || '?').slice(0, 1).toUpperCase()}</i>
                                {record.student.name}
                              </span>
                            </td>
                            <td>{record.scenario}</td>
                            <td className="telemetry-cell">{record.score}%</td>
                            <td>
                              <span
                                className={`instructor-status ${
                                  record.result === 'Passed' ? 'status-active' : 'status-overdue'
                                }`}
                              >
                                {record.result}
                              </span>
                            </td>
                            <td>{new Date(record.date).toLocaleString()}</td>
                            <td className="telemetry-cell">{record.finalHealth}%</td>
                            <td className="roster-action-cell">
                              <button
                                className="roster-action-pill"
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedStudent(record.student);
                                }}
                              >
                                <span>Review</span>
                                <ArrowUpRight size={12} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!filteredRecords.length && (
                      <p className="instructor-empty">
                        No assessment records match your current search or filter.
                      </p>
                    )}
                  </>
                ) : !loading ? (
                  <div className="overview-empty-state">
                    <span className="overview-empty-icon">
                      <FileText size={22} />
                    </span>
                    <p>No completed assessment records yet.</p>
                    <small>
                      Deploy a scenario so students can launch vessel helm evaluations from their console.
                    </small>
                    <button
                      type="button"
                      className="instructor-button primary overview-empty-cta"
                      onClick={() => navigateSection('scenario')}
                    >
                      <Ship size={14} /> Go to Scenario Builder
                    </button>
                  </div>
                ) : null}
              </div>
            </section>
          )}
        </main>
      </div>

      {/* STUDENT TELEMETRY REVIEW MODAL */}
      {selectedStudent && (
        <div
          className="instructor-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedStudent(null);
          }}
        >
          <section
            className="instructor-modal telemetry-review-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-detail-title"
          >
            <header className="instructor-modal-header">
              <div>
                <p className="instructor-eyebrow">STUDENT TELEMETRY REVIEW</p>
                <div className="telemetry-modal-title-row">
                  <h2 id="student-detail-title">{selectedStudent.name}</h2>
                  {selectedStudent.status && (
                    <span
                      className={`instructor-status ${
                        selectedStudent.status === 'Active' ? 'status-active' : 'status-overdue'
                      }`}
                    >
                      {selectedStudent.status}
                    </span>
                  )}
                </div>
                <span className="telemetry-id">{selectedStudent.studentId}</span>
              </div>
              <button
                className="instructor-icon-button"
                type="button"
                aria-label="Close student details"
                onClick={() => setSelectedStudent(null)}
              >
                <X />
              </button>
            </header>

            <div className="telemetry-summary-grid">
              <article>
                <span>
                  <Shield size={14} /> FINAL HEALTH
                </span>
                <strong>
                  {selectedStudent.finalHealth != null ? `${selectedStudent.finalHealth}%` : '—'}
                </strong>
              </article>
              <article>
                <span>
                  <Clock3 size={14} /> TIME TAKEN
                </span>
                <strong>
                  {selectedStudent.timeTaken == null
                    ? '—'
                    : `${Math.floor(selectedStudent.timeTaken / 60)}:${String(
                        Math.round(selectedStudent.timeTaken % 60)
                      ).padStart(2, '0')}`}
                </strong>
              </article>
              <article>
                <span>
                  <Activity size={14} /> MAX HEEL
                </span>
                <strong>
                  {selectedStudent.maxHeel == null
                    ? '—'
                    : `${Number(selectedStudent.maxHeel).toFixed(1)}°`}
                </strong>
              </article>
              <article>
                <span>
                  <AlertTriangle size={14} /> COLLISIONS
                </span>
                <strong>{selectedStudent.collisions ?? '—'}</strong>
              </article>
            </div>

            <section className="telemetry-history">
              <h3>Simulation history</h3>
              {(selectedStudent.history || []).length > 0 ? (
                selectedStudent.history.map((record) => (
                  <article key={`${record.scenario}-${record.date}`}>
                    <div>
                      <strong>{record.scenario}</strong>
                      <small>{record.date}</small>
                    </div>
                    <span className="telemetry-cell">{record.score}%</span>
                    <span
                      className={`instructor-status ${
                        record.result === 'Passed' ? 'status-active' : 'status-overdue'
                      }`}
                    >
                      {record.result}
                    </span>
                  </article>
                ))
              ) : (
                <p className="telemetry-history-empty">
                  No completed simulation runs recorded for this student yet.
                </p>
              )}
            </section>

            <footer className="telemetry-review-footer">
              <CheckCircle2 size={15} /> Telemetry recorded from completed helm simulations.
            </footer>
          </section>
        </div>
      )}

      {notice && (
        <div className="instructor-toast" role="status">
          {notice}
        </div>
      )}

      {/* SIGN-OUT CONFIRMATION MODAL */}
      {showSignOutConfirm && (
        <div
          className="signout-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowSignOutConfirm(false);
          }}
        >
          <div
            className="signout-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="signout-title"
            aria-describedby="signout-desc"
          >
            <div className="signout-icon-wrap" aria-hidden="true">
              <LogOut size={22} />
            </div>
            <h2 id="signout-title" className="signout-title">
              Sign out of WharfIntel?
            </h2>
            <p id="signout-desc" className="signout-desc">
              You are signed in as <strong>{username}</strong>. Any unsaved scenario progress will
              be lost.
            </p>
            <div className="signout-session-info">
              <span className="signout-session-dot" />
              Active session · Instructor Portal
            </div>
            <div className="signout-actions">
              <button
                type="button"
                className="instructor-button secondary signout-cancel"
                onClick={() => setShowSignOutConfirm(false)}
                autoFocus
              >
                Stay signed in
              </button>
              <button type="button" className="instructor-button signout-confirm" onClick={logout}>
                <LogOut size={14} /> Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InstructorDashboard;