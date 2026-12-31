/**
 * Zero-Dependency ISO/IEC 18004 QR Code SVG Generator (TravelBuff v8.3.0).
 *
 * Supports Byte-mode QR Versions 1–8 at Error Correction Level L (up to 192 UTF-8 bytes),
 * ideal for offline print/PDF Travel Dossier mastheads linking to public share URLs
 * without leaking URLs to any third-party QR image service.
 */

// GF(256) exp/log tables with primitive polynomial 0x11D (x^8 + x^4 + x^3 + x^2 + 1)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j += 1) {
      rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
    }
    rem[ecCount - 1] = gfMul(gen[ecCount], factor);
  }
  return rem;
}

// ISO/IEC 18004 ECC Level L specs for Versions 1–8
const VERSION_SPECS = [
  null,
  { version: 1, size: 21, totalData: 19, blocks: 1, ecPerBlock: 7, align: [] },
  { version: 2, size: 25, totalData: 34, blocks: 1, ecPerBlock: 10, align: [6, 18] },
  { version: 3, size: 29, totalData: 55, blocks: 1, ecPerBlock: 15, align: [6, 22] },
  { version: 4, size: 33, totalData: 80, blocks: 1, ecPerBlock: 20, align: [6, 26] },
  { version: 5, size: 37, totalData: 108, blocks: 1, ecPerBlock: 26, align: [6, 30] },
  { version: 6, size: 41, totalData: 136, blocks: 2, ecPerBlock: 18, align: [6, 34] },
  { version: 7, size: 45, totalData: 156, blocks: 2, ecPerBlock: 20, align: [6, 22, 38], versionInfo: 0x07c94 },
  { version: 8, size: 49, totalData: 194, blocks: 2, ecPerBlock: 24, align: [6, 24, 42], versionInfo: 0x085bc }
];

function computeFormatBitsL(maskId) {
  const data = (0b01 << 3) | (maskId & 0x7); // ECC-L = 01
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function encodeUtf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(str));
  }
  const bytes = [];
  for (let i = 0; i < str.length; i += 1) {
    bytes.push(str.charCodeAt(i) & 0xff);
  }
  return bytes;
}

function buildCodewords(bytes, spec) {
  const bitBuf = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bitBuf.push((val >> i) & 1);
    }
  };

  // Mode indicator: 0100 (Byte), Char count: 8 bits (Versions 1-9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  const capacityBits = spec.totalData * 8;
  const termLen = Math.min(4, capacityBits - bitBuf.length);
  pushBits(0, termLen);
  while (bitBuf.length % 8 !== 0) {
    bitBuf.push(0);
  }

  const dataBytes = [];
  for (let i = 0; i < bitBuf.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) {
      byte = (byte << 1) | bitBuf[i + b];
    }
    dataBytes.push(byte);
  }

  // Pad with alternating 0xEC, 0x11
  let padToggle = 0;
  while (dataBytes.length < spec.totalData) {
    dataBytes.push(padToggle % 2 === 0 ? 0xec : 0x11);
    padToggle += 1;
  }

  // Split into RS blocks & interleave
  const blockLen = spec.totalData / spec.blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const chunk = dataBytes.slice(b * blockLen, (b + 1) * blockLen);
    dataBlocks.push(chunk);
    ecBlocks.push(rsComputeEcc(chunk, spec.ecPerBlock));
  }

  const finalCodewords = [];
  for (let i = 0; i < blockLen; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      finalCodewords.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      finalCodewords.push(ecBlocks[b][i]);
    }
  }
  return finalCodewords;
}

function drawFinder(modules, isFunc, top, left) {
  const size = modules.length;
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const r = top + dr;
      const c = left + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      modules[r][c] = inOuter && (isBorder || isCenter) ? 1 : 0;
      isFunc[r][c] = true;
    }
  }
}

function drawAlignment(modules, isFunc, centerR, centerC) {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const r = centerR + dr;
      const c = centerC + dc;
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      modules[r][c] = dist === 0 || dist === 2 ? 1 : 0;
      isFunc[r][c] = true;
    }
  }
}

function drawFormatBits(modules, isFunc, maskId) {
  const size = modules.length;
  const bits = computeFormatBitsL(maskId);

  for (let i = 0; i <= 5; i += 1) {
    modules[8][i] = (bits >> (14 - i)) & 1;
    isFunc[8][i] = true;
  }
  modules[8][7] = (bits >> 8) & 1;
  isFunc[8][7] = true;
  modules[8][8] = (bits >> 7) & 1;
  isFunc[8][8] = true;
  modules[7][8] = (bits >> 6) & 1;
  isFunc[7][8] = true;
  for (let i = 9; i < 15; i += 1) {
    modules[14 - i][8] = (bits >> (14 - i)) & 1;
    isFunc[14 - i][8] = true;
  }

  for (let i = 0; i < 8; i += 1) {
    modules[8][size - 1 - i] = (bits >> i) & 1;
    isFunc[8][size - 1 - i] = true;
  }
  for (let i = 8; i < 15; i += 1) {
    modules[size - 15 + i][8] = (bits >> i) & 1;
    isFunc[size - 15 + i][8] = true;
  }
  // Dark module
  modules[size - 8][8] = 1;
  isFunc[size - 8][8] = true;
}

