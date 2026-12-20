import { encodeQrMatrix } from "./qr-tools";

export const defaultCardFields = [
  { key: "member_number", label: "Adm No", visible: true },
  { key: "dsu_number", label: "DSU No", visible: true },
  { key: "father_name", label: "Father", visible: true },
  { key: "date_of_birth", label: "DOB", visible: true },
  { key: "phone", label: "Phone", visible: true },
  { key: "batch", label: "Batch", visible: true },
  { key: "class_union", label: "Class Union", visible: true },
  { key: "address", label: "Address", visible: true },
];

export const defaultCard = {
  width: 86,
  height: 54,
  cardBg: "#14274b",
  cardRadius: 12,
  borderColor: "#2a4475",
  borderWidth: 1,
  background: "",
  headerEnabled: true,
  headerText: "NUS’HA",
  subHeaderText: "STUDENT MEMBERSHIP CARD",
  headerBg: "#0e1c38",
  headerColor: "#ffffff",
  headerSize: 11,
  headerHeight: 18,
  logo: "",
  logoTop: 3,
  logoLeft: 4,
  logoSize: 22,
  photoTop: 23,
  photoLeft: 5,
  photoSize: 64,
  photoRadius: 10,
  photoBorderColor: "#ffffff",
  photoBorderWidth: 1,
  nameTop: 22,
  nameLeft: 30,
  nameSize: 13,
  nameColor: "#ffffff",
  detailsTop: 34,
  detailsLeft: 30,
  detailsSize: 7.5,
  detailsColor: "#dbeafe",
  detailsGap: 1.5,
  signature: "",
  signatureLabel: "Authorized Signatory",
  signatureTop: 80,
  signatureLeft: 70,
  signatureSize: 22,
  signatureColor: "#cbd5e1",
  qrEnabled: true,
  qrTop: 56,
  qrLeft: 78,
  qrSize: 38,
  fields: defaultCardFields,
};

export function normalizeCardDesign(raw) {
  const merged = { ...defaultCard, ...(raw || {}) };
  const rawFields = Array.isArray(raw?.fields) ? raw.fields : [];
  const byKey = new Map(rawFields.map((item) => [item.key, item]));
  const ordered = [
    ...rawFields.filter((item) =>
      defaultCardFields.some((def) => def.key === item.key),
    ),
    ...defaultCardFields.filter((def) => !byKey.has(def.key)),
  ].map((item) => {
    const fallback = defaultCardFields.find((def) => def.key === item.key);
    return {
      key: item.key,
      label:
        typeof item.label === "string" && item.label.trim()
          ? item.label
          : fallback.label,
      visible: typeof item.visible === "boolean" ? item.visible : true,
    };
  });
  return { ...merged, fields: ordered };
}

export function cardInitials(name) {
  return String(name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || "")
    .join("")
    .toUpperCase();
}

