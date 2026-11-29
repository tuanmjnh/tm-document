'use client';

import { useMemo, useState } from 'react';
import {
  decodeBase64,
  decodeBinary,
  decodeHex,
  decodeJwt,
  decodeUrl,
  encodeBase64,
  encodeBinary,
  encodeHex,
  encodeJwt,
  encodeUrl,
  escapeHtml,
  generateHexKey,
  rot13,
  runHash,
  unescapeHtml,
  type JwtDecoded,
} from '@tuanmjnh/tm-core';
import {
  AlertCircle,
  ArrowLeftRight,
  Binary,
  Code,
  CodeXml,
  Copy,
  Fingerprint,
  Hash,
  Key,
  KeyRound,
  Link2,
  ListOrdered,
  Lock,
  LockOpen,
  Play,
  RefreshCw,
  Unlink,
  Unplug,
} from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { UtilitiesTextPane } from './UtilitiesTextPane';

type EncodeOp =
  | 'base64Encode'
  | 'base64Decode'
  | 'urlEncode'
  | 'urlDecode'
  | 'htmlEscape'
  | 'htmlUnescape'
  | 'hexEncode'
  | 'hexDecode'
  | 'binaryEncode'
  | 'binaryDecode'
  | 'rot13';

type HashAlgo = 'MD5' | 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512';

const ENCODE_OPS: Array<{ id: EncodeOp; icon: typeof Lock }> = [
  { id: 'base64Encode', icon: Lock },
  { id: 'base64Decode', icon: LockOpen },
  { id: 'urlEncode', icon: Link2 },
  { id: 'urlDecode', icon: Unlink },
  { id: 'htmlEscape', icon: CodeXml },
  { id: 'htmlUnescape', icon: Code },
  { id: 'hexEncode', icon: Hash },
  { id: 'hexDecode', icon: Unplug },
  { id: 'binaryEncode', icon: Binary },
  { id: 'binaryDecode', icon: ListOrdered },
  { id: 'rot13', icon: RefreshCw },
];

const HASH_ALGORITHMS: HashAlgo[] = ['MD5', 'SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];

function parseJsonObjectHelper(
  raw: string,
  errNotObject: string,
  errInvalid: string
): { value: Record<string, unknown> | null; error: string } {
  if (!raw.trim()) return { value: null, error: '' };
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { value: null, error: errNotObject };
    }
    return { value: parsed as Record<string, unknown>, error: '' };
  } catch {
    return { value: null, error: errInvalid };
  }
}

