import {
  cardInitials,
  normalizeCardDesign,
  visibleCardLines,
} from "./id-card";
import { encodeQrMatrix } from "./qr-tools";

function loadImage(url) {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    const timeout = setTimeout(() => resolve(null), 3500);
    const finish = (value) => {
      clearTimeout(timeout);
      resolve(value);
    };
    if (!url.startsWith("data:")) image.crossOrigin = "anonymous";
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = url;
  });
}

function cover(ctx, image, x, y, width, height) {
  const ratio = Math.max(width / image.width, height / image.height);
  const sourceWidth = width / ratio;
  const sourceHeight = height / ratio;
  ctx.drawImage(
    image,
    (image.width - sourceWidth) / 2,
    (image.height - sourceHeight) / 2,
    sourceWidth,
    sourceHeight,
    x,
    y,
    width,
    height,
  );
}

export async function downloadCards(
  rawDesign,
  profiles,
  filename = "nusha-student-id-cards.pdf",
) {
  const design = normalizeCardDesign(rawDesign);
  const [{ jsPDF }, backdrop, logoImg, sigImg] = await Promise.all([
    import("jspdf"),
    loadImage(design.background),
    loadImage(design.logo),
    loadImage(design.signature),
  ]);
  const pdf = new jsPDF({ compress: true });
  const dpiFactor = profiles.length <= 5 ? 24 : 18;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(design.width * dpiFactor);
  canvas.height = Math.round(design.height * dpiFactor);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const width = canvas.width;
  const height = canvas.height;
  const scale = width / (design.width * 3.78);
  const columns = Math.max(1, Math.floor(190 / (design.width + 4)));
  const rows = Math.max(1, Math.floor(277 / (design.height + 4)));
  const cardsPerPage = rows * columns;
  let missingPhotos = 0;

  for (let offset = 0; offset < profiles.length; offset += 12) {
    const batch = profiles.slice(offset, offset + 12);
    const photos = await Promise.all(
      batch.map((profile) => loadImage(profile.photo_url)),
    );
    batch.forEach((profile, index) => {
      const absoluteIndex = offset + index;
      const position = absoluteIndex % cardsPerPage;
      if (absoluteIndex && position === 0) pdf.addPage();
      const photo = photos[index];
      if (profile.photo_url && !photo) missingPhotos++;

      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, design.cardRadius * scale);
      ctx.clip();

      ctx.fillStyle = design.cardBg;
      ctx.fillRect(0, 0, width, height);
      if (backdrop) cover(ctx, backdrop, 0, 0, width, height);

      if (design.headerEnabled) {
        const hh = (height * design.headerHeight) / 100;
        ctx.fillStyle = design.headerBg;
        ctx.fillRect(0, 0, width, hh);
        ctx.fillStyle = design.headerColor;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const titleSize = design.headerSize * scale;
        ctx.font = `700 ${titleSize}px system-ui`;
        const hasSub = Boolean(design.subHeaderText);
        ctx.fillText(
          design.headerText,
          width / 2,
          hasSub ? hh * 0.4 : hh * 0.5,
          width * 0.72,
        );
        if (hasSub) {
          ctx.font = `600 ${Math.max(5.5, design.headerSize * 0.56) * scale}px system-ui`;
          ctx.fillText(design.subHeaderText, width / 2, hh * 0.74, width * 0.8);
        }
        ctx.textAlign = "left";
      }

      if (logoImg) {
        const lh = design.logoSize * scale;
        const lw = (logoImg.width / Math.max(1, logoImg.height)) * lh;
        ctx.drawImage(
          logoImg,
          (width * design.logoLeft) / 100,
          (height * design.logoTop) / 100,
          lw,
          lh,
        );
      }

      const x = (width * design.photoLeft) / 100;
      const y = (height * design.photoTop) / 100;
      const size = design.photoSize * scale;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, size, size, (size * design.photoRadius) / 100);
      ctx.clip();
      if (photo) cover(ctx, photo, x, y, size, size);
      else {
        ctx.fillStyle = "#dbeafe";
        ctx.fillRect(x, y, size, size);
        ctx.fillStyle = "#14274b";
        ctx.font = "700 " + size / 3 + "px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(
          cardInitials(profile.display_name),
          x + size / 2,
          y + size / 2,
        );
      }
      ctx.restore();

      if (design.photoBorderWidth > 0) {
        ctx.beginPath();
        ctx.roundRect(x, y, size, size, (size * design.photoRadius) / 100);
        ctx.strokeStyle = design.photoBorderColor;
        ctx.lineWidth = design.photoBorderWidth * scale;
        ctx.stroke();
      }

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 " + design.nameSize * scale + "px system-ui";
      ctx.fillStyle = design.nameColor;
      ctx.fillText(
        profile.display_name,
        (width * design.nameLeft) / 100,
        (height * design.nameTop) / 100,
        (width * (98 - design.nameLeft)) / 100,
      );

      const lines = visibleCardLines(profile, design);
      const lineFont = design.detailsSize * scale;
      const lineStep = (design.detailsSize * 1.28 + design.detailsGap) * scale;
      const detailsX = (width * design.detailsLeft) / 100;
      const detailsMaxW = (width * (98 - design.detailsLeft)) / 100;
      ctx.font = `${lineFont}px system-ui`;
      ctx.fillStyle = design.detailsColor;
      lines.forEach((line, lineIndex) => {
        ctx.fillText(
          line,
          detailsX,
          (height * design.detailsTop) / 100 + lineIndex * lineStep,
          detailsMaxW,
        );
      });

      if (sigImg || design.signatureLabel) {
        const sx = (width * design.signatureLeft) / 100;
        let sy = (height * design.signatureTop) / 100;
        if (sigImg) {
          const sh = design.signatureSize * scale;
          const sw = (sigImg.width / Math.max(1, sigImg.height)) * sh;
          ctx.drawImage(sigImg, sx, sy, sw, sh);
          sy += sh + 2 * scale;
        }
        if (design.signatureLabel) {
          ctx.font = `${Math.max(5.5, design.detailsSize * 0.78) * scale}px system-ui`;
          ctx.fillStyle = design.signatureColor;
          ctx.fillText(design.signatureLabel, sx, sy, width - sx - 4);
        }
      }

      if (design.qrEnabled !== false && (profile.member_number || profile.id)) {
        const matrix = encodeQrMatrix(
          `NUSHA-MEMBER:${profile.member_number || profile.id}`,
        );
        const qSize = design.qrSize * scale;
        const qx = (width * design.qrLeft) / 100;
        const qy = (height * design.qrTop) / 100;
        const pad = qSize / (matrix.length + 2);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(qx, qy, qSize, qSize);
        ctx.fillStyle = "#0b1c3c";
        matrix.forEach((row, r) => {
          row.forEach((cell, c) => {
            if (cell === 1) {
              ctx.fillRect(qx + (c + 1) * pad, qy + (r + 1) * pad, pad, pad);
            }
          });
        });
      }

      if (design.borderWidth > 0) {
        ctx.beginPath();
        ctx.roundRect(0, 0, width, height, design.cardRadius * scale);
        ctx.strokeStyle = design.borderColor;
        ctx.lineWidth = design.borderWidth * scale * 2;
        ctx.stroke();
      }
      ctx.restore();

      pdf.addImage(
        canvas.toDataURL("image/png"),
        "PNG",
        10 + (position % columns) * (design.width + 4),
        10 + Math.floor(position / columns) * (design.height + 4),
        design.width,
        design.height,
        undefined,
        "FAST",
      );
    });
  }
  pdf.save(filename);
  return missingPhotos;
}

