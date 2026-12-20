"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine } from "lucide-react";

export default function AttendanceReport({ db, onNotify }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(Boolean(db));
  const [mode, setMode] = useState("all");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [className, setClassName] = useState("");
  const [studentQuery, setStudentQuery] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!db) return;
    let live = true;
    setLoading(true);
    db.rpc("admin_attendance_report").then(({ data, error }) => {
      if (!live) return;
      setLoading(false);
      if (error) {
        console.error("[AdminAttendance Load Failed]", error);
        onNotify?.(
          "Attendance report unavailable. Apply the Programme Conduct migration in Supabase.",
          "error",
        );
      } else {
        setRows(data || []);
      }
    });
    return () => {
      live = false;
    };
  }, [db]);

  const classOptions = [
    ...new Set(rows.map((r) => r.class_name).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));

  const filtered = rows.filter((row) => {
    if (mode === "monthly") {
      const rowMonth = (row.scheduled_on || row.created_at || "").slice(0, 7);
      return !month || rowMonth === month;
    }
    if (mode === "class") {
      return !className || row.class_name === className;
    }
    if (mode === "individual") {
      const q = studentQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        row.student_name?.toLowerCase().includes(q) ||
        row.admission?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const byStudent = new Map();
  for (const row of filtered) {
    const key = row.student_id || row.admission || row.student_name;
    const current = byStudent.get(key) || {
      id: key,
      name: row.student_name,
      admission: row.admission,
      className: row.class_name,
      participated: 0,
      audience: 0,
    };
    if (row.role_type === "participant") current.participated++;
    else current.audience++;
    byStudent.set(key, current);
  }
  const studentCounts = [...byStudent.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  const participatedTotal = filtered.filter(
    (r) => r.role_type === "participant",
  ).length;
  const audienceTotal = filtered.filter(
    (r) => r.role_type === "audience",
  ).length;

  const filterLabel =
    mode === "monthly"
      ? `Monthly (${month || "All"})`
      : mode === "class"
        ? `Class (${className || "All"})`
        : mode === "individual"
          ? `Individual (${studentQuery.trim() || "All"})`
          : "Totally (All records)";

  async function downloadPdf() {
    setBusy(true);
    try {
      const { downloadAttendanceReport } = await import("./admin-pdf");
      await downloadAttendanceReport(filtered, filterLabel);
      onNotify?.("Attendance PDF report downloaded.", "success");
    } catch (error) {
      console.error("[Attendance PDF Failed]", error);
      onNotify?.(error.message || "Could not export PDF.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel site-content" aria-labelledby="attendance-title">
      <div className="portal-card-heading">
        <div>
          <h2 id="attendance-title">Participation &amp; audience report</h2>
          <p>
            Track student participation and audience attendance across approved
            programmes, and export custom PDF reports.
          </p>
        </div>
        <button
          type="button"
          className="primary"
          disabled={busy || loading}
          onClick={downloadPdf}
        >
          <ArrowDownToLine size={16} />{" "}
          {busy ? "Preparing PDF…" : "Download PDF"}
        </button>
      </div>

      <div className="portal-metrics" style={{ marginTop: 14 }}>
        <article className="portal-metric portal-metric-primary">
          <span>Participations</span>
          <strong>{participatedTotal}</strong>
          <small>Total participant entries</small>
        </article>
        <article className="portal-metric">
          <span>Audience</span>
          <strong>{audienceTotal}</strong>
          <small>Total audience entries</small>
        </article>
        <article className="portal-metric">
          <span>Students</span>
          <strong>{studentCounts.length}</strong>
          <small>Matching filter</small>
        </article>
      </div>

      <div className="account-form" style={{ marginTop: 16 }}>
        <label>
          Report type
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="all">Totally (All records)</option>
            <option value="monthly">Monthly wise</option>
            <option value="class">Class wise</option>
            <option value="individual">Individual wise</option>
          </select>
        </label>
        {mode === "monthly" && (
          <label>
            Month
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </label>
        )}
        {mode === "class" && (
          <label>
            Class
            <select
              value={className}
              onChange={(e) => setClassName(e.target.value)}
            >
              <option value="">All classes</option>
              {classOptions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        )}
        {mode === "individual" && (
          <label>
            Student name or admission number
            <input
              type="search"
              placeholder="Search student…"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
            />
          </label>
        )}
      </div>

      {loading ? (
        <p role="status">Loading attendance records…</p>
      ) : studentCounts.length ? (
        <>
          <h3>Student counts</h3>
          <div className="list">
            {studentCounts.map((student) => (
              <div className="content-row" key={student.id}>
                <div>
                  <strong>{student.name}</strong>
                  <p>
                    {student.admission ? `Adm: ${student.admission}` : ""}
                    {student.className ? ` · ${student.className}` : ""}
                  </p>
                </div>
                <span>
                  Participated: <strong>{student.participated}</strong> ·
                  Audience: <strong>{student.audience}</strong>
                </span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="empty">No attendance records match this filter.</p>
      )}
    </section>
  );
}
