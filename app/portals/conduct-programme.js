"use client";

import { useCallback, useEffect, useState } from "react";
import { QrScanner } from "./qr-tools";

export default function ConductProgramme({ db, bookings, onNotify }) {
  const approved = bookings.filter(
    (item) => item.kind === "booking" && item.status === "Approved",
  );
  const [selectedId, setSelectedId] = useState("");
  const [tab, setTab] = useState("participant");
  const [admission, setAdmission] = useState("");
  const [placement, setPlacement] = useState("First place");
  const [entries, setEntries] = useState({ attendance: [], winners: [] });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const selected = approved.find((item) => item.id === selectedId) || null;

  const loadEntries = useCallback(async () => {
    if (!db || !selectedId) return;
    setLoading(true);
    const { data, error } = await db.rpc("programme_conduct_entries", {
      booking_uuid: selectedId,
    });
    setLoading(false);
    if (error) {
      console.error("[ConductProgramme Load Failed]", error);
      setMessage(error.message);
    } else if (data) {
      setEntries({
        attendance: data.attendance || [],
        winners: data.winners || [],
      });
    }
  }, [db, selectedId]);

  useEffect(() => {
    if (selectedId) loadEntries();
  }, [selectedId, loadEntries]);

  const recordAttendance = useCallback(
    async (value, entryType) => {
      if (!db || !selectedId) return;
      const code = String(value || "").trim();
      if (!code) return;
      setBusy(true);
      setMessage("");
      try {
        const { data, error } = await db.rpc("record_programme_attendance", {
          booking_uuid: selectedId,
          admission: code,
          entry_type: entryType,
        });
        if (error) throw error;
        const label = entryType === "participant" ? "Participant" : "Audience";
        const extra = [
          data.admission ? `Adm: ${data.admission}` : "",
          data.dsu_number ? `DSU: ${data.dsu_number}` : "",
          data.class_union || data.batch || "",
        ]
          .filter(Boolean)
          .join(" · ");
        const text =
          data.status === "already_recorded"
            ? `${data.student_name}${extra ? ` (${extra})` : ""} is already added as ${label.toLowerCase()}.`
            : `${label} added: ${data.student_name}${extra ? ` (${extra})` : ""}.`;
        setMessage(text);
        onNotify?.(text, "success");
        setAdmission("");
        await loadEntries();
      } catch (error) {
        console.error("[Record Attendance Failed]", error);
        const text = error.message || "Could not add student.";
        setMessage(text);
        onNotify?.(text, "error");
      } finally {
        setBusy(false);
      }
    },
    [db, selectedId, loadEntries, onNotify],
  );

  async function recordWinner(event) {
    event.preventDefault();
    if (!db || !selectedId) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await db.rpc("record_programme_winner", {
        booking_uuid: selectedId,
        admission: admission.trim(),
        placement: placement.trim(),
      });
      if (error) throw error;
      const text = `Winner saved: ${data.student_name} (${data.admission}) — ${data.placement}.`;
      setMessage(text);
      onNotify?.(text, "success");
      setAdmission("");
      await loadEntries();
    } catch (error) {
      console.error("[Record Winner Failed]", error);
      const text = error.message || "Could not save winner.";
      setMessage(text);
      onNotify?.(text, "error");
    } finally {
      setBusy(false);
    }
  }

  const participants = entries.attendance.filter(
    (row) => row.role_type === "participant",
  );
  const audience = entries.attendance.filter(
    (row) => row.role_type === "audience",
  );

  return (
    <section className="panel site-content" aria-labelledby="conduct-title">
      <h2 id="conduct-title">Conduct a programme</h2>
      <p>
        Select an admin-approved programme to scan participants, add audience
        members, and publish winners.
      </p>

      {!selected ? (
        approved.length ? (
          <div className="list">
            {approved.map((item) => (
              <div className="content-row" key={item.id}>
                <div>
                  <strong>{item.title}</strong>
                  <p>
                    {item.scheduled_on || "Date TBD"}
                    {item.detail ? " · " + item.detail : ""}
                  </p>
                </div>
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    setSelectedId(item.id);
                    setTab("participant");
                    setMessage("");
                  }}
                >
                  Open programme
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="empty">
            No admin-approved programmes yet. Request a booking first and wait
            for admin approval.
          </p>
        )
      ) : (
        <div className="conduct-workspace">
          <div className="content-row">
            <div>
              <strong>{selected.title}</strong>
              <p>
                {selected.scheduled_on || "Date TBD"}
                {selected.detail ? " · " + selected.detail : ""}
              </p>
            </div>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setSelectedId("");
                setMessage("");
              }}
            >
              All programmes
            </button>
          </div>

          <div className="dialog-actions" style={{ marginTop: 12 }}>
            <button
              type="button"
              className={tab === "participant" ? "primary" : "secondary"}
              onClick={() => {
                setTab("participant");
                setMessage("");
              }}
            >
              Participate ({participants.length})
            </button>
            <button
              type="button"
              className={tab === "audience" ? "primary" : "secondary"}
              onClick={() => {
                setTab("audience");
                setMessage("");
              }}
            >
              Add Audience ({audience.length})
            </button>
            <button
              type="button"
              className={tab === "winners" ? "primary" : "secondary"}
              onClick={() => {
                setTab("winners");
                setMessage("");
              }}
            >
              Winners ({entries.winners.length})
            </button>
          </div>

          {message && <p role="status">{message}</p>}

          {(tab === "participant" || tab === "audience") && (
            <div className="conduct-panel">
              <h3>
                {tab === "participant"
                  ? "Scan or enter participant"
                  : "Scan or enter audience"}
              </h3>
              <QrScanner
                active={tab === "participant" || tab === "audience"}
                onScan={(code) => recordAttendance(code, tab)}
              />
              <form
                className="account-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  recordAttendance(admission, tab);
                }}
              >
                <label>
                  Student admission number
                  <input
                    value={admission}
                    onChange={(event) => setAdmission(event.target.value)}
                    placeholder="Enter admission number"
                    required
                    maxLength={80}
                  />
                </label>
                <button className="primary" disabled={busy || !db}>
                  {busy
                    ? "Adding…"
                    : tab === "participant"
                      ? "Add participant"
                      : "Add audience"}
                </button>
              </form>

              <h4>
                {tab === "participant" ? "Participants" : "Audience"} (
                {tab === "participant" ? participants.length : audience.length})
              </h4>
              {loading ? (
                <p role="status">Loading…</p>
              ) : (tab === "participant" ? participants : audience).length ? (
                <div className="list">
                  {(tab === "participant" ? participants : audience).map(
                    (row) => (
                      <div className="content-row" key={row.id}>
                        <div>
                          <strong>{row.student_name}</strong>
                          <p>
                            {[
                              row.admission ? `Adm: ${row.admission}` : "",
                              row.dsu_number ? `DSU: ${row.dsu_number}` : "",
                              row.batch,
                              row.class_union,
                              row.phone,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                        <small>
                          {tab === "participant" ? "Participant" : "Audience"}
                        </small>
                      </div>
                    ),
                  )}
                </div>
              ) : (
                <p className="empty">No entries recorded yet.</p>
              )}
            </div>
          )}

          {tab === "winners" && (
            <div className="conduct-panel">
              <h3>Add winner result</h3>
              <form className="account-form" onSubmit={recordWinner}>
                <label>
                  Winner admission number
                  <input
                    value={admission}
                    onChange={(event) => setAdmission(event.target.value)}
                    placeholder="Enter admission number"
                    required
                    maxLength={80}
                  />
                </label>
                <label>
                  Position / Result
                  <input
                    value={placement}
                    onChange={(event) => setPlacement(event.target.value)}
                    placeholder="e.g. First place · A Grade"
                    required
                    maxLength={160}
                  />
                </label>
                <button className="primary" disabled={busy || !db}>
                  {busy ? "Saving…" : "Save winner result"}
                </button>
              </form>

              <h4>Winners ({entries.winners.length})</h4>
              {loading ? (
                <p role="status">Loading…</p>
              ) : entries.winners.length ? (
                <div className="list">
                  {entries.winners.map((row) => (
                    <div className="content-row" key={row.id}>
                      <span>
                        <strong>{row.student_name}</strong>
                        {row.admission ? ` · ${row.admission}` : ""}
                      </span>
                      <span>{row.placement}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="empty">No winners added yet.</p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
