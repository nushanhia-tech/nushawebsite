"use client";

import { useEffect, useState } from "react";
import { adminAccountRequest, csvRows } from "./admin-client";
import PhotoUpload from "./photo-upload";

const labels = {
  student: "Student",
  class: "Class",
  wing: "Wing",
  admin: "Admin",
  printer: "Printer",
};

function StudentFields({ account = {} }) {
  return (
    <>
      <label>
        Admission number
        <input
          name="memberNumber"
          defaultValue={account.member_number || ""}
          maxLength={80}
        />
      </label>
      <label>
        Father&apos;s name
        <input
          name="fatherName"
          defaultValue={account.father_name || ""}
          maxLength={120}
        />
      </label>
      <label>
        Address
        <textarea
          name="address"
          defaultValue={account.address || ""}
          maxLength={400}
          rows={2}
        />
      </label>
      <label>
        Birth date
        <input
          name="dateOfBirth"
          type="date"
          defaultValue={account.date_of_birth || ""}
        />
      </label>
      <label>
        Phone number
        <input
          name="phone"
          type="tel"
          defaultValue={account.phone || ""}
          maxLength={30}
        />
      </label>
      <label>
        Batch
        <input
          name="batch"
          defaultValue={account.batch || ""}
          maxLength={80}
        />
      </label>
      <label>
        Class union
        <input
          name="classUnion"
          defaultValue={account.class_union || ""}
          maxLength={80}
        />
      </label>
      <label>
        DSU Number
        <input
          name="dsuNumber"
          defaultValue={account.dsu_number || ""}
          maxLength={80}
        />
      </label>
    </>
  );
}

