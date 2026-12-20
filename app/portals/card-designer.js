"use client";

import { useEffect, useState } from "react";
import { adminAccountRequest } from "./admin-client";
import {
  CardPreview,
  defaultCard,
  normalizeCardDesign,
} from "./id-card";

const numeric = {
  width: ["Card width (mm)", 48, 186, 1],
  height: ["Card height (mm)", 28, 140, 1],
  cardRadius: ["Card corner radius (px)", 0, 28, 1],
  borderWidth: ["Card border width (px)", 0, 6, 1],
  headerHeight: ["Header height (%)", 10, 35, 1],
  headerSize: ["Header title size (px)", 7, 24, 1],
  logoTop: ["Logo top (%)", 0, 85, 1],
  logoLeft: ["Logo left (%)", 0, 90, 1],
  logoSize: ["Logo size (px)", 10, 64, 1],
  photoTop: ["Photo top (%)", 0, 85, 1],
  photoLeft: ["Photo left (%)", 0, 85, 1],
  photoSize: ["Photo size (px)", 16, 180, 1],
  photoRadius: ["Photo corner radius (%)", 0, 50, 1],
  photoBorderWidth: ["Photo border width (px)", 0, 6, 1],
  nameTop: ["Name top (%)", 0, 94, 1],
  nameLeft: ["Name left (%)", 0, 90, 1],
  nameSize: ["Name size (px)", 7, 36, 1],
  detailsTop: ["Details top (%)", 0, 94, 1],
  detailsLeft: ["Details left (%)", 0, 90, 1],
  detailsSize: ["Details size (px)", 5, 24, 0.5],
  detailsGap: ["Details line spacing (px)", 0, 10, 0.5],
  signatureTop: ["Signature top (%)", 0, 92, 1],
  signatureLeft: ["Signature left (%)", 0, 85, 1],
  signatureSize: ["Signature image size (px)", 10, 56, 1],
  qrTop: ["QR top (%)", 0, 88, 1],
  qrLeft: ["QR left (%)", 0, 88, 1],
  qrSize: ["QR size (px)", 16, 80, 1],
};

const fieldNames = {
  member_number: "Admission number",
  dsu_number: "DSU Number",
  father_name: "Father's name",
  date_of_birth: "Birth date",
  phone: "Phone number",
  batch: "Batch",
  class_union: "Class union",
  address: "Address",
};

const sampleStudent = {
  display_name: "Sample Student",
  member_number: "NUS-0247",
  dsu_number: "DSU-1024",
  father_name: "Abdul Rahman",
  date_of_birth: "2006-05-14",
  phone: "+91 98765 43210",
  batch: "2024–2027",
  class_union: "Semester 4",
  address: "Pattambi, Palakkad, Kerala",
};

