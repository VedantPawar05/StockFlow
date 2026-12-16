'use client';

import React, { useState } from 'react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (reason?: string) => Promise<void> | void;
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  variant = 'danger',
  requireReason = false,
  reasonLabel = 'Reason',
  reasonPlaceholder = 'Enter reason...',
}) => {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (!isOpen) {
      setReason('');
      setError('');
    }
  }, [isOpen]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requireReason && !reason.trim()) {
      setError(`${reasonLabel} is required.`);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onConfirm(reason.trim() || undefined);
      setReason('');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmButtonClass =
    variant === 'danger'
      ? 'bg-danger text-on-danger border-danger hover:bg-on-danger-container'
      : variant === 'warning'
      ? 'bg-warning text-on-warning border-warning hover:opacity-90'
      : 'bg-light-primary text-light-on-primary border-light-primary hover:bg-light-primary-container';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="md">
      <form onSubmit={handleConfirm} className="flex flex-col gap-gutter-md">
        <p className="font-body text-body-md text-light-on-surface-variant">{message}</p>

        {requireReason && (
          <div className="flex flex-col gap-gutter-xs">
            <label className="font-label text-label-md text-light-on-surface">
              {reasonLabel} *
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
            />
          </div>
        )}

        {error && (
          <div className="p-gutter-sm rounded bg-danger-container text-on-danger-container font-body text-body-sm">
            {error}
          </div>
        )}

        <footer className="pt-gutter-md border-t border-border-subtle flex items-center justify-end gap-gutter-sm">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className={`px-gutter-md py-gutter-sm rounded border font-label text-label-lg transition-colors duration-state-change ease-state-change disabled:opacity-50 ${confirmButtonClass}`}
          >
            {submitting ? 'Processing...' : confirmLabel}
          </button>
        </footer>
      </form>
    </Modal>
  );
};
