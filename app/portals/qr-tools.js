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
  const [supported, setSupported] = useState(true);
  const [cameraOn, setCameraOn] = useState(false);
  const [status, setStatus] = useState("");
  const lastScanRef = useRef({ value: "", time: 0 });

  useEffect(() => {
    if (!active || !cameraOn) return;
    let cancelled = false;
    let stream;
    let rafId;

    async function start() {
      if (typeof window === "undefined" || !("BarcodeDetector" in window)) {
        setSupported(false);
        setCameraOn(false);
        setStatus("Camera QR scanning requires Chrome/Edge/Android. Use the admission number input below.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        setStatus("Point camera at student's Membership QR code…");
        const scanLoop = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            if (videoRef.current.readyState >= 2) {
              const codes = await detector.detect(videoRef.current);
              if (codes.length > 0 && codes[0].rawValue) {
                const raw = codes[0].rawValue.trim();
                const now = Date.now();
                if (
                  raw &&
                  (raw !== lastScanRef.current.value ||
                    now - lastScanRef.current.time > 2500)
                ) {
                  lastScanRef.current = { value: raw, time: now };
                  onScan(raw);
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
        setStatus("Camera permission denied or unavailable. Enter admission number below.");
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

  return (
    <div className="qr-scanner-box">
      <div className="dialog-actions" style={{ marginTop: 0 }}>
        {supported && (
          <button
            type="button"
            className={cameraOn ? "secondary" : "primary"}
            onClick={() => setCameraOn((prev) => !prev)}
          >
            {cameraOn ? "Stop QR camera" : "Open QR scanner"}
          </button>
        )}
      </div>
      {cameraOn && (
        <video
          ref={videoRef}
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