export default function CardDesigner({ db, onNotify }) {
  const [design, setDesign] = useState(defaultCard);
  const [students, setStudents] = useState([]);
  const [chosen, setChosen] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const example =
    students.find((item) => item.id === chosen) || students[0] || sampleStudent;

  useEffect(() => {
    if (!db) return;
    db.rpc("portal_card_design").then(({ data, error }) => {
      if (error) {
        console.error("[CardDesigner Load Failed]", error);
        setNotice(error.message);
      } else if (data) {
        setDesign(normalizeCardDesign(data));
      }
    });
    adminAccountRequest(db, "GET")
      .then(({ accounts }) => {
        setStudents(
          accounts.filter(
            (account) => account.role === "student" && account.active !== false,
          ),
        );
      })
      .catch((error) => {
        console.error("[CardDesigner Students Load Failed]", error);
        setNotice(error.message);
      });
  }, [db]);

  function set(key, value) {
    setDesign((current) => ({ ...current, [key]: value }));
  }

  function updateField(index, patch) {
    setDesign((current) => {
      const fields = [...(current.fields || defaultCard.fields)];
      fields[index] = { ...fields[index], ...patch };
      return { ...current, fields };
    });
  }

  function moveField(index, delta) {
    setDesign((current) => {
      const fields = [...(current.fields || defaultCard.fields)];
      const target = index + delta;
      if (target < 0 || target >= fields.length) return current;
      const [item] = fields.splice(index, 1);
      fields.splice(target, 0, item);
      return { ...current, fields };
    });
  }

  async function uploadAsset(file, key, maxDim = 1100, maxBytes = 500000) {
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 8_000_000
    ) {
      const text = "Choose a JPG, PNG or WebP file under 8 MB.";
      setNotice(text);
      onNotify?.(text, "error");
      return;
    }
    try {
      const image = await createImageBitmap(file);
      const scale = Math.min(1, maxDim / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas
        .getContext("2d")
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      const format = file.type === "image/png" ? "image/png" : "image/webp";
      const dataUrl = canvas.toDataURL(format, 0.84);
      if (dataUrl.length > maxBytes)
        throw new Error("Choose a smaller image file.");
      set(key, dataUrl);
      setNotice("");
    } catch (error) {
      console.error("[CardDesigner Asset Upload Failed]", key, error);
      const text = error.message || "The image could not be loaded.";
      setNotice(text);
      onNotify?.(text, "error");
    }
  }

  async function run(action) {
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch (error) {
      console.error("[CardDesigner Action Failed]", error);
      setNotice(error.message);
      onNotify?.(error.message || "ID card action failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  const fieldsList = design.fields || defaultCard.fields;

  return (
    <section className="panel site-content">
      <h2>ID card designer</h2>
      <p>
        Customize the layout, colors, branding, and student fields shown on
        digital membership cards and printed ID PDFs.
      </p>
      <p role="status">{notice}</p>

      {students.length > 0 && (
        <label>
          Preview student
          <select
            value={chosen}
            onChange={(event) => setChosen(event.target.value)}
          >
            <option value="">First student</option>
            {students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.display_name}
              </option>
            ))}
          </select>
        </label>
      )}

      <CardPreview profile={example} design={design} />

      <div className="dialog-actions" style={{ marginBottom: 14 }}>
        <button
          type="button"
          className="secondary"
          onClick={() =>
            setDesign((current) => ({
              ...current,
              width: 86,
              height: 54,
              photoTop: 23,
              photoLeft: 5,
              photoSize: 64,
              nameTop: 22,
              nameLeft: 30,
              detailsTop: 34,
              detailsLeft: 30,
              signatureTop: 80,
              signatureLeft: 70,
            }))
          }
        >
          Landscape (86×54 mm)
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() =>
            setDesign((current) => ({
              ...current,
              width: 54,
              height: 86,
              photoTop: 20,
              photoLeft: 32,
              photoSize: 68,
              nameTop: 48,
              nameLeft: 8,
              detailsTop: 58,
              detailsLeft: 8,
              signatureTop: 86,
              signatureLeft: 52,
            }))
          }
        >
          Portrait (54×86 mm)
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => setDesign(defaultCard)}
        >
          Reset defaults
        </button>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          run(async () => {
            const { error } = await db.rpc("admin_set_option", {
              option_name: "card_design",
              value: design,
            });
            if (error) throw error;
            const text = "ID card design saved.";
            setNotice(text);
            onNotify?.(text, "success");
          });
        }}
      >
        <details className="admin-disclosure" open>
          <summary>Student fields on card (show, rename &amp; order)</summary>
          <div className="admin-card-fields-editor">
            {fieldsList.map((field, index) => (
              <div className="content-row" key={field.key}>
                <label className="confirmation" style={{ margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={field.visible !== false}
                    onChange={(event) =>
                      updateField(index, { visible: event.target.checked })
                    }
                  />
                  <span>{fieldNames[field.key] || field.key}</span>
                </label>
                <input
                  type="text"
                  aria-label={`Label for ${fieldNames[field.key] || field.key}`}
                  value={field.label}
                  maxLength={32}
                  onChange={(event) =>
                    updateField(index, { label: event.target.value })
                  }
                  style={{ maxWidth: 160 }}
                />
                <div className="dialog-actions" style={{ marginTop: 0 }}>
                  <button
                    type="button"
                    className="secondary"
                    disabled={index === 0}
                    onClick={() => moveField(index, -1)}
                    aria-label={`Move ${field.label} up`}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={index === fieldsList.length - 1}
                    onClick={() => moveField(index, 1)}
                    aria-label={`Move ${field.label} down`}
                  >
                    ↓
                  </button>
                </div>
              </div>
            ))}
          </div>
        </details>

        <details className="admin-disclosure">
          <summary>Header, branding, logo &amp; signature</summary>
          <div className="admin-card-fields">
            <label className="confirmation">
              <input
                type="checkbox"
                checked={design.headerEnabled !== false}
                onChange={(event) => set("headerEnabled", event.target.checked)}
              />
              Show header bar
            </label>
            <label className="confirmation">
              <input
                type="checkbox"
                checked={design.qrEnabled !== false}
                onChange={(event) => set("qrEnabled", event.target.checked)}
              />
              Show QR code on ID card
            </label>
            <label>
              Header title
              <input
                type="text"
                maxLength={60}
                value={design.headerText}
                onChange={(event) => set("headerText", event.target.value)}
              />
            </label>
            <label>
              Subtitle
              <input
                type="text"
                maxLength={80}
                value={design.subHeaderText}
                onChange={(event) => set("subHeaderText", event.target.value)}
              />
            </label>
            <label>
              Signature label
              <input
                type="text"
                maxLength={40}
                value={design.signatureLabel}
                onChange={(event) => set("signatureLabel", event.target.value)}
              />
            </label>
            <label>
              Background image
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) =>
                  uploadAsset(event.target.files[0], "background", 1100, 500000)
                }
              />
            </label>
            {design.background && (
              <button
                type="button"
                className="secondary"
                onClick={() => set("background", "")}
              >
                Remove background
              </button>
            )}
            <label>
              Union / institution logo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) =>
                  uploadAsset(event.target.files[0], "logo", 360, 180000)
                }
              />
            </label>
            {design.logo && (
              <button
                type="button"
                className="secondary"
                onClick={() => set("logo", "")}
              >
                Remove logo
              </button>
            )}
            <label>
              Signature / seal image
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) =>
                  uploadAsset(event.target.files[0], "signature", 360, 180000)
                }
              />
            </label>
            {design.signature && (
              <button
                type="button"
                className="secondary"
                onClick={() => set("signature", "")}
              >
                Remove signature
              </button>
            )}
          </div>
        </details>

        <details className="admin-disclosure">
          <summary>Colors, positions &amp; sizes</summary>
          <div className="admin-card-fields">
            {Object.entries(numeric).map(([key, [label, min, max, step]]) => (
              <label key={key}>
                {label}
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={design[key]}
                  onChange={(event) => set(key, Number(event.target.value))}
                />
                <output>{design[key]}</output>
              </label>
            ))}
            <label>
              Card background color
              <input
                type="color"
                value={design.cardBg}
                onChange={(event) => set("cardBg", event.target.value)}
              />
            </label>
            <label>
              Header background color
              <input
                type="color"
                value={design.headerBg}
                onChange={(event) => set("headerBg", event.target.value)}
              />
            </label>
            <label>
              Header text color
              <input
                type="color"
                value={design.headerColor}
                onChange={(event) => set("headerColor", event.target.value)}
              />
            </label>
            <label>
              Card border color
              <input
                type="color"
                value={design.borderColor}
                onChange={(event) => set("borderColor", event.target.value)}
              />
            </label>
            <label>
              Photo border color
              <input
                type="color"
                value={design.photoBorderColor}
                onChange={(event) => set("photoBorderColor", event.target.value)}
              />
            </label>
            <label>
              Name color
              <input
                type="color"
                value={design.nameColor}
                onChange={(event) => set("nameColor", event.target.value)}
              />
            </label>
            <label>
              Details color
              <input
                type="color"
                value={design.detailsColor}
                onChange={(event) => set("detailsColor", event.target.value)}
              />
            </label>
            <label>
              Signature label color
              <input
                type="color"
                value={design.signatureColor}
                onChange={(event) => set("signatureColor", event.target.value)}
              />
            </label>
          </div>
        </details>

        <div className="dialog-actions">
          <button className="primary" disabled={busy || !db}>
            {busy ? "Saving…" : "Save design"}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy || !students.length}
            onClick={() =>
              run(async () => {
                const { downloadCards } = await import("./admin-pdf");
                const missing = await downloadCards(design, students);
                const text =
                  "Student ID card PDF downloaded." +
                  (missing
                    ? " " +
                      missing +
                      " photos did not allow PDF export and use initials."
                    : "");
                setNotice(text);
                onNotify?.(text, "success");
              })
            }
          >
            Download student ID cards
          </button>
        </div>
      </form>
    </section>
  );
}
