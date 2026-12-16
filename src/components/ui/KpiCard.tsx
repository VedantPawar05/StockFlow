import React from 'react';

interface KpiCardProps {
  label: string;
  value: string | number;
  subtext: string;
  badgeText?: string;
  badgeTone?: 'success' | 'warning' | 'danger' | 'neutral';
  icon: string;
  iconTone?: 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
  valueTone?: 'default' | 'success' | 'warning' | 'danger';
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subtext,
  badgeText,
  badgeTone = 'neutral',
  icon,
  iconTone = 'primary',
  valueTone = 'default',
}) => {
  const iconBoxStyles = {
    primary: 'bg-light-surface-container-low border border-border-subtle text-light-primary',
    success: 'bg-success-container text-on-success-container',
    warning: 'bg-warning-container text-on-warning-container',
    danger: 'bg-danger-container text-on-danger-container',
    neutral: 'bg-light-surface-container-low border border-border-subtle text-light-secondary',
  }[iconTone];

  const valueStyles = {
    default: 'text-light-on-surface',
    success: 'text-success',
    warning: 'text-warning',
    danger: 'text-danger',
  }[valueTone];

  const badgeStyles = {
    success: 'text-success',
    warning: 'text-warning',
    danger: 'text-danger',
    neutral: 'text-light-on-surface-variant',
  }[badgeTone];

  return (
    <article className="h-full bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col justify-between gap-gutter-sm">
      <header className="flex items-center justify-between gap-gutter-sm">
        <h3 className="font-label text-label-md uppercase text-light-on-surface-variant">
          {label}
        </h3>
        <span className={`w-8 h-8 rounded flex items-center justify-center shrink-0 ${iconBoxStyles}`}>
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            {icon}
          </span>
        </span>
      </header>
      <div className="flex flex-col gap-gutter-xs">
        <p className={`font-headline text-display-lg tabular-nums ${valueStyles}`}>{value}</p>
        <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-border-subtle">
          <span className="font-body text-body-sm text-light-on-surface-variant truncate">
            {subtext}
          </span>
          {badgeText && (
            <span className={`font-label text-label-sm tabular-nums shrink-0 ${badgeStyles}`}>
              {badgeText}
            </span>
          )}
        </div>
      </div>
    </article>
  );
};
