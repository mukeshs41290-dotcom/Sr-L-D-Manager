import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileEdit,
  PauseCircle,
  Shield,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ApprovalLevel, RagStatus } from '../../shared/types.ts';

export type BadgeTone = 'green' | 'amber' | 'red' | 'neutral' | 'blue';

export interface StatusBadgeProps {
  tone: BadgeTone;
  label: string;
  icon?: 'check' | 'clock' | 'alert' | 'error' | 'draft' | 'pause' | 'shield';
  className?: string;
}

const TONE_CLASS: Record<BadgeTone, string> = {
  green: 'ds-badge ds-badge-green',
  amber: 'ds-badge ds-badge-amber',
  red: 'ds-badge ds-badge-red',
  neutral: 'ds-badge ds-badge-neutral',
  blue: 'ds-badge ds-badge-blue',
};

export function StatusBadge({
  tone,
  label,
  icon,
  className = '',
}: StatusBadgeProps) {
  const resolvedIcon =
    icon ??
    (tone === 'green'
      ? 'check'
      : tone === 'amber'
        ? 'clock'
        : tone === 'red'
          ? 'alert'
          : tone === 'blue'
            ? 'shield'
            : 'draft');

  const IconComp =
    resolvedIcon === 'check'
      ? CheckCircle2
      : resolvedIcon === 'clock'
        ? Clock
        : resolvedIcon === 'alert'
          ? AlertTriangle
          : resolvedIcon === 'error'
            ? XCircle
            : resolvedIcon === 'pause'
              ? PauseCircle
              : resolvedIcon === 'shield'
                ? ShieldCheck
                : FileEdit;

  return (
    <span className={`${TONE_CLASS[tone]} ${className}`.trim()}>
      <IconComp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function RagStatusBadge({
  status,
  className = '',
}: {
  status: RagStatus;
  className?: string;
}) {
  if (status === 'green') {
    return (
      <StatusBadge
        tone="green"
        label="Green · On track"
        icon="check"
        className={className}
      />
    );
  }
  if (status === 'amber') {
    return (
      <StatusBadge
        tone="amber"
        label="Amber · Watch"
        icon="clock"
        className={className}
      />
    );
  }
  if (status === 'red') {
    return (
      <StatusBadge
        tone="red"
        label="Red · Off track"
        icon="alert"
        className={className}
      />
    );
  }
  return (
    <StatusBadge
      tone="neutral"
      label="Blocked · Missing data"
      icon="draft"
      className={className}
    />
  );
}

export function ApprovalLevelBadge({
  level,
  className = '',
}: {
  level: ApprovalLevel | string;
  className?: string;
}) {
  if (level === 'L3') {
    return (
      <span className={`ds-badge ds-badge-red font-mono ${className}`.trim()}>
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>L3 Escalation</span>
      </span>
    );
  }
  if (level === 'L2') {
    return (
      <span className={`ds-badge ds-badge-blue font-mono ${className}`.trim()}>
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>L2</span>
      </span>
    );
  }
  return (
    <span className={`ds-badge ds-badge-neutral font-mono ${className}`.trim()}>
      <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{level}</span>
    </span>
  );
}

export function PassFailBadge({
  passed,
  passLabel = 'PASS',
  failLabel = 'FAIL',
}: {
  passed: boolean;
  passLabel?: string;
  failLabel?: string;
}) {
  return passed ? (
    <StatusBadge tone="green" label={passLabel} icon="check" />
  ) : (
    <StatusBadge tone="red" label={failLabel} icon="error" />
  );
}

export function CodeBlock({
  content,
  label,
  maxHeightClass = 'max-h-96',
  wrap = false,
  className = '',
}: {
  content: string;
  label?: string;
  maxHeightClass?: string;
  wrap?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={`ds-code-block overflow-hidden ${className}`.trim()}>
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-subtle bg-raised/60">
        <span className="text-[11px] font-mono text-ink-secondary truncate">
          {label ?? 'Output'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="ds-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium min-h-[30px] shrink-0"
          aria-label={copied ? 'Copied to clipboard' : `Copy ${label ?? 'code'}`}
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-status-green" aria-hidden="true" />
              <span className="text-status-green">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre
        className={`p-4 text-xs font-mono leading-relaxed text-ink overflow-x-auto overflow-y-auto ${maxHeightClass} ${
          wrap ? 'whitespace-pre-wrap' : ''
        }`.trim()}
      >
        {content}
      </pre>
    </div>
  );
}

export function SkillLevelCell({
  level,
  label,
}: {
  level: number | null | undefined;
  label?: string;
}) {
  const numeric =
    typeof level === 'number' && Number.isFinite(level)
      ? Math.max(0, Math.min(4, Math.round(level)))
      : 0;
  const heatClass =
    numeric === 4
      ? 'ds-heat-4'
      : numeric === 3
        ? 'ds-heat-3'
        : numeric === 2
          ? 'ds-heat-2'
          : numeric === 1
            ? 'ds-heat-1'
            : 'ds-heat-0';

  return (
    <span
      className={`inline-flex items-center justify-center gap-1.5 min-w-[2.25rem] px-2 py-1 rounded-md font-mono text-xs font-semibold tabular-nums ${heatClass}`}
    >
      <span>{level === null || level === undefined ? '—' : numeric}</span>
      {label ? <span className="font-sans text-[11px] font-medium">{label}</span> : null}
    </span>
  );
}

export function AlertIcon({ tone }: { tone: 'red' | 'amber' | 'green' | 'blue' }) {
  if (tone === 'green') {
    return <CheckCircle2 className="w-4 h-4 text-status-green shrink-0" aria-hidden="true" />;
  }
  if (tone === 'amber') {
    return <AlertTriangle className="w-4 h-4 text-status-amber shrink-0" aria-hidden="true" />;
  }
  if (tone === 'blue') {
    return <AlertCircle className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />;
  }
  return <ShieldAlert className="w-4 h-4 text-status-red shrink-0" aria-hidden="true" />;
}
