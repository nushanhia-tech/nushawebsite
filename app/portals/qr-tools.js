"use client";

import { useEffect, useRef, useState } from "react";

// Minimal spec-compliant QR Code generator (Byte mode, ECC Level L, Versions 1-4).
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGenerator(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

const VERSIONS = [
  { version: 1, size: 21, dataBytes: 19, ecBytes: 7, align: [] },
  { version: 2, size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
  { version: 3, size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
  { version: 4, size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] },
];

export function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  const spec =
    VERSIONS.find((v) => bytes.length + 2 <= v.dataBytes) ||
    VERSIONS[VERSIONS.length - 1];
  const payload = bytes.slice(0, spec.dataBytes - 2);
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  const maxBits = spec.dataBytes * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    data.push(byte);
  }
  let padIdx = 0;
  while (data.length < spec.dataBytes) {
    data.push(padIdx % 2 === 0 ? 0xec : 0x11);
    padIdx++;
  }
  const ec = rsEncode(data, spec.ecBytes);
  const allBytes = [...data, ...ec];
  const stream = [];
  for (const b of allBytes) {
    for (let i = 7; i >= 0; i--) stream.push((b >> i) & 1);
  }

  const n = spec.size;
  const grid = Array.from({ length: n }, () => new Array(n).fill(-1));
  const reserved = Array.from({ length: n }, () => new Array(n).fill(false));

  const setModule = (r, c, val, lock = true) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      grid[r][c] = val;
      if (lock) reserved[r][c] = true;
    }
  };

  const drawFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setModule(r0 + r, c0 + c, inside && (border || center) ? 1 : 0);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  if (spec.align.length) {
    for (const r0 of spec.align) {
      for (const c0 of spec.align) {
        if (reserved[r0][c0]) continue;
        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            const on =
              Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
            setModule(r0 + r, c0 + c, on ? 1 : 0);
          }
        }
      }
    }
  }

  for (let i = 8; i < n - 8; i++) {
    setModule(6, i, i % 2 === 0 ? 1 : 0);
    setModule(i, 6, i % 2 === 0 ? 1 : 0);
  }
  setModule(n - 8, 8, 1);

  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    if (!reserved[8][n - 1 - i]) reserved[8][n - 1 - i] = true;
    if (!reserved[n - 1 - i][8]) reserved[n - 1 - i][8] = true;
  }

  let bitIdx = 0;
  let dir = -1;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < n; i++) {
      const row = dir === -1 ? n - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!reserved[row][c]) {
          const bit = bitIdx < stream.length ? stream[bitIdx++] : 0;
          const mask = (row + c) % 2 === 0 ? 1 : 0;
          grid[row][c] = bit ^ mask;
        }
      }
    }
    dir = -dir;
  }

  // Format info for ECC L (01) + Mask 0 (000) => 111011111000100
  const fmt = [1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0];
  const f1 = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const f2 = [
    [n - 1, 8], [n - 2, 8], [n - 3, 8], [n - 4, 8], [n - 5, 8], [n - 6, 8], [n - 7, 8],
    [8, n - 8], [8, n - 7], [8, n - 6], [8, n - 5], [8, n - 4], [8, n - 3], [8, n - 2], [8, n - 1],
  ];
  for (let i = 0; i < 15; i++) {
    grid[f1[i][0]][f1[i][1]] = fmt[i];
    grid[f2[i][0]][f2[i][1]] = fmt[i];
  }
  return grid;
}

export function MemberQrCode({ value, size = 128, label = "Membership QR Code" }) {
  const matrix = encodeQrMatrix(value);
  const n = matrix.length;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`-2 -2 ${n + 4} ${n + 4}`}
      role="img"
      aria-label={label}
      style={{ background: "#ffffff", borderRadius: 8, padding: 4, border: "1px solid #dce4ef" }}
    >
      <rect x={-2} y={-2} width={n + 4} height={n + 4} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((cell, c) =>
          cell === 1 ? (
            <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0b1c3c" />
          ) : null,
        ),
      )}
    </svg>
  );
}