export async function downloadProgrammeReport(items, type) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ compress: true });
  const heading =
    type === "calendar"
      ? "Official programme calendar"
      : "Official programme results";
  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = 1414;
  const ctx = canvas.getContext("2d");
  let y;
  function begin() {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 1000, 1414);
    ctx.fillStyle = "#14274b";
    ctx.font = "700 32px system-ui";
    ctx.fillText(heading, 58, 90);
    ctx.font = "18px system-ui";
    ctx.fillText("NUS’HA Student Union", 58, 125);
    y = 174;
  }
  function finish() {
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, 210, 297);
  }
  function lines(value) {
    const rows = [];
    let line = "";
    for (const word of String(value).split(/\s+/)) {
      if (line && ctx.measureText(line + " " + word).width > 880) {
        rows.push(line);
        line = word;
      } else line = line ? line + " " + word : word;
    }
    if (line) rows.push(line);
    return rows;
  }
  begin();
  if (!items.length) {
    ctx.font = "20px system-ui";
    ctx.fillText("No entries to report.", 58, y);
  }
  for (const item of items) {
    ctx.font = "18px system-ui";
    const details = lines(item.detail || item.status);
    if (y + details.length * 27 + 72 > 1340) {
      finish();
      pdf.addPage();
      begin();
    }
    ctx.fillStyle = "#14274b";
    ctx.font = "700 21px system-ui";
    ctx.fillText(item.title, 58, y, 884);
    ctx.font = "18px system-ui";
    ctx.fillStyle = "#445674";
    const subtitle = [item.scheduled_on, item.status, item.sender]
      .filter(Boolean)
      .join(" · ");
    ctx.fillText(subtitle, 58, y + 27, 884);
    details.forEach((line, index) =>
      ctx.fillText(line, 58, y + 54 + index * 27, 884),
    );
    y += 68 + details.length * 27;
  }
  finish();
  pdf.save(
    type === "calendar"
      ? "nusha-programme-calendar.pdf"
      : "nusha-programme-results.pdf",
  );
}

