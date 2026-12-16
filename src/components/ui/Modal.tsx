'use client';

import React, { useEffect } from 'react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  eyebrow?: string;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl';
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  eyebrow,
  children,
  maxWidth = 'lg',
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const widthClass = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '4xl': 'max-w-4xl',
  }[maxWidth];

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-light-scrim/50 p-gutter-md overflow-y-auto"
    >
      <div className="fixed inset-0" onClick={onClose} />
      <div
        className={`relative w-full ${widthClass} max-h-[90vh] flex flex-col bg-light-surface-container-lowest border border-border-strong rounded shadow-xl overflow-hidden z-10`}
      >
        <header className="flex items-center justify-between gap-gutter-sm px-gutter-lg py-gutter-md border-b border-border-subtle bg-light-surface-container-lowest">
          <div className="min-w-0">
            {eyebrow && (
              <span className="font-label text-label-sm uppercase text-light-primary block">
                {eyebrow}
              </span>
            )}
            <h3 className="font-headline text-headline-md text-light-on-surface leading-tight">
              {title}
            </h3>
            {subtitle && (
              <p className="font-body text-body-sm text-light-on-surface-variant mt-gutter-xs">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change ease-state-change shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <div className="p-gutter-lg overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};
