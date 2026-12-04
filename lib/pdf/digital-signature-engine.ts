'use client';

import { PDFDocument, PDFDict, PDFName, PDFNumber, PDFString, PDFArray, PDFHexString } from 'pdf-lib';

export interface DigitalCertInfo {
  subjectCn: string;
  subjectOrg: string;
  subjectEmail: string;
  issuerCn: string;
  issuerOrg: string;
  serialNumber: string;
  validFrom: string;
  validTo: string;
  isExpired: boolean;
  sha256Fingerprint: string;
}

export interface DetectedPdfSignature {
  signerName: string;
  reason: string;
  location: string;
  signingTime: string;
  subFilter: string;
  hasByteRange: boolean;
}

export interface PdfVisibleSignaturePlacement {
  enabled: boolean;
  /** 1-indexed page number */
  pageNumber: number;
  /** Center X ratio 0..1 */
  xRatio: number;
  /** Center Y ratio 0..1 (from top) */
  yRatio: number;
  /** Width ratio 0.12..0.55 */
  widthRatio: number;
  reason: string;
  location: string;
}

export interface UsbTokenBridgeStatus {
  connected: boolean;
  protocol: 'vgca-ws' | 'local-rest' | 'none';
  endpoint: string;
  message: string;
  certificates: Array<{
    serialNumber: string;
    subjectCn: string;
    issuerCn: string;
    validTo?: string;
  }>;
}

export interface WebUsbDeviceSummary {
  productName: string;
  manufacturerName: string;
  vendorId: string;
  productId: string;
}

const LOCALHOST_PROTOCOL_RE = /^(https?|wss?):\/\/(127\.0\.0\.1|localhost)(:\d{2,5})(\/.*)?$/i;

export function isStrictLocalhostBridgeUrl(url: string): boolean {
  return LOCALHOST_PROTOCOL_RE.test(url.trim());
}

function formatPdfDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const mo = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const h = pad(date.getHours());
  const mi = pad(date.getMinutes());
  const s = pad(date.getSeconds());
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absOff = Math.abs(offsetMin);
  const oh = pad(Math.floor(absOff / 60));
  const om = pad(absOff % 60);
  return `D:${y}${mo}${d}${h}${mi}${s}${sign}${oh}'${om}'`;
}

function formatVietnameseTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function binaryStringToUint8Array(bin: string): Uint8Array {
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    arr[i] = bin.charCodeAt(i) & 0xff;
  }
  return arr;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const bin = atob(clean);
  return binaryStringToUint8Array(bin);
}

function decodeAttrValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  try {
    // Handle UTF-8 bytes encoded as Latin-1 by ASN.1 in node-forge
    return decodeURIComponent(escape(raw));
  } catch {
    return raw;
  }
}

/**
 * Parses a PKCS#12 (.p12 / .pfx) certificate bundle 100% locally in browser memory.
 * Never transmits keys or passwords over the network.
 */
