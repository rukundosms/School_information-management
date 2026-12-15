// client/src/pages/teacher/TeacherStudentPerformance.jsx
import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import {
  Chart as ChartJS,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const GRADE_COLOR = (g) =>
  g === 'A' ? 'text-green-700' :
  g === 'B' ? 'text-orange-600' :
  g && g !== '-' ? 'text-red-700' : 'text-gray-400';

export default function TeacherStudentPerformance() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedClass = searchParams.get('cid') || '';

  const [classes, setClasses] = useState([]);
  const [rows, setRows] = useState([]);
  const [className, setClassName] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [error, setError] = useState('');

  const [compareIds, setCompareIds] = useState([]);
  const [compareData, setCompareData] = useState([]);
  const [loadingCompare, setLoadingCompare] = useState(false);

  const [includeHeaderOnPrint, setIncludeHeaderOnPrint] = useState(false);

  // Load teacher's classes
  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch('/api/teacher/mymodule-classes');
        setClasses((data.classes || []).map((c) => ({
          cid: c.cid ?? c.class_id ?? c.id,
          class_name: c.class_name || c.className || `Class ${c.cid ?? c.class_id ?? ''}`,
        })));
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Load report for selected class
  const loadClassReport = useCallback(async (cid) => {
    setLoadingReport(true);
    setError('');
    try {
      const data = await apiFetch(`/api/teacher/student-performance?cid=${cid}`);
      setRows(data.students || []);
      setClassName(data.className || '');
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoadingReport(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedClass) { setRows([]); setClassName(''); return; }
    loadClassReport(selectedClass);
  }, [selectedClass, loadClassReport]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (e.target.class.value) params.set('cid', e.target.class.value);
    setSearchParams(params);
  };

  // Compare classes
  const loadCompare = async () => {
    if (compareIds.length < 2) { setCompareData([]); return; }
    setLoadingCompare(true);
    setError('');
    try {
      const results = [];
      for (const cid of compareIds) {
        const cls = classes.find((c) => String(c.cid) === String(cid));
        const data = await apiFetch(`/api/teacher/student-performance?cid=${cid}`);
        const students = data.students || [];
        const total = students.length;
        const avgScore = total > 0
          ? Number((students.reduce((s, x) => s + (Number(x.avg) || 0), 0) / total).toFixed(2))
          : 0;
        const passCount = students.filter((s) => (Number(s.avg) || 0) >= 40).length;
        const passRate = total > 0 ? Math.round((passCount / total) * 100) : 0;
        const avgAttendance = total > 0
          ? Number((students.reduce((s, x) => s + (Number(x.attendance_percent) || 0), 0) / total).toFixed(2))
          : 0;
        results.push({
          cid,
          className: data.className || cls?.class_name || `Class ${cid}`,
          totalStudents: total,
          avgScore,
          passRate,
          avgAttendance,
        });
      }
      setCompareData(results);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingCompare(false);
    }
  };

  const toggleCompareId = (cid) => {
    setCompareIds((prev) =>
      prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]
    );
  };

  const compareChart = useMemo(() => {
    if (!compareData.length) return null;
    return {
      labels: compareData.map((c) => c.className),
      datasets: [
        { label: 'Average Score (%)', data: compareData.map((c) => c.avgScore), backgroundColor: '#166534', borderRadius: 5 },
        { label: 'Pass Rate (%)', data: compareData.map((c) => c.passRate), backgroundColor: '#3b82f6', borderRadius: 5 },
      ],
    };
  }, [compareData]);

  const compareOptions = {
    responsive: true,
    maintainAspectRatio: false,
    scales: { y: { beginAtZero: true, max: 100 } },
    plugins: { legend: { position: 'bottom' } },
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-gray-100">
        <div className="w-12 h-12 border-4 border-green-200 border-t-green-700 rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; }
          .print-area { box-shadow: none !important; border: 1px solid #ccc !important; }
          .print-full, .print-full > * { overflow: visible !important; max-height: none !important; height: auto !important; }
          canvas { max-width: 100% !important; height: auto !important; }
          thead { display: table-header-group; }
          tr, .card { break-inside: avoid; page-break-inside: avoid; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        }
        @page { margin: 14mm; }
      `}</style>

      <div className="min-h-screen bg-gray-100 p-4 md:p-6">
        <div className="max-w-7xl mx-auto">
          <div className={includeHeaderOnPrint ? '' : 'no-print'}>
            <Link to="/teacher/dashboard" className="text-sm font-semibold text-green-700 hover:underline inline-flex items-center gap-1 mb-2">
              <i className="fas fa-arrow-left"></i> Back to Dashboard
            </Link>
            <h1 className="text-3xl font-bold text-green-900 flex items-center gap-3">
              <i className="fas fa-chart-line"></i> Student Performance
            </h1>
          </div>

          {error && (
            <div className="bg-red-100 border-l-4 border-red-500 text-red-700 p-3 rounded-lg mb-4 no-print">
              {error}
            </div>
          )}

          <div className="bg-white rounded-xl shadow-md p-5 mb-5 no-print">
            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-gray-700 mb-1">Select Class</label>
                <select
                  name="class"
                  defaultValue={selectedClass}
                  required
                  className="w-full border-2 border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-green-700"
                >
                  <option value="">-- Select Class --</option>
                  {classes.map((c) => (
                    <option key={c.cid} value={c.cid}>{c.class_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <button type="submit" className="w-full bg-green-800 hover:bg-green-900 text-white py-2.5 rounded-lg font-semibold">
                  <i className="fas fa-search mr-1"></i> View
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 border-2 border-green-800 text-green-800 hover:bg-green-800 hover:text-white px-3 py-2 rounded-lg font-semibold transition"
                >
                  <i className="fas fa-print mr-1"></i> Print
                </button>
                <label className="inline-flex items-center gap-1 text-xs text-gray-600">
                  <input
                    type="checkbox"
                    checked={includeHeaderOnPrint}
                    onChange={(e) => setIncludeHeaderOnPrint(e.target.checked)}
                    className="accent-green-700"
                  />
                  Include header
                </label>
              </div>
            </form>
          </div>

          {loadingReport && (
            <div className="text-center py-8 text-gray-500 no-print">Loading…</div>
          )}

          {!loadingReport && selectedClass && rows.length > 0 && (
            <div className="bg-white rounded-xl shadow-md overflow-hidden mb-6 print-area print-full">
              <div className="bg-gray-50 px-5 py-3 border-b">
                <h2 className="font-bold text-gray-800">Performance – {className || 'Class'}</h2>
              </div>
              <div className="overflow-x-auto print-full">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-green-900 text-white">
                      <th className="text-left px-3 py-2">#</th>
                      <th className="text-left px-3 py-2">Student Name</th>
                      <th className="text-left px-3 py-2">Reg</th>
                      <th className="text-center px-3 py-2">Avg Score</th>
                      <th className="text-center px-3 py-2">Grade</th>
                      <th className="text-center px-3 py-2">Assessments</th>
                      <th className="text-center px-3 py-2">Attendance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((s, idx) => (
                      <tr key={s.sid} className="border-b hover:bg-gray-50">
                        <td className="px-3 py-2">{idx + 1}</td>
                        <td className="px-3 py-2">{s.firstname} {s.lastname}</td>
                        <td className="px-3 py-2">{s.reg || '-'}</td>
                        <td className="text-center px-3 py-2">{s.avg}%</td>
                        <td className={`text-center px-3 py-2 font-bold ${GRADE_COLOR(s.grade)}`}>{s.grade}</td>
                        <td className="text-center px-3 py-2">{s.total_assessments}</td>
                        <td className="text-center px-3 py-2">{s.attendance_percent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {!loadingReport && selectedClass && rows.length === 0 && (
            <div className="bg-yellow-100 border-l-4 border-yellow-500 text-yellow-800 p-4 rounded-lg no-print">
              No students found for this class.
            </div>
          )}

          <div className="bg-white rounded-xl shadow-md p-5 mb-5 no-print">
            <h3 className="font-bold text-gray-800 mb-2">
              <i className="fas fa-balance-scale mr-2"></i> Compare Classes
            </h3>
            <p className="text-xs text-gray-500 mb-3">
              Select two or more classes to compare average score, pass rate and attendance.
            </p>
            <div className="flex flex-wrap gap-2 mb-3 max-h-40 overflow-y-auto">
              {classes.map((c) => (
                <label key={c.cid} className={`inline-flex items-center gap-1 px-2 py-1 rounded border cursor-pointer text-xs ${compareIds.includes(c.cid) ? 'bg-green-100 border-green-700 text-green-900' : 'bg-gray-50 border-gray-300 text-gray-700'}`}>
                  <input
                    type="checkbox"
                    checked={compareIds.includes(c.cid)}
                    onChange={() => toggleCompareId(c.cid)}
                    className="accent-green-700"
                  />
                  {c.class_name}
                </label>
              ))}
            </div>
            <button
              onClick={loadCompare}
              disabled={compareIds.length < 2 || loadingCompare}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-semibold text-sm"
            >
              {loadingCompare ? 'Loading…' : 'Compare Selected'}
            </button>
          </div>

          {compareData.length > 0 && (
            <>
              <div className="bg-white rounded-xl shadow-md p-5 mb-4 print-area">
                <h3 className="font-bold text-gray-800 mb-3">Comparison Overview</h3>
                <div className="h-64">
                  {compareChart && <Bar data={compareChart} options={compareOptions} />}
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-md overflow-hidden mb-6 print-area print-full">
                <div className="overflow-x-auto print-full">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-green-900 text-white">
                        <th className="text-left px-3 py-2">Class</th>
                        <th className="text-center px-3 py-2">Students</th>
                        <th className="text-center px-3 py-2">Avg Score</th>
                        <th className="text-center px-3 py-2">Pass Rate</th>
                        <th className="text-center px-3 py-2">Avg Attendance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {compareData.map((c) => (
                        <tr key={c.cid} className="border-b hover:bg-gray-50">
                          <td className="px-3 py-2 font-semibold">{c.className}</td>
                          <td className="text-center px-3 py-2">{c.totalStudents}</td>
                          <td className="text-center px-3 py-2">{c.avgScore}%</td>
                          <td className="text-center px-3 py-2">{c.passRate}%</td>
                          <td className="text-center px-3 py-2">{c.avgAttendance}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}