function drawVersionInfo(modules, isFunc, versionInfo) {
  if (!versionInfo) return;
  const size = modules.length;
  for (let i = 0; i < 18; i += 1) {
    const bit = (versionInfo >> i) & 1;
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    modules[a][b] = bit;
    isFunc[a][b] = true;
    modules[b][a] = bit;
    isFunc[b][a] = true;
  }
}

function maskCondition(maskId, r, c) {
  switch (maskId) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function penaltyScore(modules) {
  const size = modules.length;
  let penalty = 0;

  // Rule 1: adjacent runs >= 5
  for (let r = 0; r < size; r += 1) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c += 1) {
      if (modules[r][c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c += 1) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r += 1) {
      if (modules[r][c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 same-color blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  // Rule 4: dark/light balance
  let dark = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c] === 1) dark += 1;
    }
  }
  const pct = (dark * 100) / (size * size);
  penalty += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return penalty;
}

/**
 * Encodes a UTF-8 string into a square binary QR matrix (0 = light, 1 = dark).
 * Returns `null` if input is empty or exceeds Version 8 Byte-mode capacity (192 bytes).
 */
export function encodeQrMatrix(text) {
  if (!text || typeof text !== 'string') return null;
  const bytes = encodeUtf8Bytes(text);
  if (bytes.length === 0) return null;

  let spec = null;
  for (let v = 1; v < VERSION_SPECS.length; v += 1) {
    if (bytes.length <= VERSION_SPECS[v].totalData - 2) {
      spec = VERSION_SPECS[v];
      break;
    }
  }
  if (!spec) return null;

  const size = spec.size;
  const baseModules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

  // Finder patterns (TL, TR, BL)
  drawFinder(baseModules, isFunc, 0, 0);
  drawFinder(baseModules, isFunc, 0, size - 7);
  drawFinder(baseModules, isFunc, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    const bit = i % 2 === 0 ? 1 : 0;
    baseModules[6][i] = bit;
    isFunc[6][i] = true;
    baseModules[i][6] = bit;
    isFunc[i][6] = true;
  }

  // Alignment patterns (skip corners overlapping finders)
  for (const r of spec.align) {
    for (const c of spec.align) {
      const nearTL = r <= 8 && c <= 8;
      const nearTR = r <= 8 && c >= size - 9;
      const nearBL = r >= size - 9 && c <= 8;
      if (nearTL || nearTR || nearBL) continue;
      drawAlignment(baseModules, isFunc, r, c);
    }
  }

  // Reserve format & version areas before placing data bits
  drawFormatBits(baseModules, isFunc, 0);
  drawVersionInfo(baseModules, isFunc, spec.versionInfo);

  // Place interleaved codewords in upward/downward 2-col zigzag
  const codewords = buildCodewords(bytes, spec);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // Skip vertical timing column
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = right - dx;
        if (isFunc[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
          bitIdx += 1;
        }
        baseModules[r][c] = bit;
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and pick the lowest-penalty pattern
  let bestMatrix = null;
  let bestScore = Infinity;

  for (let maskId = 0; maskId < 8; maskId += 1) {
    const candidate = baseModules.map((row, r) => {
      const copy = new Uint8Array(row);
      for (let c = 0; c < size; c += 1) {
        if (!isFunc[r][c] && maskCondition(maskId, r, c)) {
          copy[c] ^= 1;
        }
      }
      return copy;
    });
    drawFormatBits(candidate, isFunc, maskId);
    const score = penaltyScore(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestMatrix = candidate;
    }
  }

  return bestMatrix;
}

/**
 * Builds compact SVG path + viewBox data for inline React <svg> rendering.
 * Quiet zone defaults to 2 modules around the matrix.
 */
export function buildQrSvgData(text, quietZone = 2) {
  const matrix = encodeQrMatrix(text);
  if (!matrix) return null;
  const size = matrix.length;
  const viewBoxSize = size + quietZone * 2;
  const segments = [];

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (matrix[r][c] === 1) {
        segments.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
      }
    }
  }

  return {
    size,
    viewBoxSize,
    viewBox: `0 0 ${viewBoxSize} ${viewBoxSize}`,
    pathD: segments.join('')
  };
}