export async function parsePkcs12Certificate(
  p12Buffer: ArrayBuffer,
  password: string
): Promise<{
  certInfo: DigitalCertInfo;
  certChain: unknown[];
  privateKey: unknown;
}> {
  const forgeMod = await import('node-forge');
  const forge = (forgeMod.default || forgeMod) as typeof import('node-forge');

  const uint8 = new Uint8Array(p12Buffer);
  let derStr = '';
  for (let i = 0; i < uint8.length; i++) {
    derStr += String.fromCharCode(uint8[i]);
  }

  let p12Asn1;
  try {
    p12Asn1 = forge.asn1.fromDer(derStr, false);
  } catch {
    throw new Error('Tệp chứng thư số .p12/.pfx không đúng định dạng ASN.1 DER.');
  }

  let p12;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, password);
  } catch {
    throw new Error('Mật khẩu (PIN) mở khóa chứng thư số .p12/.pfx không chính xác.');
  }

  const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[
    forge.pki.oids.pkcs8ShroudedKeyBag
  ] ||
    p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] || [];

  const certBags =
    p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];

  const privateKey = keyBags.find((b) => b.key)?.key;
  const certs = certBags.map((b) => b.cert).filter((c): c is NonNullable<typeof c> => Boolean(c));

  if (!privateKey || certs.length === 0) {
    throw new Error('Không tìm thấy khóa bí mật hoặc chứng thư X.509 hợp lệ trong tệp .p12/.pfx.');
  }

  // Pick leaf certificate (non-CA or first cert)
  const leafCert =
    certs.find((c) => {
      const bc = c.getExtension('basicConstraints') as { cA?: boolean } | null;
      return !bc?.cA;
    }) || certs[0];

  const getField = (
    attrs: Array<{ shortName?: string; name?: string; value?: unknown }>,
    names: string[]
  ): string => {
    for (const n of names) {
      const found = attrs.find((a) => a.shortName === n || a.name === n);
      if (found?.value) return decodeAttrValue(found.value);
    }
    return '';
  };

  const subjectCn = getField(leafCert.subject.attributes, ['CN', 'commonName']) || 'Chủ thể chứng thư';
  const subjectOrg = getField(leafCert.subject.attributes, ['O', 'organizationName', 'OU']);
  const subjectEmail = getField(leafCert.subject.attributes, ['E', 'emailAddress']);
  const issuerCn = getField(leafCert.issuer.attributes, ['CN', 'commonName']) || 'CA';
  const issuerOrg = getField(leafCert.issuer.attributes, ['O', 'organizationName']);

  const certDer = forge.asn1.toDer(forge.pki.certificateToAsn1(leafCert)).getBytes();
  const md = forge.md.sha256.create();
  md.update(certDer);
  const sha256Fingerprint = md
    .digest()
    .toHex()
    .toUpperCase()
    .match(/.{1,2}/g)
    ?.join(':') || '';

  const validFrom = leafCert.validity.notBefore.toISOString();
  const validTo = leafCert.validity.notAfter.toISOString();
  const isExpired = Date.now() > leafCert.validity.notAfter.getTime();

  return {
    certInfo: {
      subjectCn,
      subjectOrg,
      subjectEmail,
      issuerCn,
      issuerOrg,
      serialNumber: (leafCert.serialNumber || '').toUpperCase(),
      validFrom,
      validTo,
      isExpired,
      sha256Fingerprint,
    },
    certChain: [leafCert, ...certs.filter((c) => c !== leafCert)],
    privateKey,
  };
}

/**
 * Generates a crisp Vietnam-standard visible digital signature stamp PNG for PDF placement.
 */
