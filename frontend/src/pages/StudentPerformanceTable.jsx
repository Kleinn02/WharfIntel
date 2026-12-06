import React from 'react';
import { ArrowUpRight } from 'lucide-react';

const StudentPerformanceTable = ({
  students,
  onSelectStudent,
  search = '',
  statusFilter = 'all',
}) => {
  const query = search.trim().toLowerCase();

  const visibleStudents = students.filter((student) => {
    const matchesStatus =
      statusFilter === 'all' ||
      (student.status || '').toLowerCase() === statusFilter.toLowerCase();
    const matchesQuery =
      !query ||
      `${student.name || ''} ${student.studentId || ''} ${student.status || ''} ${student.lastScenario || ''}`
        .toLowerCase()
        .includes(query);
    return matchesStatus && matchesQuery;
  });

  if (!students.length) {
    return <p className="instructor-empty">No student accounts are registered yet.</p>;
  }

  return (
    <div className="instructor-table-wrap">
      <table className="instructor-table student-table performance-table">
        <thead>
          <tr>
            <th>Student</th>
            <th>Student ID</th>
            <th>Last scenario</th>
            <th>Average score</th>
            <th>Simulations</th>
            <th>Status</th>
            <th>
              <span className="sr-only">Details</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {visibleStudents.map((student) => {
            const simCount = Number(student.simulations ?? 0);
            const hasRuns = simCount > 0 && student.averageScore != null && student.averageScore !== '';
            const statusTone =
              student.status === 'Active'
                ? 'status-active'
                : student.status === 'Needs review'
                ? 'status-overdue'
                : 'status-on-track';

            return (
              <tr
                key={student.studentId}
                onClick={() => onSelectStudent(student)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectStudent(student);
                  }
                }}
              >
                <td>
                  <span className="instructor-student-name">
                    <i>{(student.name || '?').slice(0, 1).toUpperCase()}</i>
                    {student.name}
                  </span>
                </td>
                <td className="telemetry-cell">{student.studentId}</td>
                <td>
                  {student.lastScenario ? (
                    <span className="roster-scenario-label">{student.lastScenario}</span>
                  ) : (
                    <span className="roster-muted-placeholder">No runs captured</span>
                  )}
                </td>
                <td className="telemetry-cell">
                  {hasRuns ? `${student.averageScore}%` : <span className="roster-muted-placeholder">—</span>}
                </td>
                <td className="telemetry-cell">
                  {simCount > 0 ? (
                    `${simCount} ${simCount === 1 ? 'run' : 'runs'}`
                  ) : (
                    <span className="roster-muted-placeholder">0 runs</span>
                  )}
                </td>
                <td>
                  <span className={`instructor-status ${statusTone}`}>
                    {student.status || 'Active'}
                  </span>
                </td>
                <td className="roster-action-cell">
                  <button
                    className="roster-action-pill"
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectStudent(student);
                    }}
                  >
                    <span>View details</span>
                    <ArrowUpRight size={12} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!visibleStudents.length && (
        <p className="instructor-empty">No students match your current search or status filter.</p>
      )}
    </div>
  );
};

export default StudentPerformanceTable;