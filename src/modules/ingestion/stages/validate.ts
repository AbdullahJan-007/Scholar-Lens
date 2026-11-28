import { sha256Hex } from "@/shared/hash";

export type ValidationFailureCode = "FAILED_VALIDATION" | "FAILED_MALWARE";

export interface PdfValidationResult {
  valid: boolean;
  sha256: string;
  sizeBytes: number;
  failureCode?: ValidationFailureCode;
  failureReason?: string;
}

const PDF_MAGIC = Buffer.from("%PDF-", "ascii");
const EICAR_SIGNATURE =
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export interface ValidatePdfOptions {
  maxSizeBytes?: number;
  expectedSha256?: string;
}

/**
 * SEC-05: Strict PDF binary validation prior to any parsing.
 * Checks size, %PDF- magic bytes, SHA-256 integrity, PDF encryption markers,
 * and standard malware signatures (supplemented by ClamAV in worker).
 */
export function validatePdfBuffer(
  buffer: Buffer,
  options: ValidatePdfOptions = {},
): PdfValidationResult {
  const maxSizeBytes = options.maxSizeBytes ?? 52_428_800; // 50 MB
  const sizeBytes = buffer.length;
  const sha256 = sha256Hex(buffer);

  if (sizeBytes === 0) {
    return {
      valid: false,
      sha256,
      sizeBytes,
      failureCode: "FAILED_VALIDATION",
      failureReason: "Uploaded file is empty.",
    };
  }

  if (sizeBytes > maxSizeBytes) {
    return {
      valid: false,
      sha256,
      sizeBytes,
      failureCode: "FAILED_VALIDATION",
      failureReason: `PDF exceeds maximum allowed size (${Math.round(maxSizeBytes / (1024 * 1024))} MB).`,
    };
  }

  // Magic byte check: %PDF- must appear within first 1024 bytes per PDF spec
  const headerSlice = buffer.subarray(0, Math.min(buffer.length, 1024));
  if (headerSlice.indexOf(PDF_MAGIC) === -1) {
    return {
      valid: false,
      sha256,
      sizeBytes,
      failureCode: "FAILED_VALIDATION",
      failureReason: "Invalid file signature: missing %PDF- header.",
    };
  }

  if (options.expectedSha256 && sha256 !== options.expectedSha256.toLowerCase()) {
    return {
      valid: false,
      sha256,
      sizeBytes,
      failureCode: "FAILED_VALIDATION",
      failureReason: "SHA-256 checksum mismatch between upload declaration and stored bytes.",
    };
  }

  const latinText = buffer.toString("latin1");

  // Malware test signature check (ClamAV scans full stream in production worker)
  if (latinText.includes(EICAR_SIGNATURE)) {
    return {
      valid: false,
      sha256,
      sizeBytes,
      failureCode: "FAILED_MALWARE",
      failureReason: "Malware signature detected in uploaded file.",
    };
  }

  // Encrypted PDF detection (/Encrypt dictionary entry)
  if (/\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(latinText)) {
    return {
      valid: false,
      sha256,
      sizeBytes,
      failureCode: "FAILED_VALIDATION",
      failureReason:
        "PDF is password-protected or encrypted. Please upload an unencrypted manuscript.",
    };
  }

  return { valid: true, sha256, sizeBytes };
}