export async function renderDigitalSignatureBoxPng(params: {
  signerName: string;
  organization?: string;
  issuer?: string;
  serialNumber?: string;
  reason?: string;
  location?: string;
  signedAt?: Date;
  accentColor?: string;
}): Promise<{ pngBytes: Uint8Array; dataUrl: string; width: number; height: number }> {
  const width = 680;
  const height = 220;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không khởi tạo được Canvas để vẽ khung chữ ký số.');

  const accent = params.accentColor || '#15803d';
  const signedDateStr = formatVietnameseTimestamp(params.signedAt || new Date());

  // Semi-transparent white card with crisp double border
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fillRect(4, 4, width - 8, height - 8);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, width - 12, height - 12);

  ctx.strokeStyle = 'rgba(21, 128, 61, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  // Subtle verified emblem watermark on right
  ctx.save();
  ctx.translate(width - 92, height / 2);
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(21, 128, 61, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(21, 128, 61, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Checkmark inside emblem
  ctx.beginPath();
  ctx.moveTo(-24, 2);
  ctx.lineTo(-6, 20);
  ctx.lineTo(28, -18);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // Header badge text
  ctx.fillStyle = accent;
  ctx.font = 'bold 20px "Be Vietnam Pro", Arial, sans-serif';
  ctx.fillText('SIGNATURE VALID — ĐÃ KÝ SỐ', 26, 44);

  // Signer details
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 21px "Be Vietnam Pro", Arial, sans-serif';
  const clippedSigner =
    params.signerName.length > 36 ? `${params.signerName.slice(0, 35)}…` : params.signerName;
  ctx.fillText(`Ký bởi: ${clippedSigner}`, 26, 80);

  ctx.fillStyle = '#334155';
  ctx.font = '16px "Be Vietnam Pro", Arial, sans-serif';
  let y = 108;
  if (params.organization) {
    const orgClip =
      params.organization.length > 44
        ? `${params.organization.slice(0, 43)}…`
        : params.organization;
    ctx.fillText(`Đơn vị: ${orgClip}`, 26, y);
    y += 24;
  }
  ctx.fillText(`Ngày ký: ${signedDateStr}`, 26, y);
  y += 24;
  if (params.issuer) {
    const caClip = params.issuer.length > 44 ? `${params.issuer.slice(0, 43)}…` : params.issuer;
    ctx.fillText(`CA cấp phát: ${caClip}`, 26, y);
    y += 24;
  }
  if (params.reason) {
    const rClip = params.reason.length > 44 ? `${params.reason.slice(0, 43)}…` : params.reason;
    ctx.fillText(`Lý do: ${rClip}`, 26, y);
  } else if (params.serialNumber) {
    ctx.fillStyle = '#64748b';
    ctx.font = '14px "JetBrains Mono", monospace';
    ctx.fillText(`Serial: ${params.serialNumber.slice(0, 32)}`, 26, y);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const pngBytes = base64ToUint8Array(dataUrl);
  return { pngBytes, dataUrl, width, height };
}

const SIGNATURE_PLACEHOLDER_HEX_LEN = 16384; // 8 KB DER signature budget (supports multi-cert chains)
const BYTERANGE_PLACEHOLDER = '0000000000';

/**
 * Cryptographically signs a PDF with a PKCS#12 (.p12/.pfx) certificate completely client-side:
 * 1) Optionally draws the visible digital signature box on the target page.
 * 2) Embeds an Adobe.PPKLite / adbe.pkcs7.detached signature dictionary + AcroForm Widget + ByteRange.
 * 3) Computes detached CMS PKCS#7 SHA-256 signature with full certificate chain and patches ByteRange/Contents.
 */
export async function signPdfWithPkcs12(
  pdfBytes: Uint8Array,
  p12Buffer: ArrayBuffer,
  password: string,
  placement: PdfVisibleSignaturePlacement,
  originalFilename = 'document.pdf'
): Promise<{
  blob: Blob;
  filename: string;
  certInfo: DigitalCertInfo;
  signedAt: string;
}> {
  const { certInfo, certChain, privateKey } = await parsePkcs12Certificate(p12Buffer, password);
  const signedDate = new Date();
  const forgeMod = await import('node-forge');
  const forge = (forgeMod.default || forgeMod) as typeof import('node-forge');

  // Step 1: Load PDF with pdf-lib and embed visible stamp + AcroForm signature widget placeholder
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  if (pages.length === 0) {
    throw new Error('Tệp PDF không có trang nào để ký số.');
  }
  const targetIdx = Math.max(0, Math.min(pages.length - 1, placement.pageNumber - 1));
  const targetPage = pages[targetIdx];
  const { width: pageW, height: pageH } = targetPage.getSize();

  let rect: [number, number, number, number] = [0, 0, 0, 0];

  if (placement.enabled) {
    const stamp = await renderDigitalSignatureBoxPng({
      signerName: certInfo.subjectCn,
      organization: certInfo.subjectOrg,
      issuer: certInfo.issuerCn,
      serialNumber: certInfo.serialNumber,
      reason: placement.reason,
      location: placement.location,
      signedAt: signedDate,
    });
    const embeddedPng = await pdfDoc.embedPng(stamp.pngBytes);
    const drawW = Math.max(100, Math.min(pageW * 0.65, pageW * placement.widthRatio));
    const drawH = (drawW * stamp.height) / stamp.width;
    const centerX = placement.xRatio * pageW;
    const centerYFromBottom = (1 - placement.yRatio) * pageH;
    const drawX = Math.max(10, Math.min(pageW - drawW - 10, centerX - drawW / 2));
    const drawY = Math.max(10, Math.min(pageH - drawH - 10, centerYFromBottom - drawH / 2));

    targetPage.drawImage(embeddedPng, {
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
      opacity: 0.98,
    });
    rect = [drawX, drawY, drawX + drawW, drawY + drawH];
  }

  // Step 2: Create PDF Signature Dictionary (/Type /Sig) + Widget Annotation with ByteRange & Contents placeholders
  const context = pdfDoc.context;
  const placeholderHex = '0'.repeat(SIGNATURE_PLACEHOLDER_HEX_LEN);

  const byteRangeArray = PDFArray.withContext(context);
  byteRangeArray.push(PDFNumber.of(0));
  byteRangeArray.push(PDFName.of(BYTERANGE_PLACEHOLDER));
  byteRangeArray.push(PDFName.of(BYTERANGE_PLACEHOLDER));
  byteRangeArray.push(PDFName.of(BYTERANGE_PLACEHOLDER));

  const sigDict = context.obj({
    Type: PDFName.of('Sig'),
    Filter: PDFName.of('Adobe.PPKLite'),
    SubFilter: PDFName.of('adbe.pkcs7.detached'),
    ByteRange: byteRangeArray,
    Contents: PDFHexString.of(placeholderHex),
    Name: PDFString.of(certInfo.subjectCn),
    Reason: PDFString.of(placement.reason || 'Ký số xác thực tài liệu điện tử'),
    Location: PDFString.of(placement.location || 'Việt Nam'),
    M: PDFString.of(formatPdfDate(signedDate)),
  });
  const sigDictRef = context.register(sigDict);

  const widgetDict = context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Widget'),
    FT: PDFName.of('Sig'),
    Rect: rect,
    V: sigDictRef,
    T: PDFString.of(`TMDocSig_${Date.now()}`),
    F: PDFNumber.of(4),
    P: targetPage.ref,
  });
  const widgetRef = context.register(widgetDict);

  // Attach widget to target page Annots
  const existingAnnots = targetPage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (existingAnnots) {
    existingAnnots.push(widgetRef);
  } else {
    targetPage.node.set(PDFName.of('Annots'), context.obj([widgetRef]));
  }

  // Attach widget to Catalog AcroForm with SigFlags = 3 (SignaturesExist | AppendOnly)
  const catalog = pdfDoc.catalog;
  const existingAcroForm = catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (existingAcroForm) {
    existingAcroForm.set(PDFName.of('SigFlags'), PDFNumber.of(3));
    const fields = existingAcroForm.lookupMaybe(PDFName.of('Fields'), PDFArray);
    if (fields) {
      fields.push(widgetRef);
    } else {
      existingAcroForm.set(PDFName.of('Fields'), context.obj([widgetRef]));
    }
  } else {
    catalog.set(
      PDFName.of('AcroForm'),
      context.obj({
        SigFlags: PDFNumber.of(3),
        Fields: [widgetRef],
      })
    );
  }

  // Save with useObjectStreams: false so ByteRange & Contents live cleanly as plain PDF bytes
  const preparedBytes = await pdfDoc.save({ useObjectStreams: false });

  // Step 3: Locate ByteRange & Contents byte offsets inside preparedBytes
  const latin1 = new TextDecoder('latin1').decode(preparedBytes);
  const brToken = `/ByteRange [ 0 /${BYTERANGE_PLACEHOLDER} /${BYTERANGE_PLACEHOLDER} /${BYTERANGE_PLACEHOLDER} ]`;
  let brIndex = latin1.indexOf(brToken);
  let brTokenLen = brToken.length;

  if (brIndex < 0) {
    // Fallback regex match in case pdf-lib formats spacing slightly differently
    const brMatch = latin1.match(
      new RegExp(
        `/ByteRange\\s*\\[\\s*0\\s+/${BYTERANGE_PLACEHOLDER}\\s+/${BYTERANGE_PLACEHOLDER}\\s+/${BYTERANGE_PLACEHOLDER}\\s*\\]`
      )
    );
    if (!brMatch || brMatch.index === undefined) {
      throw new Error('Không xác định được vị trí ByteRange để đóng gói chữ ký số PDF.');
    }
    brIndex = brMatch.index;
    brTokenLen = brMatch[0].length;
  }

  const contentsToken = `<${placeholderHex}>`;
  const contentsIndex = latin1.indexOf(contentsToken);
  if (contentsIndex < 0) {
    throw new Error('Không xác định được vùng đệm Contents trong tệp PDF.');
  }

  const range1Start = 0;
  const range1Len = contentsIndex; // excludes '<'
  const range2Start = contentsIndex + contentsToken.length; // right after '>'
  const range2Len = preparedBytes.length - range2Start;

  const actualByteRange = `/ByteRange [ ${range1Start} ${range1Len} ${range2Start} ${range2Len} ]`;
  if (actualByteRange.length > brTokenLen) {
    throw new Error('Chuỗi ByteRange vượt quá dung lượng vùng đệm.');
  }
  const paddedByteRange = actualByteRange.padEnd(brTokenLen, ' ');

  // Write ByteRange into a mutable copy BEFORE hashing
  const finalBytes = new Uint8Array(preparedBytes);
  for (let i = 0; i < paddedByteRange.length; i++) {
    finalBytes[brIndex + i] = paddedByteRange.charCodeAt(i);
  }

  // Step 4: Build exact ByteRange payload and compute detached CMS PKCS#7 signature via node-forge
  const part1 = finalBytes.subarray(range1Start, range1Start + range1Len);
  const part2 = finalBytes.subarray(range2Start, range2Start + range2Len);
  const signedPayload = new Uint8Array(part1.length + part2.length);
  signedPayload.set(part1, 0);
  signedPayload.set(part2, part1.length);

  let payloadBinary = '';
  const step = 0x8000;
  for (let i = 0; i < signedPayload.length; i += step) {
    payloadBinary += String.fromCharCode(...signedPayload.subarray(i, i + step));
  }

  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(payloadBinary);

  const typedCerts = certChain as import('node-forge').pki.Certificate[];
  for (const cert of typedCerts) {
    p7.addCertificate(cert);
  }

  p7.addSigner({
    key: privateKey as import('node-forge').pki.rsa.PrivateKey,
    certificate: typedCerts[0],
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      {
        type: forge.pki.oids.contentType,
        value: forge.pki.oids.data,
      },
      {
        type: forge.pki.oids.messageDigest,
      },
      {
        type: forge.pki.oids.signingTime,
        value: signedDate as unknown as string,
      },
    ],
  });

  p7.sign({ detached: true });

  const derSig = forge.asn1.toDer(p7.toAsn1()).getBytes();
  const sigHex = bytesToHex(binaryStringToUint8Array(derSig));
  if (sigHex.length > SIGNATURE_PLACEHOLDER_HEX_LEN) {
    throw new Error('Chuỗi chứng thư ký số lớn hơn vùng đệm 8 KB được cấp phát.');
  }
  const paddedSigHex = sigHex.padEnd(SIGNATURE_PLACEHOLDER_HEX_LEN, '0');

  // Patch hex signature right inside <...>
  for (let i = 0; i < paddedSigHex.length; i++) {
    finalBytes[contentsIndex + 1 + i] = paddedSigHex.charCodeAt(i);
  }

  const base = originalFilename.replace(/\.pdf$/i, '');
  return {
    blob: new Blob([new Uint8Array(finalBytes)], { type: 'application/pdf' }),
    filename: `${base}-signed.pdf`,
    certInfo,
    signedAt: signedDate.toISOString(),
  };
}