export function UtilitiesEncodePanel() {
  const { t } = useI18n();

  const { options: encodeOpts, setOption: setEncodeOpt } = usePageOptions<{
    encodeOp: EncodeOp;
    hashAlgo: HashAlgo;
  }>(
    'util_encode',
    { encodeOp: 'base64Encode', hashAlgo: 'SHA-256' },
    (raw) => {
      const out: Partial<{ encodeOp: EncodeOp; hashAlgo: HashAlgo }> = {};
      if (typeof raw.encodeOp === 'string' && ENCODE_OPS.some((op) => op.id === raw.encodeOp)) {
        out.encodeOp = raw.encodeOp as EncodeOp;
      }
      if (typeof raw.hashAlgo === 'string' && HASH_ALGORITHMS.includes(raw.hashAlgo as HashAlgo)) {
        out.hashAlgo = raw.hashAlgo as HashAlgo;
      }
      return out;
    }
  );
  const encodeOp = encodeOpts.encodeOp;
  const setEncodeOp = (next: EncodeOp) => setEncodeOpt('encodeOp', next);
  const hashAlgo = encodeOpts.hashAlgo;
  const setHashAlgo = (next: HashAlgo) => setEncodeOpt('hashAlgo', next);

  // 1. Live Encode / Decode
  const [encodeInput, setEncodeInput] = useState('');

  const { output: encodeOutput, error: encodeError } = useMemo(() => {
    if (!encodeInput) return { output: '', error: '' };
    try {
      switch (encodeOp) {
        case 'base64Encode':
          return { output: encodeBase64(encodeInput), error: '' };
        case 'base64Decode':
          return { output: decodeBase64(encodeInput), error: '' };
        case 'urlEncode':
          return { output: encodeUrl(encodeInput), error: '' };
        case 'urlDecode':
          return { output: decodeUrl(encodeInput), error: '' };
        case 'htmlEscape':
          return { output: escapeHtml(encodeInput), error: '' };
        case 'htmlUnescape':
          return { output: unescapeHtml(encodeInput), error: '' };
        case 'hexEncode':
          return { output: encodeHex(encodeInput), error: '' };
        case 'hexDecode':
          return { output: decodeHex(encodeInput), error: '' };
        case 'binaryEncode':
          return { output: encodeBinary(encodeInput), error: '' };
        case 'binaryDecode':
          return { output: decodeBinary(encodeInput), error: '' };
        case 'rot13':
          return { output: rot13(encodeInput), error: '' };
        default:
          return { output: '', error: '' };
      }
    } catch (err) {
      return { output: '', error: err instanceof Error ? err.message : String(err) };
    }
  }, [encodeInput, encodeOp]);

  // 2. Hash Generator
  const [hashInput, setHashInput] = useState('');
  const [hashResult, setHashResult] = useState('');
  const [hashLoading, setHashLoading] = useState(false);

  const handleComputeHash = async () => {
    if (!hashInput.trim()) return;
    setHashLoading(true);
    try {
      const digest = await runHash(hashAlgo, hashInput);
      setHashResult(digest);
    } finally {
      setHashLoading(false);
    }
  };

  // 3. JWT Encode / Decode
  const [jwtMode, setJwtMode] = useState<'encode' | 'decode'>('encode');
  const [jwtPayloadJson, setJwtPayloadJson] = useState(
    '{\n  "sub": "1234567890",\n  "name": "Nguyen Van A",\n  "iat": 1735689600\n}'
  );
  const [jwtHeaderJson, setJwtHeaderJson] = useState('');
  const [jwtSecret, setJwtSecret] = useState('');
  const [jwtAlgo, setJwtAlgo] = useState<'HS256' | 'none'>('HS256');
  const [jwtEncoded, setJwtEncoded] = useState('');
  const [jwtEncoding, setJwtEncoding] = useState(false);

  const [jwtInput, setJwtInput] = useState('');
  const [jwtResult, setJwtResult] = useState<JwtDecoded | null>(null);
  const [jwtDecodedAt, setJwtDecodedAt] = useState<number>(0);

  const parsedPayload = useMemo(
    () =>
      parseJsonObjectHelper(
        jwtPayloadJson,
        t.utilities.crypto.jwt.jsonMustBeObject,
        t.utilities.crypto.jwt.jsonInvalid
      ),
    [jwtPayloadJson, t.utilities.crypto.jwt.jsonMustBeObject, t.utilities.crypto.jwt.jsonInvalid]
  );
  const parsedHeader = useMemo(
    () =>
      parseJsonObjectHelper(
        jwtHeaderJson,
        t.utilities.crypto.jwt.jsonMustBeObject,
        t.utilities.crypto.jwt.jsonInvalid
      ),
    [jwtHeaderJson, t.utilities.crypto.jwt.jsonMustBeObject, t.utilities.crypto.jwt.jsonInvalid]
  );

  const handleEncodeJwt = async () => {
    if (!parsedPayload.value || (jwtHeaderJson.trim() && !parsedHeader.value)) return;
    setJwtEncoding(true);
    try {
      const token = await encodeJwt(parsedPayload.value, {
        algorithm: jwtAlgo,
        secret: jwtAlgo === 'HS256' ? jwtSecret : undefined,
        header: parsedHeader.value ?? undefined,
      });
      setJwtEncoded(token);
    } catch (err) {
      setJwtEncoded('');
      toast.error(err instanceof Error ? err.message : t.utilities.copyFailedToast);
    } finally {
      setJwtEncoding(false);
    }
  };

  const handleDecodeJwt = () => {
    setJwtDecodedAt(Date.now());
    setJwtResult(decodeJwt(jwtInput));
  };

  const jwtExpHint = useMemo(() => {
    const exp = jwtResult?.payload?.exp;
    if (typeof exp !== 'number' || jwtDecodedAt === 0) return null;
    const d = new Date(exp * 1000);
    const expired = d.getTime() < jwtDecodedAt;
    return {
      expired,
      text: `${expired ? t.utilities.crypto.jwt.expired : t.utilities.crypto.jwt.validUntil}: ${d.toLocaleString()}`,
    };
  }, [jwtResult, jwtDecodedAt, t.utilities.crypto.jwt.expired, t.utilities.crypto.jwt.validUntil]);

  // 4. Cryptographic Hex Key Generator
  const [keyLength, setKeyLength] = useState(64);
  const [generatedKey, setGeneratedKey] = useState(() => generateHexKey(64));

  const handleChangeKeyLength = (nextLen: number) => {
    setKeyLength(nextLen);
    setGeneratedKey(generateHexKey(nextLen));
  };

  const copyText = async (text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t.utilities.copiedToast);
    } catch {
      toast.error(t.utilities.copyFailedToast);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Live Encode / Decode */}
      <BentoCard
        title={t.utilities.crypto.encodeTitle}
        subtitle={t.utilities.crypto.encodeDesc}
        bodyClassName="space-y-3"
      >
        <div className="flex flex-wrap gap-1.5">
          {ENCODE_OPS.map((op) => {
            const Icon = op.icon;
            const active = encodeOp === op.id;
            return (
              <CompactButton
                key={op.id}
                type="button"
                variant={active ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setEncodeOp(op.id)}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.utilities.crypto.actions[op.id]}</span>
              </CompactButton>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <UtilitiesTextPane
            label={t.utilities.crypto.input}
            value={encodeInput}
            onChange={setEncodeInput}
            placeholder={t.utilities.crypto.inputPlaceholder}
            rows={6}
          />
          <UtilitiesTextPane
            label={t.utilities.crypto.output}
            value={encodeOutput}
            placeholder={t.utilities.crypto.outputPlaceholder}
            rows={6}
            readOnly
            allowDownload
            footer={
              encodeError ? (
                <span className="text-red-600 dark:text-red-400">{encodeError}</span>
              ) : !encodeInput ? (
                <span>{t.utilities.crypto.hintInput}</span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <ArrowLeftRight className="h-3 w-3" />
                  <span>{t.utilities.crypto.actions[encodeOp]}</span>
                </span>
              )
            }
          />
        </div>
      </BentoCard>

      {/* 2. Hash Generator */}
      <BentoCard
        title={t.utilities.crypto.hash.title}
        subtitle={t.utilities.crypto.hash.desc}
        actions={
          <div className="flex items-center gap-1.5">
            <AppSelect
              value={hashAlgo}
              onValueChange={(v) => setHashAlgo(v as HashAlgo)}
              className="w-28"
              aria-label={t.utilities.crypto.jwt.algorithm}
            >
              {HASH_ALGORITHMS.map((algo) => (
                <option key={algo} value={algo}>
                  {algo}
                </option>
              ))}
            </AppSelect>
            <CompactButton
              type="button"
              variant="primary"
              size="md"
              disabled={!hashInput.trim() || hashLoading}
              onClick={handleComputeHash}
            >
              <Fingerprint className="h-3.5 w-3.5" />
              <span>{t.utilities.crypto.hash.generate}</span>
            </CompactButton>
          </div>
        }
        bodyClassName="space-y-3"
      >
        <UtilitiesTextPane
          label={t.utilities.crypto.hash.inputLabel}
          value={hashInput}
          onChange={setHashInput}
          placeholder={t.utilities.crypto.hash.inputPlaceholder}
          rows={3}
        />

        {hashResult ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {hashAlgo}
              </span>
              <CompactButton
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => copyText(hashResult)}
              >
                <Copy className="h-3 w-3" />
                <span>{t.utilities.text.copy}</span>
              </CompactButton>
            </div>
            <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-950/60 p-3 font-mono text-xs break-all select-all text-slate-800 dark:text-slate-100">
              {hashResult}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.utilities.crypto.hash.hint}</p>
        )}
      </BentoCard>

      {/* 3. JWT Encode & Decode */}
      <BentoCard
        title={t.utilities.crypto.jwt.title}
        subtitle={t.utilities.crypto.jwt.desc}
        actions={
          <div className="flex items-center gap-1">
            <CompactButton
              type="button"
              variant={jwtMode === 'encode' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setJwtMode('encode')}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>{t.utilities.crypto.jwt.modeEncode}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant={jwtMode === 'decode' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setJwtMode('decode')}
            >
              <LockOpen className="h-3.5 w-3.5" />
              <span>{t.utilities.crypto.jwt.modeDecode}</span>
            </CompactButton>
          </div>
        }
        bodyClassName="space-y-3"
      >
        {jwtMode === 'encode' ? (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              <TextArea
                label={t.utilities.crypto.jwt.payloadJson}
                value={jwtPayloadJson}
                onChange={(e) => setJwtPayloadJson(e.target.value)}
                placeholder={t.utilities.crypto.jwt.payloadPlaceholder}
                error={parsedPayload.error}
                rows={6}
                maxLength={20_000}
                className="font-mono text-xs"
              />
              <TextArea
                label={t.utilities.crypto.jwt.headerJson}
                value={jwtHeaderJson}
                onChange={(e) => setJwtHeaderJson(e.target.value)}
                placeholder={t.utilities.crypto.jwt.headerPlaceholder}
                error={parsedHeader.error}
                rows={6}
                maxLength={10_000}
                className="font-mono text-xs"
              />
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1 w-32">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
                  {t.utilities.crypto.jwt.algorithm}
                </label>
                <AppSelect
                  value={jwtAlgo}
                  onValueChange={(v) => setJwtAlgo(v as 'HS256' | 'none')}
                  aria-label={t.utilities.crypto.jwt.algorithm}
                >
                  <option value="HS256">HS256</option>
                  <option value="none">none</option>
                </AppSelect>
              </div>

              {jwtAlgo === 'HS256' && (
                <TextInput
                  label={t.utilities.crypto.jwt.secret}
                  type="password"
                  value={jwtSecret}
                  onChange={(e) => setJwtSecret(e.target.value)}
                  placeholder={t.utilities.crypto.jwt.secretPlaceholder}
                  maxLength={512}
                  showCount={false}
                  containerClassName="flex-1 min-w-[200px]"
                />
              )}

              <CompactButton
                type="button"
                variant="primary"
                size="md"
                disabled={
                  !jwtPayloadJson.trim() ||
                  Boolean(parsedPayload.error) ||
                  Boolean(parsedHeader.error) ||
                  (jwtAlgo === 'HS256' && !jwtSecret) ||
                  jwtEncoding
                }
                onClick={handleEncodeJwt}
              >
                <Key className="h-3.5 w-3.5" />
                <span>{t.utilities.crypto.jwt.encode}</span>
              </CompactButton>
            </div>

            {jwtEncoded ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Token
                  </span>
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => copyText(jwtEncoded)}
                  >
                    <Copy className="h-3 w-3" />
                    <span>{t.utilities.text.copy}</span>
                  </CompactButton>
                </div>
                <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-950/60 p-3 font-mono text-xs break-all select-all text-slate-800 dark:text-slate-100">
                  {jwtEncoded}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.utilities.crypto.jwt.encodeHint}
              </p>
            )}
          </>
        ) : (
          <>
            <UtilitiesTextPane
              label={t.utilities.crypto.jwt.inputLabel}
              value={jwtInput}
              onChange={setJwtInput}
              placeholder={t.utilities.crypto.jwt.inputPlaceholder}
              rows={3}
            />
            <div className="flex justify-end">
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                disabled={!jwtInput.trim()}
                onClick={handleDecodeJwt}
              >
                <Play className="h-3.5 w-3.5" />
                <span>{t.utilities.crypto.jwt.decode}</span>
              </CompactButton>
            </div>

            {jwtResult && !jwtResult.valid && (
              <div className="flex items-center gap-2 rounded-md border border-red-300/70 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{t.utilities.crypto.jwt.invalid}</span>
              </div>
            )}

            {jwtResult?.header && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-slate-950/50 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      {t.utilities.crypto.jwt.headerTitle}
                    </span>
                    <CompactButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => copyText(JSON.stringify(jwtResult.header, null, 2))}
                    >
                      <Copy className="h-3 w-3" />
                    </CompactButton>
                  </div>
                  <pre className="overflow-x-auto font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {JSON.stringify(jwtResult.header, null, 2)}
                  </pre>
                </div>

                <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-slate-950/50 p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {t.utilities.crypto.jwt.payloadTitle}
                      </span>
                      {jwtExpHint && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-mono-tabular ${
                            jwtExpHint.expired
                              ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                              : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {jwtExpHint.text}
                        </span>
                      )}
                    </div>
                    <CompactButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => copyText(JSON.stringify(jwtResult.payload, null, 2))}
                    >
                      <Copy className="h-3 w-3" />
                    </CompactButton>
                  </div>
                  <pre className="overflow-x-auto font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {JSON.stringify(jwtResult.payload, null, 2)}
                  </pre>
                </div>
              </div>
            )}

            {jwtResult?.signature && (
              <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-slate-950/50 p-3 space-y-1">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  {t.utilities.crypto.jwt.signatureTitle}
                </span>
                <p className="font-mono text-[11px] break-all text-slate-600 dark:text-slate-300">
                  {jwtResult.signature}
                </p>
              </div>
            )}
          </>
        )}
      </BentoCard>

      {/* 4. Cryptographic Hex Key Generator */}
      <BentoCard
        title={t.utilities.crypto.keyGen.title}
        subtitle={t.utilities.crypto.keyGen.desc}
        actions={
          <CompactButton
            type="button"
            variant="primary"
            size="sm"
            onClick={() => setGeneratedKey(generateHexKey(keyLength))}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>{t.utilities.crypto.keyGen.regenerate}</span>
          </CompactButton>
        }
        bodyClassName="space-y-3"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            {[32, 64, 128].map((len) => (
              <CompactButton
                key={len}
                type="button"
                variant={keyLength === len ? 'primary' : 'secondary'}
                size="xs"
                onClick={() => handleChangeKeyLength(len)}
              >
                {len} {t.utilities.crypto.keyGen.chars}
              </CompactButton>
            ))}
          </div>
          <div className="flex items-center gap-3 flex-1 min-w-[200px]">
            <label className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
              {t.utilities.crypto.keyGen.length}
            </label>
            <input
              type="range"
              min={16}
              max={128}
              step={16}
              value={keyLength}
              onChange={(e) => handleChangeKeyLength(Number(e.target.value))}
              className="flex-1 accent-blue-600"
            />
            <span className="w-20 text-right font-mono-tabular text-xs text-slate-700 dark:text-slate-200">
              {keyLength} {t.utilities.crypto.keyGen.chars}
            </span>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
              {keyLength}-hex key ({keyLength * 4} bits / {keyLength / 2} bytes)
            </span>
            <CompactButton
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => copyText(generatedKey)}
            >
              <Copy className="h-3 w-3" />
              <span>{t.utilities.text.copy}</span>
            </CompactButton>
          </div>
          <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-950/60 p-3 font-mono text-xs break-all select-all text-slate-800 dark:text-slate-100">
            {generatedKey}
          </div>
        </div>
      </BentoCard>
    </div>
  );
}
