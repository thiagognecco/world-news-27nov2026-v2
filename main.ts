/**
 * Copies the bundled poster for Friday 27 November 2026 to
 * MAKEFUN_OUTPUT_DIR/entry.png, or to /output/entry.png when that
 * variable is unset. The poster names the date and reports
 * New Zealand's hung parliament (coalition 65 of 130 seats), missiles in
 * Kyiv that wounded 7 people and an unfinished EUR 45bn EU loan, tanker
 * attacks in the Strait of Hormuz, a disputed death toll in Taiz, and a
 * migrant boat rescued off El Hierro. The program never uses the network.
 * Two runs write the same bytes.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const source = join(here, "entry.png");
const target = join(outputDir, "entry.png");
const maxBytes = 1048576;

if (!existsSync(source)) {
  throw new Error(`Missing news image: ${source}`);
}

const info = statSync(source);
if (!info.isFile() || info.size <= 0 || info.size > maxBytes) {
  throw new Error(
    `entry.png must be a non-empty PNG or JPEG of at most ${maxBytes} bytes (got ${info.size}).`,
  );
}

const bytes = readFileSync(source);
const png =
  bytes.length >= 8 &&
  bytes[0] === 0x89 &&
  bytes[1] === 0x50 &&
  bytes[2] === 0x4e &&
  bytes[3] === 0x47 &&
  bytes[4] === 0x0d &&
  bytes[5] === 0x0a &&
  bytes[6] === 0x1a &&
  bytes[7] === 0x0a;
const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

if (!png && !jpeg) {
  throw new Error(`Refusing to copy ${source}: file is not a PNG or JPEG.`);
}

const maxEdge = 1024;
const size = png ? pngSize(bytes) : jpegSize(bytes);
if (size.width <= 0 || size.height <= 0 || size.width > maxEdge || size.height > maxEdge) {
  throw new Error(
    `entry.png must be at most ${maxEdge}x${maxEdge} pixels (got ${size.width}x${size.height}).`,
  );
}

mkdirSync(outputDir, { recursive: true });
copyFileSync(source, target);

const copied = statSync(target);
if (copied.size !== bytes.length) {
  throw new Error(`Copied file size ${copied.size} does not match source size ${bytes.length}.`);
}

function pngSize(buf: Buffer): { width: number; height: number } {
  if (buf.toString("ascii", 12, 16) !== "IHDR" || buf.length < 24) {
    throw new Error("PNG is missing an IHDR chunk.");
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function jpegSize(buf: Buffer): { width: number; height: number } {
  let i = 2;
  while (i + 8 < buf.length) {
    if (buf[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = buf[i + 1];
    const standalone = marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd9);
    if (standalone) {
      i += 2;
      continue;
    }
    if (i + 4 > buf.length) {
      break;
    }
    const segmentLength = buf.readUInt16BE(i + 2);
    const startOfFrame =
      marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3;
    if (startOfFrame) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    if (marker === 0xda) {
      break;
    }
    i += 2 + segmentLength;
  }
  throw new Error("JPEG is missing a start-of-frame segment, so its size cannot be checked.");
}