/**
 * Inspects any PDF binary for embedded /Type /Sig digital signature dictionaries.
 */
export function inspectPdfSignatures(pdfBytes: Uint8Array): DetectedPdfSignature[] {
  const text = new TextDecoder('latin1').decode(pdfBytes);
  const results: DetectedPdfSignature[] = [];
  const sigRegex = /\/Type\s*\/Sig\b[\s\S]{0,1800}?>>/g;
  let match: RegExpExecArray | null;

  while ((match = sigRegex.exec(text)) !== null) {
    const block = match[0];
    const extractStr = (key: string): string => {
      const m = block.match(new RegExp(`/${key}\\s*\\(([^)]*)\\)`));
      if (!m) return '';
      return m[1].replace(/\\([()\\])/g, '$1');
    };
    const subFilterMatch = block.match(/\/SubFilter\s*\/([^\s/<>\[\]]+)/);
    const hasByteRange = /\/ByteRange\s*\[/.test(block);
    results.push({
      signerName: extractStr('Name') || 'Chữ ký số PDF',
      reason: extractStr('Reason'),
      location: extractStr('Location'),
      signingTime: extractStr('M'),
      subFilter: subFilterMatch?.[1] || 'adbe.pkcs7.detached',
      hasByteRange,
    });
  }

  return results;
}

/**
 * Probes WebUSB API for plugged-in USB Token / Smartcard devices (Chrome/Edge only).
 */
export async function probeWebUsbTokenHardware(): Promise<{
  supported: boolean;
  devices: WebUsbDeviceSummary[];
}> {
  if (typeof navigator === 'undefined') {
    return { supported: false, devices: [] };
  }
  const navUsb = (navigator as Navigator & {
    usb?: {
      getDevices: () => Promise<Array<{
        productName?: string;
        manufacturerName?: string;
        vendorId: number;
        productId: number;
      }>>;
    };
  }).usb;

  if (!navUsb?.getDevices) {
    return { supported: false, devices: [] };
  }

  try {
    const devs = await navUsb.getDevices();
    return {
      supported: true,
      devices: devs.map((d) => ({
        productName: d.productName || 'USB Smartcard / Token',
        manufacturerName: d.manufacturerName || 'Unknown Vendor',
        vendorId: `0x${d.vendorId.toString(16).padStart(4, '0')}`,
        productId: `0x${d.productId.toString(16).padStart(4, '0')}`,
      })),
    };
  } catch {
    return { supported: true, devices: [] };
  }
}

export async function requestUsbTokenPermission(): Promise<WebUsbDeviceSummary | null> {
  if (typeof navigator === 'undefined') return null;
  const navUsb = (navigator as Navigator & {
    usb?: {
      requestDevice: (opts: { filters: Array<Record<string, unknown>> }) => Promise<{
        productName?: string;
        manufacturerName?: string;
        vendorId: number;
        productId: number;
      }>;
    };
  }).usb;
  if (!navUsb?.requestDevice) {
    throw new Error('Trình duyệt hiện tại không hỗ trợ WebUSB (hãy dùng Chrome hoặc Edge).');
  }
  // Standard CCID smartcard interface class (0x0B) + common Vietnam USB Token vendors (SafeNet/Aladdin, Gemalto, Feitian, ACS)
  try {
    const dev = await navUsb.requestDevice({
      filters: [
        { classCode: 0x0b },
        { vendorId: 0x0529 }, // Aladdin / SafeNet eToken (VNPT-CA, Viettel-CA, FPT-CA)
        { vendorId: 0x08e6 }, // Gemalto
        { vendorId: 0x096e }, // Feitian (BKAV-CA, NewCA, FastCA)
        { vendorId: 0x072f }, // ACS SmartCard
      ],
    });
    return {
      productName: dev.productName || 'USB Token PKCS#11',
      manufacturerName: dev.manufacturerName || 'Smartcard Vendor',
      vendorId: `0x${dev.vendorId.toString(16).padStart(4, '0')}`,
      productId: `0x${dev.productId.toString(16).padStart(4, '0')}`,
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : '';
    // User closed the browser USB picker without selecting a device
    if (name === 'NotFoundError') {
      return null;
    }
    if (
      name === 'SecurityError' ||
      msg.toLowerCase().includes('permissions policy') ||
      msg.toLowerCase().includes('disallowed')
    ) {
      throw new Error(
        'Tính năng "Quét USB" (WebUSB) bị trình duyệt chặn khi ứng dụng đang chạy trong khung nhúng (iframe Preview). Hãy mở ứng dụng trực tiếp ở tab riêng (HTTPS độc lập) để dùng WebUSB, hoặc bỏ qua nút Quét USB và bấm "Kiểm tra cổng ký" để ký số trực tiếp qua VGCA SignService / Local PKCS#11 Bridge.'
      );
    }
    throw err instanceof Error ? err : new Error('Không thể yêu cầu quyền truy cập USB.');
  }
}

/**
 * Probes a strict-localhost USB Token Signing Bridge (VGCA SignService WS or local PKCS#11 REST agent).
 */
export async function probeLocalUsbTokenBridge(
  endpointUrl: string
): Promise<UsbTokenBridgeStatus> {
  const cleanUrl = endpointUrl.trim();
  if (!isStrictLocalhostBridgeUrl(cleanUrl)) {
    return {
      connected: false,
      protocol: 'none',
      endpoint: cleanUrl,
      message: 'Chỉ cho phép kết nối dịch vụ ký số cục bộ trên localhost / 127.0.0.1 để bảo mật.',
      certificates: [],
    };
  }

  // Case 1: WebSocket VGCA SignService (e.g. wss://127.0.0.1:8987 or ws://127.0.0.1:8987)
  if (/^wss?:\/\//i.test(cleanUrl)) {
    return new Promise<UsbTokenBridgeStatus>((resolve) => {
      let settled = false;
      const done = (status: UsbTokenBridgeStatus) => {
        if (settled) return;
        settled = true;
        resolve(status);
      };
      try {
        const ws = new WebSocket(cleanUrl);
        const timer = window.setTimeout(() => {
          try {
            ws.close();
          } catch {
            // ignore
          }
          done({
            connected: false,
            protocol: 'vgca-ws',
            endpoint: cleanUrl,
            message:
              'Không kết nối được VGCA SignService tại ' +
              cleanUrl +
              '. Hãy đảm bảo phần mềm VGCA SignService đang chạy trên máy tính.',
            certificates: [],
          });
        }, 2500);

        ws.onopen = () => {
          window.clearTimeout(timer);
          try {
            ws.close();
          } catch {
            // ignore
          }
          done({
            connected: true,
            protocol: 'vgca-ws',
            endpoint: cleanUrl,
            message: 'Đã kết nối cổng VGCA SignService (Ban Cơ yếu Chính phủ) sẵn sàng ký USB Token.',
            certificates: [],
          });
        };
        ws.onerror = () => {
          window.clearTimeout(timer);
          done({
            connected: false,
            protocol: 'vgca-ws',
            endpoint: cleanUrl,
            message:
              'Chưa phát hiện VGCA SignService trên cổng ' +
              cleanUrl +
              '. Hãy cài và bật VGCA SignService hoặc dịch vụ PKCS#11 Bridge cục bộ.',
            certificates: [],
          });
        };
      } catch {
        done({
          connected: false,
          protocol: 'vgca-ws',
          endpoint: cleanUrl,
          message: 'Trình duyệt chặn mở WebSocket cục bộ (hãy thử chuyển giữa ws:// và wss://).',
          certificates: [],
        });
      }
    });
  }

  // Case 2: HTTP Local PKCS#11 REST Bridge (e.g. http://127.0.0.1:18585)
  const base = cleanUrl.replace(/\/+$/, '');
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${base}/certificates`, {
      method: 'GET',
      signal: controller.signal,
    });
    window.clearTimeout(timeout);
    if (!res.ok) {
      return {
        connected: false,
        protocol: 'local-rest',
        endpoint: base,
        message: `Dịch vụ ký số cục bộ phản hồi HTTP ${res.status}.`,
        certificates: [],
      };
    }
    const data = (await res.json()) as {
      certificates?: Array<{
        serialNumber?: string;
        subjectCn?: string;
        issuerCn?: string;
        validTo?: string;
      }>;
    };
    const certs = Array.isArray(data.certificates)
      ? data.certificates.map((c) => ({
          serialNumber: String(c.serialNumber || ''),
          subjectCn: String(c.subjectCn || 'USB Token Certificate'),
          issuerCn: String(c.issuerCn || 'CA'),
          validTo: c.validTo ? String(c.validTo) : undefined,
        }))
      : [];
    return {
      connected: true,
      protocol: 'local-rest',
      endpoint: base,
      message: `Đã kết nối Local PKCS#11 Bridge (${certs.length} chứng thư trên USB Token).`,
      certificates: certs,
    };
  } catch {
    window.clearTimeout(timeout);
    return {
      connected: false,
      protocol: 'local-rest',
      endpoint: base,
      message: `Chưa thấy Local PKCS#11 Bridge chạy tại ${base}. Bạn có thể bật phần mềm ký cục bộ hoặc dùng chứng thư .p12/.pfx ngay trên trình duyệt.`,
      certificates: [],
    };
  }
}