export async function downloadAttendanceReport(rows, filterLabel = "All records") {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ compress: true });
  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = 1414;
  const ctx = canvas.getContext("2d");
  let y;

  const byStudent = new Map();
  for (const row of rows) {
    const key = row.student_id || row.admission || row.student_name;
    const current = byStudent.get(key) || {
      name: row.student_name,
      admission: row.admission || "-",
      className: row.class_name || "-",
      participated: 0,
      audience: 0,
    };
    if (row.role_type === "participant") current.participated++;
    else current.audience++;
    byStudent.set(key, current);
  }
  const summaryRows = [...byStudent.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  function begin(subtitle = "Student participation & audience report") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 1000, 1414);
    ctx.fillStyle = "#14274b";
    ctx.font = "700 30px system-ui";
    ctx.fillText("NUS’HA · Programme Attendance Report", 58, 86);
    ctx.font = "18px system-ui";
    ctx.fillStyle = "#445674";
    ctx.fillText(`${subtitle} · Filter: ${filterLabel}`, 58, 120, 884);
    y = 166;
  }

  function finish() {
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, 210, 297);
  }

  function nextPage(subtitle) {
    finish();
    pdf.addPage();
    begin(subtitle);
  }

  begin("Student counts summary");
  const totalPart = rows.filter((r) => r.role_type === "participant").length;
  const totalAud = rows.filter((r) => r.role_type === "audience").length;
  ctx.fillStyle = "#14274b";
  ctx.font = "700 20px system-ui";
  ctx.fillText(
    `Total Participations: ${totalPart}   ·   Total Audience: ${totalAud}   ·   Students: ${summaryRows.length}`,
    58,
    y,
    884,
  );
  y += 42;

  if (!summaryRows.length) {
    ctx.font = "18px system-ui";
    ctx.fillText("No attendance records match this filter.", 58, y);
  } else {
    ctx.fillStyle = "#eef2f7";
    ctx.fillRect(58, y - 22, 884, 34);
    ctx.fillStyle = "#14274b";
    ctx.font = "700 17px system-ui";
    ctx.fillText("Student", 68, y);
    ctx.fillText("Adm No", 380, y);
    ctx.fillText("Class", 520, y);
    ctx.fillText("Participated", 700, y);
    ctx.fillText("Audience", 840, y);
    y += 30;

    ctx.font = "17px system-ui";
    for (const item of summaryRows) {
      if (y > 1320) nextPage("Student counts summary (cont.)");
      ctx.fillStyle = "#14274b";
      ctx.fillText(item.name, 68, y, 300);
      ctx.fillText(item.admission, 380, y, 130);
      ctx.fillText(item.className, 520, y, 170);
      ctx.fillText(String(item.participated), 735, y);
      ctx.fillText(String(item.audience), 865, y);
      y += 28;
    }
  }

  if (rows.length) {
    nextPage("Detailed programme log");
    ctx.font = "17px system-ui";
    for (const row of rows) {
      if (y > 1300) nextPage("Detailed programme log (cont.)");
      const dateStr =
        row.scheduled_on || (row.created_at ? row.created_at.slice(0, 10) : "");
      const roleLabel =
        row.role_type === "participant" ? "Participant" : "Audience";
      ctx.fillStyle = "#14274b";
      ctx.font = "700 18px system-ui";
      ctx.fillText(
        `${row.student_name} (${row.admission || "-"}) — ${roleLabel}`,
        58,
        y,
        884,
      );
      ctx.font = "16px system-ui";
      ctx.fillStyle = "#445674";
      ctx.fillText(
        [row.programme_title, dateStr, row.class_name, row.organizer_name]
          .filter(Boolean)
          .join(" · "),
        58,
        y + 24,
        884,
      );
      y += 58;
    }
  }

  finish();
  pdf.save("nusha-attendance-report.pdf");
}
