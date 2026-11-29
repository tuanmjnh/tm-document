'use client';

import { useCallback, useState } from 'react';
import {
  generateApiKey,
  generatePasswordBatch,
  generatePin,
  generateRandomKeyBatch,
  generateToken,
  generateUsernameBatch,
  generateUuid,
  type PasswordOptions,
  type UsernameOptions,
} from '@tuanmjnh/tm-core';
import {
  BadgeCheck,
  Copy,
  Dices,
  Fingerprint,
  Key,
  KeyRound,
  Lock,
  Shield,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';

type RandomType = 'password' | 'username' | 'pin' | 'uuid' | 'token' | 'apiKey' | 'key';

const RANDOM_TYPES: Array<{ id: RandomType; icon: typeof KeyRound }> = [
  { id: 'password', icon: KeyRound },
  { id: 'username', icon: User },
  { id: 'pin', icon: Lock },
  { id: 'uuid', icon: Fingerprint },
  { id: 'token', icon: Shield },
  { id: 'apiKey', icon: BadgeCheck },
  { id: 'key', icon: Key },
];

const USERNAME_STYLES: Array<UsernameOptions['style']> = ['word', 'name', 'handle', 'email-like'];

interface RandomPageOptions extends Record<string, unknown> {
  randomType: RandomType;
  genCount: number;
  hexKeyLength: number;
  pinLength: number;
  apiPrefix: string;
  pwOptions: PasswordOptions;
  usernameStyle: UsernameOptions['style'];
  usernameSuffix: boolean;
}

const DEFAULT_RANDOM_OPTIONS: RandomPageOptions = {
  randomType: 'password',
  genCount: 5,
  hexKeyLength: 64,
  pinLength: 6,
  apiPrefix: 'tm',
  pwOptions: {
    length: 16,
    upper: true,
    lower: true,
    digits: true,
    symbols: true,
    excludeAmbiguous: false,
  },
  usernameStyle: 'handle',
  usernameSuffix: true,
};

function validateRandomOptions(raw: Record<string, unknown>): Partial<RandomPageOptions> {
  const out: Partial<RandomPageOptions> = {};
  if (typeof raw.randomType === 'string' && RANDOM_TYPES.some((r) => r.id === raw.randomType)) {
    out.randomType = raw.randomType as RandomType;
  }
  if (typeof raw.genCount === 'number' && raw.genCount >= 1 && raw.genCount <= 20) {
    out.genCount = Math.round(raw.genCount);
  }
  if (typeof raw.hexKeyLength === 'number' && raw.hexKeyLength >= 8 && raw.hexKeyLength <= 256) {
    out.hexKeyLength = Math.round(raw.hexKeyLength);
  }
  if (typeof raw.pinLength === 'number' && raw.pinLength >= 4 && raw.pinLength <= 12) {
    out.pinLength = Math.round(raw.pinLength);
  }
  if (typeof raw.apiPrefix === 'string') out.apiPrefix = raw.apiPrefix.slice(0, 20);
  if (typeof raw.usernameStyle === 'string' && USERNAME_STYLES.includes(raw.usernameStyle as UsernameOptions['style'])) {
    out.usernameStyle = raw.usernameStyle as UsernameOptions['style'];
  }
  if (typeof raw.usernameSuffix === 'boolean') out.usernameSuffix = raw.usernameSuffix;
  if (typeof raw.pwOptions === 'object' && raw.pwOptions !== null && !Array.isArray(raw.pwOptions)) {
    const p = raw.pwOptions as Record<string, unknown>;
    out.pwOptions = {
      length:
        typeof p.length === 'number' && p.length >= 6 && p.length <= 64
          ? Math.round(p.length)
          : DEFAULT_RANDOM_OPTIONS.pwOptions.length,
      upper: typeof p.upper === 'boolean' ? p.upper : DEFAULT_RANDOM_OPTIONS.pwOptions.upper,
      lower: typeof p.lower === 'boolean' ? p.lower : DEFAULT_RANDOM_OPTIONS.pwOptions.lower,
      digits: typeof p.digits === 'boolean' ? p.digits : DEFAULT_RANDOM_OPTIONS.pwOptions.digits,
      symbols: typeof p.symbols === 'boolean' ? p.symbols : DEFAULT_RANDOM_OPTIONS.pwOptions.symbols,
      excludeAmbiguous:
        typeof p.excludeAmbiguous === 'boolean'
          ? p.excludeAmbiguous
          : DEFAULT_RANDOM_OPTIONS.pwOptions.excludeAmbiguous,
    };
  }
  return out;
}

export function UtilitiesRandomPanel() {
  const { t } = useI18n();
  const { options: rndOpts, setOption: setRndOpt } = usePageOptions<RandomPageOptions>(
    'util_random',
    DEFAULT_RANDOM_OPTIONS,
    validateRandomOptions
  );
  const {
    randomType,
    genCount,
    hexKeyLength,
    pinLength,
    apiPrefix,
    pwOptions,
    usernameStyle,
    usernameSuffix,
  } = rndOpts;
  const setRandomType = (next: RandomType) => setRndOpt('randomType', next);
  const setGenCount = (next: number) => setRndOpt('genCount', next);
  const setHexKeyLength = (next: number) => setRndOpt('hexKeyLength', next);
  const setPinLength = (next: number) => setRndOpt('pinLength', next);
  const setApiPrefix = (next: string) => setRndOpt('apiPrefix', next);
  const setPwOptions = (next: PasswordOptions | ((prev: PasswordOptions) => PasswordOptions)) => {
    const val = typeof next === 'function' ? next(pwOptions) : next;
    setRndOpt('pwOptions', val);
  };
  const setUsernameStyle = (next: UsernameOptions['style']) => setRndOpt('usernameStyle', next);
  const setUsernameSuffix = (next: boolean) => setRndOpt('usernameSuffix', next);

  const [results, setResults] = useState<string[]>(() =>
    generatePasswordBatch(5, {
      length: 16,
      upper: true,
      lower: true,
      digits: true,
      symbols: true,
      excludeAmbiguous: false,
    })
  );

  const runGenerate = useCallback(
    (typeOverride?: RandomType) => {
      const targetType = typeOverride ?? randomType;
      const count = Math.min(Math.max(genCount || 1, 1), 20);
      switch (targetType) {
        case 'password':
          setResults(generatePasswordBatch(count, pwOptions));
          break;
        case 'username':
          setResults(
            generateUsernameBatch(count, {
              style: usernameStyle,
              suffix: usernameSuffix,
            })
          );
          break;
        case 'pin':
          setResults(Array.from({ length: count }, () => generatePin(pinLength)));
          break;
        case 'uuid':
          setResults(Array.from({ length: count }, () => generateUuid()));
          break;
        case 'token':
          setResults(Array.from({ length: count }, () => generateToken(32)));
          break;
        case 'apiKey': {
          const cleanPrefix = apiPrefix.trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'tm';
          setResults(Array.from({ length: count }, () => generateApiKey(cleanPrefix)));
          break;
        }
        case 'key':
          setResults(generateRandomKeyBatch(count, hexKeyLength));
          break;
      }
    },
    [randomType, genCount, pwOptions, usernameStyle, usernameSuffix, pinLength, apiPrefix, hexKeyLength]
  );

  const handleSelectType = (next: RandomType) => {
    setRandomType(next);
    runGenerate(next);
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
      <BentoCard
        title={t.utilities.random.title}
        subtitle={t.utilities.random.subtitle}
        bodyClassName="space-y-4"
      >
        {/* Type switcher */}
        <div className="flex flex-wrap gap-1.5">
          {RANDOM_TYPES.map((item) => {
            const Icon = item.icon;
            const active = randomType === item.id;
            return (
              <CompactButton
                key={item.id}
                type="button"
                variant={active ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => handleSelectType(item.id)}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.utilities.random.types[item.id]}</span>
              </CompactButton>
            );
          })}
        </div>

        {/* Password options */}
        {randomType === 'password' && (
          <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-slate-950/40 p-3.5 space-y-3">
            <div className="flex items-center gap-3">
              <label className="w-24 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                {t.utilities.random.length}
              </label>
              <input
                type="range"
                min={4}
                max={64}
                value={pwOptions.length}
                onChange={(e) =>
                  setPwOptions((prev) => ({ ...prev, length: Number(e.target.value) }))
                }
                className="flex-1 accent-blue-600"
              />
              <span className="w-10 text-right font-mono-tabular text-xs text-slate-800 dark:text-slate-100">
                {pwOptions.length}
              </span>
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-700 dark:text-slate-200">
              {(
                [
                  { key: 'upper', label: t.utilities.random.upper },
                  { key: 'lower', label: t.utilities.random.lower },
                  { key: 'digits', label: t.utilities.random.digits },
                  { key: 'symbols', label: t.utilities.random.symbols },
                  { key: 'excludeAmbiguous', label: t.utilities.random.excludeAmbiguous },
                ] as const
              ).map((opt) => (
                <label key={opt.key} className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={pwOptions[opt.key]}
                    onChange={(e) =>
                      setPwOptions((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 rounded accent-blue-600"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Username options */}
        {randomType === 'username' && (
          <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-slate-950/40 p-3.5 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {USERNAME_STYLES.map((style) => (
                <CompactButton
                  key={style}
                  type="button"
                  variant={usernameStyle === style ? 'primary' : 'secondary'}
                  size="xs"
                  onClick={() => setUsernameStyle(style)}
                >
                  {t.utilities.random.styles[style]}
                </CompactButton>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={usernameSuffix}
                onChange={(e) => setUsernameSuffix(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-blue-600"
              />
              <span>{t.utilities.random.suffix}</span>
            </label>
          </div>
        )}

        {/* PIN options */}
        {randomType === 'pin' && (
          <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-slate-950/40 p-3.5">
            <div className="flex items-center gap-3">
              <label className="w-24 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                {t.utilities.random.length}
              </label>
              <input
                type="range"
                min={4}
                max={12}
                value={pinLength}
                onChange={(e) => setPinLength(Number(e.target.value))}
                className="flex-1 accent-blue-600"
              />
              <span className="w-10 text-right font-mono-tabular text-xs text-slate-800 dark:text-slate-100">
                {pinLength}
              </span>
            </div>
          </div>
        )}

        {/* API Key options */}
        {randomType === 'apiKey' && (
          <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-slate-950/40 p-3.5">
            <TextInput
              label={t.utilities.random.prefix}
              value={apiPrefix}
              onChange={(e) => setApiPrefix(e.target.value)}
              maxLength={24}
              containerClassName="max-w-xs"
            />
          </div>
        )}

        {/* Hex Key options */}
        {randomType === 'key' && (
          <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-slate-950/40 p-3.5 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {[32, 64, 128].map((len) => (
                <CompactButton
                  key={len}
                  type="button"
                  variant={hexKeyLength === len ? 'primary' : 'secondary'}
                  size="xs"
                  onClick={() => setHexKeyLength(len)}
                >
                  {len} {t.utilities.crypto.keyGen.chars}
                </CompactButton>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <label className="w-24 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                {t.utilities.random.length}
              </label>
              <input
                type="range"
                min={16}
                max={128}
                step={16}
                value={hexKeyLength}
                onChange={(e) => setHexKeyLength(Number(e.target.value))}
                className="flex-1 accent-blue-600"
              />
              <span className="w-12 text-right font-mono-tabular text-xs text-slate-800 dark:text-slate-100">
                {hexKeyLength}
              </span>
            </div>
          </div>
        )}

        {/* Count + Generate / Copy All bar */}
        <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
          <TextInput
            label={t.utilities.random.count}
            type="number"
            min={1}
            max={20}
            value={genCount}
            onChange={(e) => {
              const n = Number.parseInt(e.target.value, 10);
              setGenCount(Number.isNaN(n) ? 1 : Math.min(20, Math.max(1, n)));
            }}
            showCount={false}
            maxLength={2}
            containerClassName="w-24"
          />

          <div className="flex items-center gap-1.5">
            <CompactButton
              type="button"
              variant="primary"
              size="md"
              onClick={() => runGenerate()}
            >
              <Dices className="h-3.5 w-3.5" />
              <span>{t.utilities.random.generate}</span>
            </CompactButton>
            {results.length > 0 && (
              <CompactButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => copyText(results.join('\n'))}
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{t.utilities.random.copyAll}</span>
              </CompactButton>
            )}
          </div>
        </div>
      </BentoCard>

      {/* Results list */}
      {results.length > 0 && (
        <BentoCard
          title={t.utilities.random.resultsTitle.replace('{count}', String(results.length))}
          bodyClassName="space-y-2"
        >
          {results.map((item, idx) => (
            <div
              key={`${idx}-${item}`}
              className="flex items-center gap-2 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2"
            >
              <span className="font-mono-tabular text-[10px] text-slate-400 w-5 shrink-0">
                {idx + 1}.
              </span>
              <code className="flex-1 font-mono text-xs break-all select-all text-slate-800 dark:text-slate-100">
                {item}
              </code>
              <CompactButton
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => copyText(item)}
                title={t.utilities.text.copy}
                aria-label={t.utilities.text.copy}
              >
                <Copy className="h-3.5 w-3.5" />
              </CompactButton>
            </div>
          ))}
        </BentoCard>
      )}
    </div>
  );
}
