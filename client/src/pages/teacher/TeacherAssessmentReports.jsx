// client/src/pages/teacher/TeacherAssessmentReports.jsx
import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Doughnut, Bar } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from 'chart.js';
import { apiFetch } from '../../api/client';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

export default function TeacherAssessmentReports() {
  const [searchParams, setSearchParams] = useSearchParams();
  const classId = searchParams.get('class') || '';
  const assessmentId = searchParams.get('assessment') || '';

  const [classes, setClasses] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [report, setReport] = useState(null);
  const [performance, setPerformance] = useState([]);

  const [loadingClasses, setLoadingClasses] = useState(true);
  const [loadingAssessments, setLoadingAssessments] = useState(false);
  const [loadingReport, setLoadingReport] = useState(false);
  const [error, setError] = useState('');

  const reportRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch('/api/teacher/report-classes');
        setClasses(data.classes || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingClasses(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!classId) { setAssessments([]); return; }
    (async () => {
      setLoadingAssessments(true);
      try {
        const data = await apiFetch(`/api/teacher/report-assessments/${classId}`);
        setAssessments(data.assessments || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingAssessments(false);
      }
    })();
  }, [classId]);

  useEffect(() => {
    if (!classId) { setReport(null); setPerformance([]); return; }
    if (assessmentId) loadAssessmentReport(assessmentId);
    else loadClassPerformance(classId);
  }, [classId, assessmentId]);

  const loadAssessmentReport = async (id) => {
    setLoadingReport(true); setError('');
    try {
      const data = await apiFetch(`/api/teacher/report-assessment/${id}`);
      setReport(data);
      setPerformance([]);
    } catch (err) {
      setError(err.message);
      setReport(null);
    } finally {
      setLoadingReport(false);
    }
  };

  const loadClassPerformance = async (cid) => {
    setLoadingReport(true); setError('');
    try {
      const data = await apiFetch(`/api/teacher/report-class-performance/${cid}`);
      setPerformance(data.performance || []);
      setReport(null);
    } catch (err) {
      setError(err.message);
      setPerformance([]);
    } finally {
      setLoadingReport(false);
    }
  };

  const handleClassChange = (value) => {
    const params = new URLSearchParams();
    if (value) params.set('class', value);
    setSearchParams(params);
  };

  const handleAssessmentChange = (value) => {
    const params = new URLSearchParams();
    if (classId) params.set('class', classId);
    if (value) params.set('assessment', value);
    setSearchParams(params);
  };

  const handlePrint = () => {
    if (loadingReport) {
      alert('Report is still loading. Please wait a moment.');
      return;
    }

    const reportElement = reportRef.current;
    if (!reportElement || !reportElement.innerHTML.trim()) {
      alert('There is no report to print. Please select a class and assessment first.');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=1200,height=900');
    if (!printWindow) {
      alert('The print window was blocked. Please allow pop-ups and try again.');
      return;
    }

    const clonedReport = reportElement.cloneNode(true);

    // Convert Chart.js canvas → <img> so charts stay sharp and never overlap
    const originalCanvases = reportElement.querySelectorAll('canvas');
    const clonedCanvases = clonedReport.querySelectorAll('canvas');
    originalCanvases.forEach((canvas, index) => {
      const clonedCanvas = clonedCanvases[index];
      if (!clonedCanvas) return;
      try {
        const img = document.createElement('img');
        img.src = canvas.toDataURL('image/png');
        img.alt = 'Assessment chart';
        img.style.display = 'block';
        img.style.width = '100%';
        img.style.maxWidth = '100%';
        img.style.height = 'auto';
        img.style.objectFit = 'contain';
        clonedCanvas.replaceWith(img);
      } catch {}
    });

    const stylesheetLinks = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      .map((link) => `<link rel="stylesheet" href="${link.href}">`)
      .join('');

    const inlineStyles = Array.from(document.querySelectorAll('style'))
      .map((style) => style.outerHTML)
      .join('');

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
      <html>
        <head>
          <meta charset="UTF-8" />
          <title>Assessment Report</title>
          ${stylesheetLinks}
          ${inlineStyles}
          <style>
            @page { size: A4 portrait; margin: 12mm 10mm 22mm 10mm; }
            html, body {
              margin: 0 !important;
              padding: 0 !important;
              background: #fff !important;
              color: #000 !important;
            }
            body {
              font-family: Arial, Helvetica, sans-serif;
              font-size: 11pt !important;
              line-height: 1.4 !important;
            }

            #assessment-report-print-area {
              display: block !important;
              position: static !important;
              width: 100% !important;
              max-width: none !important;
              margin: 0 !important;
              padding: 0 0 18mm 0 !important;
              overflow: visible !important;
              background: #fff !important;
            }
            #assessment-report-print-area .no-print { display: none !important; }

            /* ── Assessment header card ── */
            #assessment-report-print-area .card:first-child {
              padding: 0 0 4mm 0 !important;
              margin-bottom: 4mm !important;
              border-bottom: 1.5px solid #064e3b !important;
            }
            #assessment-report-print-area .card:first-child h4 {
              font-size: 16pt !important;
              font-weight: bold !important;
              margin: 0 0 2mm 0 !important;
              color: #000 !important;
            }
            #assessment-report-print-area .card:first-child p {
              font-size: 10.5pt !important;
              margin: 0 !important;
              display: flex !important;
              flex-wrap: wrap !important;
              gap: 4mm !important;
            }

            /* ── Stat cards ── */
            #assessment-report-print-area .stat-card {
              break-inside: avoid !important;
              page-break-inside: avoid !important;
              border: 1px solid #d1d5db !important;
              border-radius: 2mm !important;
              padding: 3mm !important;
              text-align: center !important;
            }
            #assessment-report-print-area .stat-card > div:first-child {
              display: none !important;
            }
            #assessment-report-print-area .stat-card .text-3xl {
              font-size: 20pt !important;
              font-weight: bold !important;
              line-height: 1.1 !important;
            }
            #assessment-report-print-area .stat-card .text-xs {
              font-size: 9pt !important;
              margin-top: 1mm !important;
            }

            /* ── Charts ── */
            #assessment-report-print-area .chart-box {
              display: block !important;
              break-inside: avoid !important;
              page-break-inside: avoid !important;
              margin-bottom: 6mm !important;
              padding: 3mm !important;
              border: 1px solid #d1d5db !important;
              border-radius: 2mm !important;
              overflow: visible !important;
            }
            #assessment-report-print-area .chart-box h6 {
              font-size: 11pt !important;
              font-weight: bold !important;
              margin: 0 0 2mm 0 !important;
            }
            #assessment-report-print-area .chart-box img,
            #assessment-report-print-area .chart-box canvas {
              display: block !important;
              width: 100% !important;
              max-width: 100% !important;
              height: auto !important;
              max-height: 62mm !important;
              object-fit: contain !important;
            }
            #assessment-report-print-area .chart-box:last-of-type {
              break-after: page !important;
              page-break-after: always !important;
            }

            /* ── Section title ── */
            #assessment-report-print-area .card h5 {
              font-size: 12pt !important;
              font-weight: bold !important;
              padding: 2mm 0 2mm 0 !important;
              margin: 0 0 2mm 0 !important;
              background: #f3f4f6 !important;
              border-bottom: 1px solid #d1d5db !important;
            }

            /* ── Student table ── */
            #assessment-report-print-area table {
              width: 100% !important;
              border-collapse: collapse !important;
              table-layout: fixed !important;
              page-break-inside: auto !important;
              break-inside: auto !important;
              font-size: 10pt !important;
            }
            #assessment-report-print-area table col { visibility: visible !important; }
            #assessment-report-print-area thead { display: table-header-group !important; }
            #assessment-report-print-area tbody { display: table-row-group !important; }
            #assessment-report-print-area tr {
              break-inside: avoid !important;
              page-break-inside: avoid !important;
            }
            #assessment-report-print-area th,
            #assessment-report-print-area td {
              padding: 5px 6px !important;
              vertical-align: middle !important;
              line-height: 1.35 !important;
              border: 1px solid #d1d5db !important;
              font-size: 10pt !important;
              color: #000 !important;
              background: #fff !important;
              overflow: hidden !important;
              text-overflow: ellipsis !important;
              word-break: break-word !important;
              white-space: normal !important;
            }
            #assessment-report-print-area th {
              background: #064e3b !important;
              color: #fff !important;
              font-weight: bold !important;
              text-align: left !important;
              font-size: 10pt !important;
            }
            #assessment-report-print-area td:nth-child(1),
            #assessment-report-print-area td:nth-child(3),
            #assessment-report-print-area td:nth-child(4),
            #assessment-report-print-area td:nth-child(5),
            #assessment-report-print-area td:nth-child(6),
            #assessment-report-print-area td:nth-child(7) {
              white-space: nowrap !important;
            }
            #assessment-report-print-area td span {
              font-size: 9pt !important;
              padding: 1px 5px !important;
              border-radius: 3px !important;
              background: #e5e7eb !important;
              color: #000 !important;
            }
            #assessment-report-print-area td:nth-child(7) {
              font-weight: bold !important;
            }

            /* ── FIXED FOOTER: Teacher signature + Date pinned at bottom of every printed page ── */
            .print-footer {
              position: fixed !important;
              bottom: 0 !important;
              left: 0 !important;
              right: 0 !important;
              height: 16mm !important;
              padding: 3mm 10mm 2mm 10mm !important;
              border-top: 1px solid #000 !important;
              background: #fff !important;
              font-size: 10pt !important;
              z-index: 9999 !important;
            }
            .print-footer .row {
              display: flex !important;
              justify-content: space-between !important;
              align-items: flex-end !important;
              gap: 8mm !important;
            }
            .print-footer .sig-line {
              flex: 1 !important;
              border-bottom: 1px solid #000 !important;
              height: 8mm !important;
              display: inline-block !important;
              min-width: 60mm !important;
            }
            .print-footer .meta {
              font-size: 8.5pt !important;
              color: #333 !important;
              margin-top: 1mm !important;
            }
            .print-footer .date-box {
              text-align: right !important;
              white-space: nowrap !important;
            }

            /* Hide the inline print-only footer (we now use the fixed footer) */
            #assessment-report-print-area .print-only {
              display: none !important;
            }

            @media screen {
              body { padding: 20px !important; }
              .print-footer { display: none !important; }
            }
          </style>
        </head>
        <body>
          ${clonedReport.outerHTML}

          <div class="print-footer">
            <div class="row">
              <div>
                <div>Teacher Signature: <span class="sig-line"></span></div>
                <div class="meta">Assessment: ${report?.assessment?.title || ''} &middot; Class: ${report?.assessment?.class_name || ''}</div>
              </div>
              <div class="date-box">
                <div>Date: <strong>${new Date().toLocaleDateString()}</strong></div>
                <div class="meta">Generated: ${new Date().toLocaleString()}</div>
              </div>
            </div>
          </div>
        </body>
      </html>`);
    printWindow.document.close();

    const startPrint = () => {
      const images = Array.from(printWindow.document.images);
      Promise.all(
        images.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; });
        })
      ).then(() => {
        printWindow.focus();
        printWindow.print();
      });
    };

    if (printWindow.document.readyState === 'complete') startPrint();
    else printWindow.onload = startPrint;
  };

  return (
    <>
      <style>{`
        .assessment-students-table {
          width: 100% !important;
          table-layout: fixed !important;
          border-collapse: collapse !important;
          font-size: 12px;
        }
        .assessment-students-table th,
        .assessment-students-table td {
          padding: 5px 6px !important;
          vertical-align: middle !important;
          line-height: 1.3 !important;
          border: 1px solid #d1d5db !important;
          overflow: hidden;
          text-overflow: ellipsis;
          word-break: break-word;
          white-space: normal;
        }
        .assessment-students-table th {
          background: #064e3b !important;
          color: white !important;
          font-weight: bold !important;
          text-align: left !important;
        }
        .assessment-students-table td:nth-child(1),
        .assessment-students-table td:nth-child(3),
        .assessment-students-table td:nth-child(4),
        .assessment-students-table td:nth-child(5),
        .assessment-students-table td:nth-child(6),
        .assessment-students-table td:nth-child(7) {
          white-space: nowrap !important;
        }
        .assessment-students-table td:nth-child(2),
        .assessment-students-table td:nth-child(8) {
          white-space: normal !important;
          overflow-wrap: break-word !important;
          word-break: normal !important;
        }
        .print-only { display: none; }
      `}</style>

      <div className="p-4 md:p-8 bg-gray-50 min-h-screen">
        <div className="max-w-7xl mx-auto">
          <div className="no-print mb-6">
            <Link to="/teacher/dashboard" className="text-sm font-semibold text-green-700 hover:underline inline-flex items-center gap-1 mb-2">
              <i className="fas fa-arrow-left"></i> Back to Dashboard
            </Link>
            <h1 className="text-3xl font-bold text-green-900 flex items-center gap-3">
              <i className="fas fa-chart-line"></i> Assessment Reports
            </h1>
            <p className="text-gray-600 mt-1">Analyze class and assessment performance</p>
          </div>

          <div className="no-print bg-white rounded-xl shadow-md p-5 mb-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Select Class</label>
                <select
                  value={classId}
                  onChange={(e) => handleClassChange(e.target.value)}
                  className="w-full border-2 border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-green-700"
                  disabled={loadingClasses}
                >
                  <option value="">-- Select Class --</option>
                  {classes.map((c) => (
                    <option key={c.cid} value={c.cid}>{c.class_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Select Assessment</label>
                <select
                  value={assessmentId}
                  onChange={(e) => handleAssessmentChange(e.target.value)}
                  className="w-full border-2 border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-green-700"
                  disabled={!classId || loadingAssessments}
                >
                  <option value="">All Assessments</option>
                  {assessments.map((a) => (
                    <option key={a.assessment_id} value={a.assessment_id}>
                      {a.title} ({a.assessment_type})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <button
                  onClick={handlePrint}
                  className="w-full border-2 border-green-800 text-green-800 hover:bg-green-800 hover:text-white px-4 py-2 rounded-lg font-semibold transition"
                >
                  <i className="fas fa-print mr-2"></i> Print Report
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="no-print bg-red-100 border-l-4 border-red-500 text-red-700 p-4 rounded-lg mb-4 flex items-center gap-3">
              <i className="fas fa-exclamation-circle"></i>
              <span className="flex-1">{error}</span>
              <button onClick={() => setError('')} className="font-bold text-xl">×</button>
            </div>
          )}

          {loadingReport && (
            <div className="no-print flex justify-center py-12">
              <div className="text-center">
                <div className="w-12 h-12 border-4 border-green-200 border-t-green-600 rounded-full animate-spin mx-auto mb-4"></div>
                <p className="text-gray-600">Loading report…</p>
              </div>
            </div>
          )}

          <div ref={reportRef} id="assessment-report-print-area">
            {!loadingReport && report && <DetailedReport report={report} />}
            {!loadingReport && !report && classId && performance.length > 0 && (
              <ClassPerformance performance={performance} classId={classId} />
            )}
          </div>

          {!loadingReport && !report && classId && performance.length === 0 && (
            <div className="no-print bg-white rounded-xl shadow-md p-12 text-center">
              <i className="fas fa-chart-bar text-5xl text-gray-300 mb-4 block"></i>
              <p className="text-gray-600 mb-6">No assessments found for this class.</p>
              <Link to="/teacher/create-assessment" className="bg-green-800 hover:bg-green-900 text-white px-6 py-3 rounded-lg font-semibold inline-flex items-center gap-2">
                <i className="fas fa-plus"></i> Create Assessment
              </Link>
            </div>
          )}
          {!loadingReport && !classId && (
            <div className="no-print bg-white rounded-xl shadow-md p-12 text-center">
              <i className="fas fa-chart-line text-5xl text-gray-300 mb-4 block"></i>
              <p className="text-gray-600">Please select a class to view assessment reports.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function DetailedReport({ report }) {
  const { assessment, statistics, students, distribution } = report;

  const submissionChart = {
    labels: [
      `Graded (${statistics.graded_count})`,
      `Pending Grading (${statistics.pending_grading})`,
      `Not Submitted (${statistics.not_submitted})`,
    ],
    datasets: [{
      data: [statistics.graded_count, statistics.pending_grading, statistics.not_submitted],
      backgroundColor: ['#4caf50', '#ff9800', '#9e9e9e'],
      borderWidth: 0,
    }],
  };

  const distributionChart = {
    labels: ['0-20%', '21-40%', '41-60%', '61-80%', '81-100%'],
    datasets: [{
      label: 'Number of Students',
      data: distribution,
      backgroundColor: 'rgb(8, 58, 8)',
      borderRadius: 5,
    }],
  };

  return (
    <div>
      <div className="card bg-white rounded-xl shadow-md p-5 mb-6">
        <div className="flex flex-wrap justify-between items-start gap-3">
          <div>
            <h4 className="text-xl font-bold text-gray-800">{assessment.title}</h4>
            <p className="text-gray-600 text-sm mt-1 flex flex-wrap gap-3">
              <span><i className="fas fa-chalkboard mr-1"></i>{assessment.class_name}</span>
              <span><i className="fas fa-tag mr-1"></i>{assessment.assessment_type}</span>
              <span><i className="fas fa-star mr-1"></i>Total: {assessment.total_marks}</span>
              <span><i className="fas fa-check-circle mr-1"></i>Passing: {assessment.passing_marks}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard icon="fa-users" color="green" number={statistics.total_students} label="Total Students" />
        <StatCard icon="fa-check-circle" color="teal" number={statistics.submitted_count} label="Submitted" />
        <StatCard icon="fa-chart-line" color="orange" number={statistics.average_marks} label="Average Marks" />
        <StatCard icon="fa-trophy" color="red" number={`${statistics.passing_rate}%`} label="Passing Rate" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
        <div className="chart-box bg-white rounded-xl shadow-md p-5">
          <h6 className="font-bold text-gray-700 mb-3">Submission Status</h6>
          <div style={{ width: '100%', height: 300 }}>
            <Doughnut
              data={submissionChart}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: 'bottom' } },
              }}
            />
          </div>
        </div>
        <div className="chart-box bg-white rounded-xl shadow-md p-5">
          <h6 className="font-bold text-gray-700 mb-3">Score Distribution</h6>
          <div style={{ width: '100%', height: 300 }}>
            <Bar
              data={distributionChart}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } },
                plugins: { legend: { display: false } },
              }}
            />
          </div>
        </div>
      </div>

      <div className="card bg-white rounded-xl shadow-md">
        <div className="px-5 py-4 border-b bg-gray-50">
          <h5 className="font-bold text-gray-800">Student Performance Details</h5>
        </div>
        <div>
          <table className="assessment-students-table w-full text-sm">
            <colgroup>
              <col style={{ width: '4%' }} />
              <col style={{ width: '23%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '7%' }} />
              <col style={{ width: '22%' }} />
            </colgroup>
            <thead>
              <tr className="bg-green-900 text-white">
                <th className="text-left px-3 py-2">#</th>
                <th className="text-left px-3 py-2">Student Name</th>
                <th className="text-left px-3 py-2">Reg Number</th>
                <th className="text-left px-3 py-2">Status</th>
                <th className="text-left px-3 py-2">Marks</th>
                <th className="text-left px-3 py-2">Percentage</th>
                <th className="text-left px-3 py-2">Grade</th>
                <th className="text-left px-3 py-2">Feedback</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s, idx) => {
                const gradeColor =
                  s.grade === 'A' ? 'text-green-700'
                  : s.grade === 'B' ? 'text-orange-600'
                  : s.grade ? 'text-red-700' : 'text-gray-400';
                return (
                  <tr key={s.sid} className="border-b hover:bg-gray-50">
                    <td className="px-3 py-2">{idx + 1}</td>
                    <td className="px-3 py-2">{s.firstname} {s.lastname}</td>
                    <td className="px-3 py-2">{s.reg || '-'}</td>
                    <td className="px-3 py-2">
                      {s.status === 'graded' ? (
                        <span className="bg-green-100 text-green-800 px-2 py-0.5 rounded text-xs font-semibold">Graded</span>
                      ) : s.submission_id ? (
                        <span className="bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded text-xs font-semibold">Submitted</span>
                      ) : (
                        <span className="bg-gray-200 text-gray-700 px-2 py-0.5 rounded text-xs font-semibold">Not Submitted</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {s.status === 'graded'
                        ? `${s.obtained_marks} / ${assessment.total_marks}`
                        : s.submission_id ? 'Pending Grading' : '-'}
                    </td>
                    <td className={`px-3 py-2 font-semibold ${gradeColor}`}>
                      {s.percentage !== null ? `${s.percentage}%` : '-'}
                    </td>
                    <td className={`px-3 py-2 font-bold ${gradeColor}`}>
                      {s.grade || '-'}
                    </td>
                    <td className="px-3 py-2 text-gray-600 text-xs">{s.feedback || ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Kept for screen only; print window uses the fixed footer */}
      <div className="print-only" style={{ marginTop: '12mm', paddingTop: '4mm', borderTop: '1px solid #000', fontSize: '11px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Teacher Signature: ________________________</span>
          <span>Date: {new Date().toLocaleDateString()}</span>
        </div>
      </div>
    </div>
  );
}

function ClassPerformance({ performance, classId }) {
  return (
    <div>
      <h4 className="text-xl font-bold text-green-900 border-b-2 border-green-900 pb-2 mb-4">
        <i className="fas fa-chart-bar mr-2"></i> Overall Class Performance
      </h4>
      <div className="card bg-white rounded-xl shadow-md">
        <div>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-green-900 text-white">
                <th className="text-left px-3 py-2">Assessment</th>
                <th className="text-left px-3 py-2">Type</th>
                <th className="text-left px-3 py-2">Total Marks</th>
                <th className="text-left px-3 py-2">Submissions</th>
                <th className="text-left px-3 py-2">Average</th>
                <th className="text-left px-3 py-2">Highest</th>
                <th className="text-left px-3 py-2">Lowest</th>
                <th className="text-left px-3 py-2">Passing Rate</th>
                <th className="text-left px-3 py-2 no-print">Action</th>
              </tr>
            </thead>
            <tbody>
              {performance.map((p) => (
                <tr key={p.assessment_id} className="border-b hover:bg-gray-50">
                  <td className="px-3 py-2 font-semibold">{p.title}</td>
                  <td className="px-3 py-2 capitalize">{p.assessment_type}</td>
                  <td className="px-3 py-2">{p.total_marks}</td>
                  <td className="px-3 py-2">{p.submissions}</td>
                  <td className="px-3 py-2">{Number(p.avg_marks).toFixed(2)}</td>
                  <td className="px-3 py-2">{p.max_marks}</td>
                  <td className="px-3 py-2">{p.min_marks}</td>
                  <td className="px-3 py-2">
                    <div className="w-full bg-gray-200 rounded h-4 overflow-hidden">
                      <div
                        className="bg-green-600 h-full text-white text-xs flex items-center justify-center"
                        style={{ width: `${p.passing_rate}%` }}
                      >
                        {p.passing_rate}%
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 no-print">
                    <Link
                      to={`/teacher/assessment-reports?class=${classId}&assessment=${p.assessment_id}`}
                      className="border border-green-800 text-green-800 hover:bg-green-800 hover:text-white px-3 py-1 rounded text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <i className="fas fa-chart-line"></i> View Details
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon, color, number, label }) {
  const colors = {
    green: 'text-green-800 bg-green-100',
    teal: 'text-teal-700 bg-teal-100',
    orange: 'text-orange-600 bg-orange-100',
    red: 'text-red-700 bg-red-100',
  };
  return (
    <div className="stat-card bg-white rounded-xl shadow-md p-5 text-center">
      <div className={`w-12 h-12 mx-auto rounded-lg flex items-center justify-center mb-3 ${colors[color]}`}>
        <i className={`fas ${icon} text-xl`}></i>
      </div>
      <div className="text-3xl font-bold text-green-900">{number}</div>
      <div className="text-xs text-gray-500 mt-1">{label}</div>
    </div>
  );
}