export function formatCardFieldValue(profile, key) {
  const value = profile?.[key];
  if (value === null || value === undefined || String(value).trim() === "")
    return "";
  if (key === "date_of_birth") {
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return String(value).trim();
}

export function visibleCardLines(profile, design) {
  const fields = Array.isArray(design?.fields)
    ? design.fields
    : defaultCardFields;
  return fields
    .filter((field) => field.visible !== false)
    .map((field) => {
      const value = formatCardFieldValue(profile, field.key);
      return value ? `${field.label}: ${value}` : null;
    })
    .filter(Boolean);
}

export function CardPreview({ profile, design: rawDesign = defaultCard }) {
  const design = normalizeCardDesign(rawDesign);
  const w = design.width;
  const box = (top, left) => ({ top: top + "%", left: left + "%" });
  const unit = (pixels) => (pixels / (w * 3.78)) * 100 + "cqw";
  const lines = visibleCardLines(profile, design);

  return (
    <div
      className="id-card-preview"
      style={{
        width: w + "mm",
        aspectRatio: w + " / " + design.height,
        backgroundColor: design.cardBg,
        borderRadius: unit(design.cardRadius),
        border: design.borderWidth
          ? `${unit(design.borderWidth)} solid ${design.borderColor}`
          : "none",
        backgroundImage: design.background
          ? "url(" + JSON.stringify(design.background) + ")"
          : undefined,
      }}
    >
      {design.headerEnabled && (
        <div
          className="id-card-header"
          style={{
            height: design.headerHeight + "%",
            backgroundColor: design.headerBg,
            color: design.headerColor,
          }}
        >
          <div className="id-card-header-copy">
            <strong style={{ fontSize: unit(design.headerSize) }}>
              {design.headerText}
            </strong>
            {design.subHeaderText && (
              <span style={{ fontSize: unit(Math.max(5.5, design.headerSize * 0.56)) }}>
                {design.subHeaderText}
              </span>
            )}
          </div>
        </div>
      )}

      {design.logo && (
        <img
          src={design.logo}
          alt=""
          className="id-card-logo"
          style={{
            ...box(design.logoTop, design.logoLeft),
            height: unit(design.logoSize),
            width: "auto",
          }}
        />
      )}

      <div
        className="id-card-photo"
        style={{
          ...box(design.photoTop, design.photoLeft),
          width: unit(design.photoSize),
          borderRadius: design.photoRadius + "%",
          fontSize: unit(design.photoSize / 3),
          border: design.photoBorderWidth
            ? `${unit(design.photoBorderWidth)} solid ${design.photoBorderColor}`
            : "none",
        }}
      >
        <span>{cardInitials(profile.display_name)}</span>
        {profile.photo_url && (
          <img
            src={profile.photo_url}
            alt=""
            loading="lazy"
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        )}
      </div>

      <strong
        className="id-card-copy"
        style={{
          ...box(design.nameTop, design.nameLeft),
          maxWidth: 98 - design.nameLeft + "%",
          color: design.nameColor,
          fontSize: unit(design.nameSize),
        }}
      >
        {profile.display_name}
      </strong>

      <div
        className="id-card-details-list"
        style={{
          ...box(design.detailsTop, design.detailsLeft),
          maxWidth: 98 - design.detailsLeft + "%",
          color: design.detailsColor,
          fontSize: unit(design.detailsSize),
          gap: unit(design.detailsGap),
        }}
      >
        {lines.map((line, index) => (
          <span key={index}>{line}</span>
        ))}
      </div>

      {(design.signature || design.signatureLabel) && (
        <div
          className="id-card-signature"
          style={{
            ...box(design.signatureTop, design.signatureLeft),
            color: design.signatureColor,
          }}
        >
          {design.signature && (
            <img
              src={design.signature}
              alt=""
              style={{ height: unit(design.signatureSize), width: "auto" }}
            />
          )}
          {design.signatureLabel && (
            <span style={{ fontSize: unit(Math.max(5.5, design.detailsSize * 0.78)) }}>
              {design.signatureLabel}
            </span>
          )}
        </div>
      )}

      {design.qrEnabled !== false && (profile.member_number || profile.id) && (() => {
        const qrMatrix = encodeQrMatrix(
          `NUSHA-MEMBER:${profile.member_number || profile.id}`,
        );
        const n = qrMatrix.length;
        return (
          <svg
            className="id-card-qr"
            viewBox={`-1 -1 ${n + 2} ${n + 2}`}
            style={{
              ...box(design.qrTop, design.qrLeft),
              width: unit(design.qrSize),
              height: unit(design.qrSize),
            }}
            aria-label="Member QR Code"
          >
            <rect x={-1} y={-1} width={n + 2} height={n + 2} fill="#ffffff" />
            {qrMatrix.map((row, r) =>
              row.map((cell, c) =>
                cell === 1 ? (
                  <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0b1c3c" />
                ) : null,
              ),
            )}
          </svg>
        );
      })()}
    </div>
  );
}
