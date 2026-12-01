import { promisify } from "node:util";
import zlib from "node:zlib";

/**
 * Minimaler, misstrauischer ZIP-Leser für Importe.
 *
 * Gelesen wird nur das zentrale Verzeichnis; entpackt wird ausschließlich, was
 * der Aufrufer anfordert, mit zlib und harter Ausgabegrenze (`maxOutputLength`).
 * Angaben zur entpackten Größe im Archiv werden nie vertraut (Schutz vor
 * Zip-Bomben). ZIP64, Verschlüsselung und andere Verfahren als „stored“ und
 * „deflate“ werden abgelehnt.
 */

export class ZipFormatError extends Error {
  constructor(message = "Die Datei ist kein gültiges ZIP-Archiv.") {
    super(message);
    this.name = "ZipFormatError";
  }
}

export class ZipLimitError extends Error {
  constructor(message = "Das Archiv ist zu groß oder enthält eine zu große Datei.") {
    super(message);
    this.name = "ZipLimitError";
  }
}

export interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  dataStart: number;
}

const inflateRaw = promisify(zlib.inflateRaw) as (buf: Buffer, options: zlib.ZlibOptions & { maxOutputLength?: number }) => Promise<Buffer>;

/** Liest das zentrale Verzeichnis. Wirft bei Formfehlern oder zu vielen Einträgen. */
export function listZipEntries(buf: Buffer, maxEntries = 5000): ZipEntry[] {
  // End of central directory: mindestens 22 Byte, Kommentar höchstens 65535.
  const searchFrom = Math.max(0, buf.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = buf.length - 22; i >= searchFrom; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipFormatError();
  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdOffset === 0xffffffff) throw new ZipFormatError("ZIP64-Archive werden nicht unterstützt.");
  if (total > maxEntries) throw new ZipLimitError("Das Archiv enthält zu viele Dateien.");
  if (cdOffset + cdSize > buf.length) throw new ZipFormatError();

  const entries: ZipEntry[] = [];
  let p = cdOffset;
  for (let n = 0; n < total; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ZipFormatError();
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const nameLength = buf.readUInt16LE(p + 28);
    const extraLength = buf.readUInt16LE(p + 30);
    const commentLength = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLength).toString("utf8");
    p += 46 + nameLength + extraLength + commentLength;
    if (flags & 0x1) throw new ZipFormatError("Verschlüsselte Archive werden nicht unterstützt.");
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) throw new ZipFormatError();
    const dataStart = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
    if (dataStart + compressedSize > buf.length) throw new ZipFormatError();
    entries.push({ name, method, compressedSize, dataStart });
  }
  return entries;
}

/** Entpackt einen Eintrag; die tatsächliche Ausgabe darf `limit` Byte nicht überschreiten. */
export async function readZipEntry(buf: Buffer, entry: ZipEntry, limit: number): Promise<Buffer> {
  const raw = buf.subarray(entry.dataStart, entry.dataStart + entry.compressedSize);
  if (entry.method === 0) {
    if (raw.length > limit) throw new ZipLimitError();
    return Buffer.from(raw);
  }
  if (entry.method !== 8) throw new ZipFormatError("Nicht unterstütztes Kompressionsverfahren im Archiv.");
  try {
    return await inflateRaw(raw, { maxOutputLength: Math.max(1, limit) });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") throw new ZipLimitError();
    throw new ZipFormatError("Das Archiv ist beschädigt.");
  }
}