export default function Accounts({ db, activeId, onNotify }) {
  const [role, setRole] = useState("student");
  const [notice, setNotice] = useState("");
  const [directoryError, setDirectoryError] = useState("");
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const result = await adminAccountRequest(db, "GET");
      setAccounts(result.accounts);
      setDirectoryError("");
    } catch (error) {
      console.error("[Accounts Directory Load Failed]", error);
      setDirectoryError(error.message);
      onNotify?.(error.message || "Could not load accounts.", "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, [db]);

  async function run(task) {
    setBusy(true);
    setNotice("");
    try {
      await task();
      await refresh();
    } catch (error) {
      console.error("[Accounts Action Failed]", error);
      setNotice(error.message);
      onNotify?.(error.message || "Account update failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  function createAccount(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    run(async () => {
      const { account } = await adminAccountRequest(db, "POST", input);
      form.reset();
      setRole("student");
      const text =
        "Account created. " +
        account.username +
        " can sign in to the " +
        account.role +
        " portal.";
      setNotice(text);
      onNotify?.(text, "success");
    });
  }

  function importStudents(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("csv");
    run(async () => {
      const rows = await csvRows(file, [3, 9, 10]);
      const failures = [];
      let count = 0;
      for (const [
        index,
        [
          displayName,
          admission,
          password,
          fatherName = "",
          address = "",
          dateOfBirth = "",
          phone = "",
          batch = "",
          classUnion = "",
          dsuNumber = "",
        ],
      ] of rows.entries()) {
        try {
          await adminAccountRequest(db, "POST", {
            role: "student",
            displayName,
            memberNumber: admission,
            username: admission,
            password,
            fatherName,
            address,
            dateOfBirth,
            phone,
            batch,
            classUnion,
            dsuNumber,
          });
          count++;
        } catch (error) {
          failures.push("Row " + (index + 2) + ": " + error.message);
        }
        if ((index + 1) % 10 === 0)
          setNotice(
            "Processed " + (index + 1) + " of " + rows.length + " rows.",
          );
      }
      form.reset();
      setNotice(
        count +
          " student accounts created." +
          (failures.length
            ? " " +
              failures.length +
              " failed. " +
              failures.slice(0, 5).join(" ")
            : ""),
      );
    });
  }

  function change(account, operation, fields) {
    run(async () => {
      await adminAccountRequest(db, "PATCH", {
        id: account.id,
        operation,
        ...fields,
      });
      setSelected(null);
      const text =
        operation === "password" ? "Password updated." : "Account updated.";
      setNotice(text);
      onNotify?.(text, "success");
    });
  }

  const term = query.trim().toLowerCase();
  const matching = accounts.filter((account) =>
    [
      account.display_name,
      account.username,
      account.member_number,
      account.dsu_number,
      account.role,
    ].some((value) => value?.toLowerCase().includes(term)),
  );

  return (
    <section className="panel site-content" aria-labelledby="manage-accounts">
      <h2 id="manage-accounts">Accounts and access</h2>
      <p role="status">{notice}</p>
      <details className="admin-disclosure">
        <summary>Create portal account</summary>
        <form className="account-form" onSubmit={createAccount}>
          <label>
            Portal
            <select
              name="role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              {["student", "class", "wing", "printer", "admin"].map((value) => (
                <option key={value} value={value}>
                  {labels[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Name
            <input name="displayName" required maxLength={120} />
          </label>
          <label>
            Username
            <input
              name="username"
              required
              minLength={2}
              maxLength={40}
              autoComplete="off"
              pattern="[A-Za-z0-9][A-Za-z0-9._-]{1,39}"
              title="Use 2–40 letters, numbers, dots, underscores or hyphens. Start with a letter or number."
            />
            <small>Use 2–40 letters, numbers, dots, underscores or hyphens; no spaces or email address.</small>
          </label>
          {role === "student" && <StudentFields />}
          {role !== "admin" && (
            <label>
              <PhotoUpload db={db} name="photoUrl" label={`${labels[role]} photo`} />
            </label>
          )}
          <label>
            Initial password
            <input
              name="password"
              type="password"
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
            />
          </label>
          <button className="primary" disabled={busy}>
            Create account
          </button>
        </form>
      </details>
      <details className="admin-disclosure">
        <summary>Bulk import student accounts</summary>
        <form onSubmit={importStudents}>
          <p>
            CSV columns in order: Name, Admission number, Password (or 9–10
            columns: Name, Admission number, Password, Father name, Address,
            Birth date YYYY-MM-DD, Phone number, Batch, Class union, DSU
            Number). Include a header row.
          </p>
          <label>
            Student CSV
            <input type="file" name="csv" accept=".csv,text/csv" required />
          </label>
          <button className="primary" disabled={busy}>
            Import students
          </button>
        </form>
      </details>
      <h3>Account directory</h3>
      {directoryError && <p role="alert">{directoryError}</p>}
      <label>
        Search accounts
        <input
          className="admin-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {matching.slice(0, 40).map((account) => (
        <div className="content-row admin-account-row" key={account.id}>
          <div>
            <strong>{account.display_name}</strong>
            <p>
              {labels[account.role]}
              {account.username && " · " + account.username}
              {account.active === false && " · Access removed"}
            </p>
          </div>
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              setSelected(account.id === selected ? null : account.id)
            }
          >
            {account.id === selected ? "Close" : "Manage"}
          </button>
          {account.id === selected && (
            <div className="admin-account-tools">
              {account.role === "student" && (
                <form className="account-form" onSubmit={(event) => {
                  event.preventDefault();
                  const classId = new FormData(event.currentTarget).get("classId");
                  run(async () => {
                    const { error } = await db.rpc("admin_set_student_class", { student_id: account.id, selected_class: classId || null });
                    if (error) throw error;
                    setNotice("Student class updated.");
                  });
                }}>
                  <label>Student's class
                    <select name="classId" defaultValue={account.class_id || ""}>
                      <option value="">No class assigned</option>
                      {accounts.filter((entry) => entry.role === "class" && entry.active !== false).map((entry) => <option key={entry.id} value={entry.id}>{entry.display_name}</option>)}
                    </select>
                  </label>
                  <button className="secondary" disabled={busy}>Save class</button>
                </form>
              )}
              <form
                className="account-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  change(
                    account,
                    "edit",
                    Object.fromEntries(new FormData(event.currentTarget)),
                  );
                }}
              >
                <label>
                  Name
                  <input
                    name="displayName"
                    defaultValue={account.display_name}
                    required
                    maxLength={120}
                  />
                </label>
                {account.role === "student" && <StudentFields account={account} />}
                <label>
                  <PhotoUpload
                    db={db}
                    name="photoUrl"
                    label="Profile photo"
                    value={account.photo_url || ""}
                  />
                </label>
                <button className="primary" disabled={busy}>
                  Save details
                </button>
              </form>
              <form
                className="account-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  change(account, "password", {
                    password: new FormData(event.currentTarget).get("password"),
                  });
                }}
              >
                <label>
                  New password
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                  />
                </label>
                <button className="secondary" disabled={busy}>
                  Reset password
                </button>
              </form>
              <div className="dialog-actions">
                {["class", "wing"].includes(account.role) && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      change(account, "upload", {
                        enabled: account.upload_access === false,
                      })
                    }
                  >
                    {account.upload_access === false
                      ? "Enable submissions"
                      : "Pause submissions"}
                  </button>
                )}
                {account.id !== activeId && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => {
                      const enabled = account.active === false;
                      if (
                        enabled ||
                        window.confirm(
                          "Remove portal access for " +
                            account.display_name +
                            "? Their records will remain in the system.",
                        )
                      )
                        change(account, "access", { enabled });
                    }}
                  >
                    {account.active === false
                      ? "Restore access"
                      : "Remove access"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      ))}
      {matching.length > 40 && (
        <p>
          Showing 40 accounts. Search by name, role, or admission number to
          narrow the list.
        </p>
      )}
      {loading && <p role="status">Loading accounts…</p>}
      {!loading && !matching.length && !directoryError && <p>No matching accounts.</p>}
    </section>
  );
}
