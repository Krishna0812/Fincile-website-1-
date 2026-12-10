// Upload checks: size limit, extension allowlist, and the file's first bytes must match the extension.
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_FILES_PER_UPLOAD = 10;

const TYPES: Record<string, { mime: string; magic: (b: Uint8Array) => boolean }> = {
  pdf: { mime: "application/pdf", magic: (b) => starts(b, [0x25, 0x50, 0x44, 0x46]) },
  png: { mime: "image/png", magic: (b) => starts(b, [0x89, 0x50, 0x4e, 0x47]) },
  jpg: { mime: "image/jpeg", magic: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  jpeg: { mime: "image/jpeg", magic: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: (b) => starts(b, [0x50, 0x4b, 0x03, 0x04]) },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: (b) => starts(b, [0x50, 0x4b, 0x03, 0x04]) },
  // CSV has no signature: accept text with no NUL bytes in the first 4 KB.
  csv: { mime: "text/csv", magic: (b) => !b.subarray(0, 4096).includes(0) },
};
export const ALLOWED_EXTENSIONS = Object.keys(TYPES);

function starts(b: Uint8Array, sig: number[]): boolean {
  return sig.every((v, i) => b[i] === v);
}

/** Validates one file. Returns its safe name and content type, or an error message. */
export function checkFile(name: string, bytes: Uint8Array): { ok: true; filename: string; contentType: string } | { ok: false; error: string } {
  const filename = name.replace(/[^\w.\- ]+/g, "_").replace(/^\.+/, "").slice(-120) || "file";
  const ext = filename.toLowerCase().split(".").pop() || "";
  const type = TYPES[ext];
  if (!type) return { ok: false, error: `${filename}: only PDF, PNG, JPG, CSV, XLSX and DOCX files are accepted` };
  if (bytes.byteLength === 0) return { ok: false, error: `${filename}: the file is empty` };
  if (bytes.byteLength > MAX_FILE_BYTES) return { ok: false, error: `${filename}: files can be up to 25 MB` };
  if (!type.magic(bytes)) return { ok: false, error: `${filename}: the file content does not match its .${ext} extension` };
  return { ok: true, filename, contentType: type.mime };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