export function QrScanner({ onScan, active = true }) {
  const videoRef = useRef(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [status, setStatus] = useState("");
  const lastScanRef = useRef({ value: "", time: 0 });

  const emitScan = (rawValue) => {
    const raw = String(rawValue || "").trim();
    if (!raw) return;
    const now = Date.now();
    if (
      raw !== lastScanRef.current.value ||
      now - lastScanRef.current.time > 2500
    ) {
      lastScanRef.current = { value: raw, time: now };
      onScan(raw);
    }
  };

  useEffect(() => {
    if (!active || !cameraOn) return;
    let cancelled = false;
    let stream;
    let rafId;

    async function start() {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraOn(false);
        setStatus(
          "Live camera requires HTTPS. Use Scan from photo or enter the admission number below.",
        );
        return;
      }
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.setAttribute("playsinline", "true");
          video.muted = true;
          video.srcObject = stream;
          await video.play();
        }

        const nativeDetector =
          typeof window !== "undefined" && "BarcodeDetector" in window
            ? new window.BarcodeDetector({ formats: ["qr_code"] })
            : null;
        const jsQR = nativeDetector
          ? null
          : (await import("jsqr")).default;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        setStatus("Point camera at student's Membership QR code…");
        let lastFrameAt = 0;
        const scanLoop = async (now) => {
          if (cancelled || !videoRef.current) return;
          try {
            if (videoRef.current.readyState >= 2 && now - lastFrameAt > 120) {
              lastFrameAt = now;
              if (nativeDetector) {
                const codes = await nativeDetector.detect(videoRef.current);
                if (codes.length > 0 && codes[0].rawValue) {
                  emitScan(codes[0].rawValue);
                }
              } else if (jsQR && ctx) {
                const vw = videoRef.current.videoWidth;
                const vh = videoRef.current.videoHeight;
                if (vw > 0 && vh > 0) {
                  const scale = Math.min(1, 640 / Math.max(vw, vh));
                  const cw = Math.max(1, Math.round(vw * scale));
                  const ch = Math.max(1, Math.round(vh * scale));
                  if (canvas.width !== cw || canvas.height !== ch) {
                    canvas.width = cw;
                    canvas.height = ch;
                  }
                  ctx.drawImage(videoRef.current, 0, 0, cw, ch);
                  const imageData = ctx.getImageData(0, 0, cw, ch);
                  const code = jsQR(imageData.data, cw, ch, {
                    inversionAttempts: "dontInvert",
                  });
                  if (code?.data) emitScan(code.data);
                }
              }
            }
          } catch {
            // Ignore transient frame decode errors.
          }
          rafId = requestAnimationFrame(scanLoop);
        };
        rafId = requestAnimationFrame(scanLoop);
      } catch (error) {
        console.error("[QR Camera Error]", error);
        setStatus(
          "Camera permission denied or unavailable. Use Scan from photo or enter admission number below.",
        );
        setCameraOn(false);
      }
    }

    start();
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [active, cameraOn, onScan]);

  async function scanImageFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setStatus("Reading QR from image…");
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const { default: jsQR } = await import("jsqr");
      const code = jsQR(imageData.data, canvas.width, canvas.height);
      if (code?.data) {
        setStatus("QR code scanned.");
        emitScan(code.data);
      } else {
        setStatus("No QR code found in that photo. Try again closer.");
      }
    } catch (error) {
      console.error("[QR Photo Scan Failed]", error);
      setStatus("Could not read QR code from photo.");
    }
  }

  return (
    <div className="qr-scanner-box">
      <div className="dialog-actions" style={{ marginTop: 0 }}>
        <button
          type="button"
          className={cameraOn ? "secondary" : "primary"}
          onClick={() => setCameraOn((prev) => !prev)}
        >
          {cameraOn ? "Stop QR camera" : "Open QR scanner"}
        </button>
        <label className="secondary" style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", padding: "9px 14px", borderRadius: 10 }}>
          Scan from photo
          <input
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={scanImageFile}
          />
        </label>
      </div>
      {cameraOn && (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="qr-scanner-video"
        />
      )}
      {status && (
        <p role="status" style={{ margin: "6px 0 0", fontSize: 13 }}>
          {status}
        </p>
      )}
    </div>
  );
}
