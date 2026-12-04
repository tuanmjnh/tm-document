'use client';

import type { ContractCase } from '@/shared/contracts/schema';

export interface TmSecureEnvelope {
  format: 'tm-document-secure-v1';
  kind: 'contract-case';
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  createdAt: string;
  hint?: string;
  salt: string;
  iv: string;
  ciphertext: string;
}

const PBKDF2_ITERATIONS = 150_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Trình duyệt hiện tại không hỗ trợ Web Crypto API (yêu cầu HTTPS hoặc localhost).');
  }
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts a ContractCase JSON payload using AES-256-GCM with a PBKDF2-SHA256 derived key.
 * All cryptographic operations happen 100% client-side.
 */
export async function encryptContractCaseToSecureBlob(
  contractCase: ContractCase,
  password: string,
  hint?: string
): Promise<{ blob: Blob; filename: string }> {
  const cleanPass = password.trim();
  if (cleanPass.length < 6) {
    throw new Error('Mật khẩu bảo mật cần tối thiểu 6 ký tự.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPass, salt, PBKDF2_ITERATIONS);

  const plaintext = new TextEncoder().encode(JSON.stringify(contractCase));
  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext
  );

  const envelope: TmSecureEnvelope = {
    format: 'tm-document-secure-v1',
    kind: 'contract-case',
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    createdAt: new Date().toISOString(),
    hint: hint?.trim() ? hint.trim().slice(0, 120) : undefined,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuf)),
  };

  const safeSlug = (contractCase.meta.contractNumber || contractCase.title || 'hop-dong')
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();

  const blob = new Blob([JSON.stringify(envelope, null, 2)], {
    type: 'application/json',
  });
  return {
    blob,
    filename: `${safeSlug || 'hop-dong'}.tm-secure`,
  };
}

export function inspectSecureEnvelopeHeader(rawText: string): {
  hint?: string;
  createdAt?: string;
  alg: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Tệp không đúng định dạng .tm-secure hợp lệ.');
  }
  const obj = parsed as Partial<TmSecureEnvelope>;
  if (obj.format !== 'tm-document-secure-v1' || !obj.ciphertext || !obj.salt || !obj.iv) {
    throw new Error('Tệp không phải gói bảo mật TM Document (.tm-secure v1).');
  }
  return {
    hint: obj.hint,
    createdAt: obj.createdAt,
    alg: obj.alg || 'AES-256-GCM',
  };
}

/**
 * Decrypts a `.tm-secure` envelope back into a ContractCase object.
 */
export async function decryptSecureEnvelopeToContractCase(
  rawText: string,
  password: string
): Promise<ContractCase> {
  const cleanPass = password.trim();
  if (!cleanPass) {
    throw new Error('Vui lòng nhập mật khẩu để giải mã.');
  }

  let parsed: TmSecureEnvelope;
  try {
    parsed = JSON.parse(rawText) as TmSecureEnvelope;
  } catch {
    throw new Error('Tệp .tm-secure bị lỗi cấu trúc JSON.');
  }

  if (parsed.format !== 'tm-document-secure-v1' || !parsed.salt || !parsed.iv || !parsed.ciphertext) {
    throw new Error('Tệp không phải định dạng bảo mật TM Document (.tm-secure v1).');
  }

  const salt = base64ToBytes(parsed.salt);
  const iv = base64ToBytes(parsed.iv);
  const ciphertext = base64ToBytes(parsed.ciphertext);
  const iterations =
    typeof parsed.iterations === 'number' && parsed.iterations >= 50_000 && parsed.iterations <= 1_000_000
      ? parsed.iterations
      : PBKDF2_ITERATIONS;

  const key = await deriveAesKey(cleanPass, salt, iterations);

  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
  } catch {
    throw new Error('Mật khẩu không chính xác hoặc tệp đã bị thay đổi nội dung.');
  }

  const decodedText = new TextDecoder().decode(decryptedBuf);
  const data = JSON.parse(decodedText) as ContractCase;
  if (!data || typeof data !== 'object' || !data.meta || !data.partyA || !data.partyB) {
    throw new Error('Dữ liệu giải mã không phải hồ sơ hợp đồng hợp lệ.');
  }
  return data;
}
