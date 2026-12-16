import React from 'react';

export type BadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'default';

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  size?: 'sm' | 'md';
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'default',
  size = 'sm',
}) => {
  const variantStyles: Record<BadgeVariant, string> = {
    success: 'bg-success-container text-on-success-container',
    warning: 'bg-warning-container text-on-warning-container',
    danger: 'bg-danger-container text-on-danger-container',
    info: 'bg-light-surface-container border border-border-subtle text-light-tertiary',
    default: 'bg-light-surface-container border border-border-subtle text-light-on-surface-variant',
  };

  const sizeStyles = {
    sm: 'px-gutter-sm py-gutter-xs text-label-sm',
    md: 'px-gutter-md py-gutter-xs text-label-md',
  };

  return (
    <span
      role="status"
      className={`inline-flex items-center rounded-sm font-label uppercase whitespace-nowrap ${variantStyles[variant]} ${sizeStyles[size]}`}
    >
      {children}
    </span>
  );
};