/**
 * Signs a PDF via a strict-localhost PKCS#11 REST Bridge (USB Token on user's machine).
 */
export async function signPdfViaLocalUsbTokenBridge(
  endpointUrl: string,
  pdfBytes: Uint8Array,
  placement: PdfVisibleSignaturePlacement,
  certSerial: string,
  originalFilename = 'document.pdf'
): Promise<{ blob: Blob; filename: string }> {
  const cleanUrl = endpointUrl.trim().replace(/\/+$/, '');
  if (!isStrictLocalhostBridgeUrl(cleanUrl)) {
    throw new Error('Địa chỉ Bridge ký số bắt buộc phải là localhost hoặc 127.0.0.1.');
  }

  const pdfBase64 = uint8ArrayToBase64(pdfBytes);

  if (/^wss?:\/\//i.test(cleanUrl)) {
    // VGCA SignService WebSocket signing request
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(cleanUrl);
      const timer = window.setTimeout(() => {
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(new Error('Hết thời gian chờ phản hồi từ VGCA SignService (60s).'));
      }, 60000);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            FileName: originalFilename,
            FileData: pdfBase64,
            Page: placement.pageNumber,
            Reason: placement.reason || 'Ký số tài liệu',
            Location: placement.location || 'Việt Nam',
            xRatio: placement.xRatio,
            yRatio: placement.yRatio,
            widthRatio: placement.widthRatio,
          })
        );
      };

      ws.onmessage = (evt) => {
        window.clearTimeout(timer);
        try {
          const parsed = JSON.parse(String(evt.data || '{}')) as {
            Status?: number;
            SignedFileData?: string;
            pdfBase64?: string;
            Message?: string;
          };
          const outB64 = parsed.SignedFileData || parsed.pdfBase64;
          if (!outB64) {
            reject(new Error(parsed.Message || 'VGCA SignService không trả về dữ liệu PDF đã ký.'));
            return;
          }
          const outBytes = base64ToUint8Array(outB64);
          resolve({
            blob: new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' }),
            filename: originalFilename.replace(/\.pdf$/i, '') + '-usb-signed.pdf',
          });
        } catch {
          reject(new Error('Phản hồi từ VGCA SignService không hợp lệ.'));
        } finally {
          ws.close();
        }
      };

      ws.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Không thể kết nối tới VGCA SignService trên máy cục bộ.'));
      };
    });
  }

  // HTTP Local PKCS#11 Bridge
  const res = await fetch(`${cleanUrl}/sign-pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: originalFilename,
      pdfBase64,
      certSerial,
      page: placement.pageNumber,
      xRatio: placement.xRatio,
      yRatio: placement.yRatio,
      widthRatio: placement.widthRatio,
      reason: placement.reason || 'Ký số xác thực tài liệu',
      location: placement.location || 'Việt Nam',
      visible: placement.enabled,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Cổng ký USB Token cục bộ báo lỗi HTTP ${res.status}.`);
  }

  const data = (await res.json()) as { signedPdfBase64?: string; error?: string };
  if (!data.signedPdfBase64) {
    throw new Error(data.error || 'Dịch vụ ký USB Token không trả về tệp PDF đã ký.');
  }
  const signedBytes = base64ToUint8Array(data.signedPdfBase64);
  return {
    blob: new Blob([new Uint8Array(signedBytes)], { type: 'application/pdf' }),
    filename: originalFilename.replace(/\.pdf$/i, '') + '-usb-signed.pdf',
  };
}
