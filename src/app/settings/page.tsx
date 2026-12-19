'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppLayout, useWorkspace } from '@/components/layout/AppLayout';
import { AuthService, DataService } from '@/lib/storage';
import { GST_RATES, INDIAN_STATES } from '@/lib/gst';
import { hasPermission } from '@/lib/rbac';
import {
  isValidGSTIN,
  isValidIFSC,
  isValidPAN,
  isValidPhone,
  isValidPincode,
} from '@/lib/validation';
import { PaymentMode, TeamInvitation, TeamMember } from '@/types/database';
import { useToast } from '@/components/ui/Toast';

type SettingsSection = 'company' | 'gst' | 'invoice' | 'inventory' | 'payment' | 'team' | 'security';

function SettingsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { workspace, refreshWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const canManageSettings = hasPermission(workspace?.profile?.role, 'manage_settings');
  const canManageTeam = hasPermission(workspace?.profile?.role, 'manage_team');

  const initialTab = (searchParams.get('tab') as SettingsSection) || 'company';
  const [activeTab, setActiveTab] = useState<SettingsSection>(
    ['company', 'gst', 'invoice', 'inventory', 'payment', 'team', 'security'].includes(initialTab)
      ? initialTab
      : 'company'
  );

  // Company & Settings Form State
  const [form, setForm] = useState({
    // Company
    name: '',
    business_type: 'Manufacturer & Wholesaler',
    owner_name: '',
    email: '',
    phone: '',
    website: '',
    address: '',
    city: '',
    state: 'Maharashtra',
    pincode: '',
    logo_url: '' as string | null,
    // GST
    gst_status: 'Regular (GST Registered)',
    gstin: '',
    pan: '',
    default_gst_rate: 18,
    auto_detect_gst: true,
    tax_exclusive: true,
    round_off_total: true,
    // Invoice
    invoice_prefix: 'INV-2627-',
    next_invoice_number: 1,
    default_payment_terms: 'Net 30 Days',
    default_due_days: 30,
    invoice_footer_notes: '',
    invoice_terms_conditions: '',
    show_logo: true,
    show_signature: true,
    // Inventory
    default_uom: 'PCS',
    default_low_stock_threshold: 15,
    default_category: 'General',
    enable_stock_alerts: true,
    allow_negative_stock: false,
    // Payment
    accepted_payment_methods: ['bank_transfer', 'upi', 'cheque', 'cash'] as string[],
    default_payment_method: 'bank_transfer' as PaymentMode,
    payment_instructions: '',
    bank_name: '',
    bank_account_no: '',
    bank_ifsc: '',
    upi_id: '',
    // Profile
    full_name: '',
  });

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Security password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Team management state
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamInvitations, setTeamInvitations] = useState<TeamInvitation[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'accountant' | 'inventory_manager' | 'viewer'>('accountant');
  const [inviteSubmitting, setInviteSubmitting] = useState(false);

  const loadTeam = async () => {
    if (!canManageTeam) return;
    setTeamLoading(true);
    try {
      const data = await DataService.getTeam();
      setTeamMembers(data.members);
      setTeamInvitations(data.invitations);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to load team.', 'error');
    } finally {
      setTeamLoading(false);
    }
  };

  useEffect(() => {
    const param = searchParams.get('tab') as SettingsSection | null;
    if (param && ['company', 'gst', 'invoice', 'inventory', 'payment', 'team', 'security'].includes(param)) {
      setActiveTab(param);
    } else if (!param) {
      setActiveTab('company');
    }
  }, [searchParams]);

  useEffect(() => {
    if (activeTab === 'team' && canManageTeam) {
      void loadTeam();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, canManageTeam]);

  const handleTabChange = (nextTab: SettingsSection) => {
    setActiveTab(nextTab);
    const params = new URLSearchParams(searchParams.toString());
    if (nextTab === 'company') params.delete('tab');
    else params.set('tab', nextTab);
    const qs = params.toString();
    router.push(qs ? `/settings?${qs}` : '/settings', { scroll: false });
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviteSubmitting(true);
    try {
      await DataService.inviteTeamMember(inviteEmail.trim(), inviteRole);
      showToast(`Invitation sent to ${inviteEmail.trim()}.`);
      setInviteEmail('');
      await loadTeam();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to send invitation.', 'error');
    } finally {
      setInviteSubmitting(false);
    }
  };

  const handleMemberRoleChange = async (
    memberId: string,
    role: 'admin' | 'accountant' | 'inventory_manager' | 'viewer'
  ) => {
    try {
      await DataService.updateTeamMember(memberId, { role });
      showToast('Member role updated.');
      await loadTeam();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to update role.', 'error');
    }
  };

  const handleMemberActiveToggle = async (member: TeamMember) => {
    try {
      await DataService.updateTeamMember(member.id, { is_active: !member.is_active });
      showToast(member.is_active ? 'Member access suspended.' : 'Member access restored.');
      await loadTeam();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to update member status.', 'error');
    }
  };

  const handleRemoveMember = async (member: TeamMember) => {
    try {
      await DataService.removeTeamMember(member.id);
      showToast(`Removed ${member.full_name || member.email} from team.`);
      await loadTeam();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to remove member.', 'error');
    }
  };

  const handleRevokeInvitation = async (inv: TeamInvitation) => {
    try {
      await DataService.revokeTeamInvitation(inv.id);
      showToast(`Revoked invitation for ${inv.email}.`);
      await loadTeam();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to revoke invitation.', 'error');
    }
  };

  const hydrateFormFromWorkspace = () => {
    const c = workspace?.company;
    const s = workspace?.settings;
    const p = workspace?.profile;
    if (!c || !s) return;
    setForm({
      name: c.name || '',
      business_type: c.business_type || 'Manufacturer & Wholesaler',
      owner_name: c.owner_name || '',
      email: c.email || '',
      phone: c.phone || '',
      website: c.website || '',
      address: c.address || '',
      city: c.city || '',
      state: c.state || 'Maharashtra',
      pincode: c.pincode || '',
      logo_url: c.logo_url || null,
      gst_status: c.gst_status || 'Regular (GST Registered)',
      gstin: c.gstin || '',
      pan: c.pan || '',
      default_gst_rate: s.default_gst_rate ?? 18,
      auto_detect_gst: s.auto_detect_gst ?? true,
      tax_exclusive: s.tax_exclusive ?? true,
      round_off_total: s.round_off_total ?? true,
      invoice_prefix: s.invoice_prefix || 'INV-2627-',
      next_invoice_number: s.next_invoice_number ?? 1,
      default_payment_terms: s.default_payment_terms || 'Net 30 Days',
      default_due_days: s.default_due_days ?? 30,
      invoice_footer_notes: s.invoice_footer_notes || '',
      invoice_terms_conditions: s.invoice_terms_conditions || '',
      show_logo: s.show_logo ?? true,
      show_signature: s.show_signature ?? true,
      default_uom: s.default_uom || 'PCS',
      default_low_stock_threshold: s.default_low_stock_threshold ?? 15,
      default_category: s.default_category || 'General',
      enable_stock_alerts: s.enable_stock_alerts ?? true,
      allow_negative_stock: s.allow_negative_stock ?? false,
      accepted_payment_methods: s.accepted_payment_methods || [
        'bank_transfer',
        'upi',
        'cheque',
        'cash',
      ],
      default_payment_method: s.default_payment_method || 'bank_transfer',
      payment_instructions: s.payment_instructions || '',
      bank_name: s.bank_name || '',
      bank_account_no: s.bank_account_no || '',
      bank_ifsc: s.bank_ifsc || '',
      upi_id: s.upi_id || '',
      full_name: p?.full_name || '',
    });
  };

  useEffect(() => {
    const tabParam = searchParams.get('tab') as SettingsSection | null;
    if (
      tabParam &&
      ['company', 'gst', 'invoice', 'inventory', 'payment', 'security'].includes(tabParam)
    ) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    hydrateFormFromWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.company?.id, workspace?.settings?.updated_at]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      showToast('Logo image must be under 512 KB.', 'error');
      return;
    }
    try {
      const uploaded = await AuthService.uploadLogo(file);
      setForm((prev) => ({ ...prev, logo_url: uploaded.url }));
      showToast('Logo uploaded. Click Save Changes to persist.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Logo upload failed.', 'error');
    }
  };

  const handleRemoveLogo = async () => {
    const currentUrl = form.logo_url;
    if (currentUrl && currentUrl.startsWith('/api/files/')) {
      try {
        await AuthService.deleteLogo(currentUrl);
      } catch {
        // ignore if already removed
      }
    }
    setForm((prev) => ({ ...prev, logo_url: null }));
  };

  const toggleAcceptedMethod = (mode: PaymentMode) => {
    setForm((prev) => {
      const exists = prev.accepted_payment_methods.includes(mode);
      const next = exists
        ? prev.accepted_payment_methods.filter((m) => m !== mode)
        : [...prev.accepted_payment_methods, mode];
      return {
        ...prev,
        accepted_payment_methods: next.length > 0 ? next : [mode],
      };
    });
  };

  const handleSaveSettings = async () => {
    setErrorMsg('');

    if (!form.name.trim()) {
      setErrorMsg('Company name is required.');
      setActiveTab('company');
      return;
    }
    if (form.phone && !isValidPhone(form.phone)) {
      setErrorMsg('Company phone number must be 10–15 digits.');
      setActiveTab('company');
      return;
    }
    if (form.pincode && !isValidPincode(form.pincode)) {
      setErrorMsg('PIN code must be a valid 6-digit postal code.');
      setActiveTab('company');
      return;
    }
    if (form.gstin && !isValidGSTIN(form.gstin)) {
      setErrorMsg('Invalid 15-character GSTIN format.');
      setActiveTab('gst');
      return;
    }
    if (form.pan && !isValidPAN(form.pan)) {
      setErrorMsg('Invalid 10-character PAN format.');
      setActiveTab('gst');
      return;
    }
    if (form.bank_ifsc && !isValidIFSC(form.bank_ifsc)) {
      setErrorMsg('Invalid 11-character IFSC code format.');
      setActiveTab('payment');
      return;
    }

    setSaving(true);
    try {
      await DataService.updateCompanyAndSettings(
        {
          name: form.name.trim(),
          business_type: form.business_type,
          owner_name: form.owner_name.trim() || null,
          email: form.email.trim() || null,
          phone: form.phone.trim() || null,
          website: form.website.trim() || null,
          address: form.address.trim() || null,
          city: form.city.trim() || null,
          state: form.state,
          pincode: form.pincode.trim() || null,
          logo_url: form.logo_url || null,
          gst_status: form.gst_status,
          gstin: form.gstin.trim().toUpperCase() || null,
          pan: form.pan.trim().toUpperCase() || null,
        },
        {
          default_gst_rate: Number(form.default_gst_rate),
          auto_detect_gst: form.auto_detect_gst,
          tax_exclusive: form.tax_exclusive,
          round_off_total: form.round_off_total,
          invoice_prefix: form.invoice_prefix,
          next_invoice_number: Math.max(1, Number(form.next_invoice_number)),
          default_payment_terms: form.default_payment_terms,
          default_due_days: Math.max(0, Number(form.default_due_days)),
          invoice_footer_notes: form.invoice_footer_notes,
          invoice_terms_conditions: form.invoice_terms_conditions,
          show_logo: form.show_logo,
          show_signature: form.show_signature,
          default_uom: form.default_uom,
          default_low_stock_threshold: Math.max(0, Number(form.default_low_stock_threshold)),
          default_category: form.default_category,
          enable_stock_alerts: form.enable_stock_alerts,
          allow_negative_stock: form.allow_negative_stock,
          accepted_payment_methods: form.accepted_payment_methods,
          default_payment_method: form.default_payment_method,
          payment_instructions: form.payment_instructions,
          bank_name: form.bank_name,
          bank_account_no: form.bank_account_no,
          bank_ifsc: form.bank_ifsc.trim().toUpperCase(),
          upi_id: form.upi_id.trim(),
        },
        { full_name: form.full_name.trim() }
      );
      showToast('Settings saved to PostgreSQL.');
      await refreshWorkspace();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setForm((prev) => ({
      ...prev,
      default_gst_rate: 18,
      auto_detect_gst: true,
      tax_exclusive: true,
      round_off_total: true,
      default_payment_terms: 'Net 30 Days',
      default_due_days: 30,
      show_logo: true,
      show_signature: true,
      default_uom: 'PCS',
      default_low_stock_threshold: 15,
      default_category: 'General',
      enable_stock_alerts: true,
      allow_negative_stock: false,
    }));
    showToast('Preferences reset to defaults. Click Save Changes to persist.');
  };

  const handleUpdatePassword = async () => {
    if (!currentPassword) {
      showToast('Please enter your current password.', 'error');
      return;
    }
    if (newPassword.length < 8) {
      showToast('New password must be at least 8 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }

    setPasswordLoading(true);
    try {
      await AuthService.changePassword(newPassword, currentPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated successfully.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Password update failed.', 'error');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      const res = await AuthService.resendVerification();
      showToast(res.message || 'Verification email sent.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to send verification email.', 'error');
    }
  };

  const handleDeactivateAccount = async () => {
    try {
      await AuthService.deactivateOwnAccount();
      showToast('Account deactivated.');
      router.replace('/login');
      router.refresh();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to deactivate account.', 'error');
    }
  };

  const handleLogout = async () => {
    try {
      await AuthService.logout();
    } catch {
      // ignore
    }
    showToast('Signed out of StockFlow.');
    router.replace('/login');
    router.refresh();
  };

  const navItems: Array<{ id: SettingsSection; label: string; icon: string }> = [
    { id: 'company', label: 'Company Profile', icon: 'domain' },
    { id: 'gst', label: 'GST & Tax Details', icon: 'account_balance' },
    { id: 'invoice', label: 'Invoice Preferences', icon: 'description' },
    { id: 'inventory', label: 'Inventory Preferences', icon: 'inventory_2' },
    { id: 'payment', label: 'Payment Settings', icon: 'payments' },
    ...(canManageTeam ? [{ id: 'team' as const, label: 'Team & Roles', icon: 'group' }] : []),
    { id: 'security', label: 'Account & Security', icon: 'security' },
  ];

  const initials = (form.name || 'SF')
    .split(/\s+/)
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Header */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2 className="font-headline text-headline-lg text-light-on-surface">Settings</h2>
            <span
              className={`font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm ${
                form.gstin
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-warning-container text-on-warning-container'
              }`}
            >
              {form.gstin ? 'GSTIN Configured' : 'GSTIN Optional'}
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
            Manage company profile, GST rules, invoice preferences, and account security.
          </p>
        </div>

        <span className="font-mono text-mono-sm px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container-low border border-border-subtle text-light-on-surface-variant">
          {workspace?.settings?.updated_at
            ? `Last synced: ${workspace.settings.updated_at.split('T')[0]}`
            : 'PostgreSQL Connected'}
        </span>
      </section>

      {errorMsg && (
        <div className="p-gutter-md rounded bg-danger-container text-on-danger-container font-body text-body-sm">
          {errorMsg}
        </div>
      )}

      {/* Split Layout */}
      <div className="flex flex-col lg:flex-row items-start gap-gutter-lg">
        <nav
          aria-label="Settings Categories"
          className="w-full lg:w-64 shrink-0 bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-sm flex flex-row lg:flex-col gap-gutter-xs overflow-x-auto"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleTabChange(item.id)}
                className={`flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded border font-label text-label-lg text-left whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-light-surface-container-low border-border-strong text-light-primary'
                    : 'border-transparent text-light-on-surface hover:bg-light-surface-container-low'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-title-md ${
                    active ? '' : 'text-light-on-surface-variant'
                  }`}
                >
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 min-w-0 w-full bg-light-surface-container-lowest border border-border-subtle rounded flex flex-col">
          {!canManageSettings && activeTab !== 'security' && (
            <div className="mx-gutter-lg mt-gutter-lg p-gutter-md rounded bg-warning-container text-on-warning-container font-body text-body-sm">
              Your current role ({workspace?.profile?.role || 'viewer'}) has read-only access to
              workspace settings. Only Owners and Admins can modify company configuration.
            </div>
          )}

          {/* 1. COMPANY PROFILE */}
          {activeTab === 'company' && (
            <section className="p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg">
              <header className="pb-gutter-md border-b border-border-subtle flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  Company Profile
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Legal business identity, contact details, and registered plant address printed on
                  GST tax invoices.
                </p>
              </header>

              {/* Logo Upload */}
              <div className="p-gutter-md bg-light-surface-container-low border border-border-subtle rounded flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
                <div className="flex items-center gap-gutter-md">
                  {form.logo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={form.logo_url}
                      alt="Company logo"
                      className="w-16 h-16 rounded object-contain bg-white border border-border-subtle shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded bg-light-primary text-light-on-primary flex items-center justify-center border border-light-primary shrink-0">
                      <span className="font-headline text-headline-md">{initials}</span>
                    </div>
                  )}
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-title text-title-sm text-light-on-surface">
                      Company Logo
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      PNG, JPG, or SVG under 300 KB. Printed on PDF invoices.
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-gutter-sm shrink-0">
                  <label className="cursor-pointer inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container">
                    <span className="material-symbols-outlined text-title-sm">upload</span>
                    <span>Upload Logo</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml"
                      className="hidden"
                      onChange={handleLogoUpload}
                    />
                  </label>
                  {form.logo_url && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      className="px-gutter-sm py-gutter-sm text-light-on-surface-variant font-label text-label-md hover:text-danger"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Company Name *</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Business Type</label>
                  <select
                    value={form.business_type}
                    onChange={(e) => setForm({ ...form, business_type: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  >
                    <option>Manufacturer &amp; Wholesaler</option>
                    <option>Manufacturer</option>
                    <option>Wholesaler</option>
                    <option>Industrial Distributor</option>
                  </select>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Owner / Director Name</label>
                  <input
                    type="text"
                    value={form.owner_name}
                    onChange={(e) => setForm({ ...form, owner_name: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Business Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Phone Number</label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono"
                  />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Website</label>
                  <input
                    type="url"
                    value={form.website}
                    onChange={(e) => setForm({ ...form, website: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  />
                </div>
                <div className="md:col-span-2 flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Registered Address</label>
                  <textarea
                    rows={2}
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">State (Home Place of Supply) *</label>
                  <select
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-md">City</label>
                    <input
                      type="text"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                    />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-md">PIN Code</label>
                    <input
                      type="text"
                      maxLength={6}
                      value={form.pincode}
                      onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                      className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono"
                    />
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 2. GST & TAX DETAILS */}
          {activeTab === 'gst' && (
            <section className="p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg">
              <header className="pb-gutter-md border-b border-border-subtle flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md">GST &amp; Tax Details</h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Statutory tax registration, default GST slabs, and CGST/SGST vs. IGST calculation
                  rules.
                </p>
              </header>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">GST Registration Status</label>
                  <select
                    value={form.gst_status}
                    onChange={(e) => setForm({ ...form, gst_status: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  >
                    <option>Regular (GST Registered)</option>
                    <option>Composition Scheme</option>
                    <option>SEZ Unit / Developer</option>
                    <option>Unregistered</option>
                  </select>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">GSTIN (15-Digit)</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={form.gstin}
                    onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                    placeholder="27AABCK4921M1Z5"
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono uppercase"
                  />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">PAN Number</label>
                  <input
                    type="text"
                    maxLength={10}
                    value={form.pan}
                    onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })}
                    placeholder="AABCK4921M"
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono uppercase"
                  />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Default GST Slab</label>
                  <select
                    value={form.default_gst_rate}
                    onChange={(e) =>
                      setForm({ ...form, default_gst_rate: Number(e.target.value) })
                    }
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  >
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}% GST
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-border-subtle">
                <label className="p-gutter-md bg-light-surface-container-low border border-border-subtle rounded flex items-center justify-between gap-gutter-md cursor-pointer">
                  <div>
                    <div className="font-title text-title-sm">
                      Auto-detect Intra-State vs. Inter-State Supply
                    </div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      Apply CGST + SGST when customer state matches {form.state}, else IGST.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.auto_detect_gst}
                    onChange={(e) => setForm({ ...form, auto_detect_gst: e.target.checked })}
                    className="w-4 h-4 rounded-sm border-border-strong text-light-primary"
                  />
                </label>

                <label className="p-gutter-md bg-light-surface-container-low border border-border-subtle rounded flex items-center justify-between gap-gutter-md cursor-pointer">
                  <div>
                    <div className="font-title text-title-sm">Tax-Exclusive Item Pricing</div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      Treat item selling prices as taxable value; GST is added on top.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.tax_exclusive}
                    onChange={(e) => setForm({ ...form, tax_exclusive: e.target.checked })}
                    className="w-4 h-4 rounded-sm border-border-strong text-light-primary"
                  />
                </label>

                <label className="p-gutter-md bg-light-surface-container-low border border-border-subtle rounded flex items-center justify-between gap-gutter-md cursor-pointer">
                  <div>
                    <div className="font-title text-title-sm">
                      Round Off Grand Total to Nearest ₹1
                    </div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      Adds automatic round-off on invoices to keep totals in whole Rupees.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.round_off_total}
                    onChange={(e) => setForm({ ...form, round_off_total: e.target.checked })}
                    className="w-4 h-4 rounded-sm border-border-strong text-light-primary"
                  />
                </label>
              </div>
            </section>
          )}

          {/* 3. INVOICE PREFERENCES */}
          {activeTab === 'invoice' && (
            <section className="p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg">
              <header className="pb-gutter-md border-b border-border-subtle flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md">Invoice Preferences</h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Configure numbering series, default credit terms, and PDF print layout options.
                </p>
              </header>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Invoice Prefix</label>
                  <input
                    type="text"
                    value={form.invoice_prefix}
                    onChange={(e) => setForm({ ...form, invoice_prefix: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono"
                  />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Next Invoice Number</label>
                  <input
                    type="number"
                    min="1"
                    value={form.next_invoice_number}
                    onChange={(e) =>
                      setForm({ ...form, next_invoice_number: Number(e.target.value) })
                    }
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono"
                  />
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Preview:{' '}
                    <span className="font-mono text-mono-sm">
                      {form.invoice_prefix}
                      {String(form.next_invoice_number || 1).padStart(4, '0')}
                    </span>
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Default Payment Terms</label>
                  <select
                    value={form.default_payment_terms}
                    onChange={(e) =>
                      setForm({ ...form, default_payment_terms: e.target.value })
                    }
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  >
                    <option>Net 30 Days</option>
                    <option>Net 15 Days</option>
                    <option>Net 45 Days</option>
                    <option>Due on Receipt</option>
                  </select>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Default Due Days</label>
                  <input
                    type="number"
                    min="0"
                    value={form.default_due_days}
                    onChange={(e) => setForm({ ...form, default_due_days: Number(e.target.value) })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono"
                  />
                </div>
                <div className="md:col-span-2 flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Invoice Footer Notes</label>
                  <textarea
                    rows={2}
                    value={form.invoice_footer_notes}
                    onChange={(e) =>
                      setForm({ ...form, invoice_footer_notes: e.target.value })
                    }
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  />
                </div>
                <div className="md:col-span-2 flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Terms &amp; Conditions</label>
                  <textarea
                    rows={3}
                    value={form.invoice_terms_conditions}
                    onChange={(e) =>
                      setForm({ ...form, invoice_terms_conditions: e.target.value })
                    }
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md pt-gutter-sm border-t border-border-subtle">
                <label className="p-gutter-md bg-light-surface-container-low border border-border-subtle rounded flex items-center justify-between cursor-pointer">
                  <div>
                    <div className="font-title text-title-sm">Show Company Logo</div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      Include uploaded logo on invoice PDFs.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.show_logo}
                    onChange={(e) => setForm({ ...form, show_logo: e.target.checked })}
                    className="w-4 h-4 rounded-sm border-border-strong text-light-primary"
                  />
                </label>
                <label className="p-gutter-md bg-light-surface-container-low border border-border-subtle rounded flex items-center justify-between cursor-pointer">
                  <div>
                    <div className="font-title text-title-sm">Show Authorized Signature</div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      Include signatory block on PDF invoices.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.show_signature}
                    onChange={(e) => setForm({ ...form, show_signature: e.target.checked })}
                    className="w-4 h-4 rounded-sm border-border-strong text-light-primary"
                  />
                </label>
              </div>
            </section>
          )}

          {/* 4. INVENTORY PREFERENCES */}
          {activeTab === 'inventory' && (
            <section className="p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg">
              <header className="pb-gutter-md border-b border-border-subtle flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md">Inventory Preferences</h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Default units, reorder thresholds, and stock-out guardrails enforced by PostgreSQL.
                </p>
              </header>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Default Unit of Measurement</label>
                  <select
                    value={form.default_uom}
                    onChange={(e) => setForm({ ...form, default_uom: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  >
                    <option value="PCS">PCS (Pieces)</option>
                    <option value="KGS">KGS (Kilograms)</option>
                    <option value="MTR">MTR (Meters)</option>
                    <option value="SHT">SHT (Sheets)</option>
                    <option value="BOX">BOX (Boxes)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Low Stock Alert Threshold</label>
                  <input
                    type="number"
                    min="0"
                    value={form.default_low_stock_threshold}
                    onChange={(e) =>
                      setForm({ ...form, default_low_stock_threshold: Number(e.target.value) })
                    }
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono"
                  />
                </div>
                <div className="md:col-span-2 flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Default Item Category</label>
                  <input
                    type="text"
                    value={form.default_category}
                    onChange={(e) => setForm({ ...form, default_category: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-border-subtle">
                <label className="p-gutter-md bg-light-surface-container-low border border-border-subtle rounded flex items-center justify-between cursor-pointer">
                  <div>
                    <div className="font-title text-title-sm">Enable Stock Alerts</div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      Show sidebar badge counts and header alerts for low-stock SKUs.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.enable_stock_alerts}
                    onChange={(e) => setForm({ ...form, enable_stock_alerts: e.target.checked })}
                    className="w-4 h-4 rounded-sm border-border-strong text-light-primary"
                  />
                </label>

                <label className="p-gutter-md bg-light-surface-container-low border border-border-subtle rounded flex items-center justify-between cursor-pointer">
                  <div>
                    <div className="font-title text-title-sm">Allow Negative Stock</div>
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      Permit invoicing or stock-out when available quantity is insufficient. Keep
                      off for strict inventory integrity.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.allow_negative_stock}
                    onChange={(e) => setForm({ ...form, allow_negative_stock: e.target.checked })}
                    className="w-4 h-4 rounded-sm border-border-strong text-light-primary"
                  />
                </label>
              </div>
            </section>
          )}

          {/* 5. PAYMENT SETTINGS */}
          {activeTab === 'payment' && (
            <section className="p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg">
              <header className="pb-gutter-md border-b border-border-subtle flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md">Payment Settings</h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Accepted collection modes, bank details for NEFT/RTGS, and UPI settlement ID.
                </p>
              </header>

              <div className="flex flex-col gap-gutter-sm">
                <span className="font-label text-label-md">Accepted Payment Methods</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
                  {(
                    [
                      { id: 'bank_transfer', label: 'Bank Transfer' },
                      { id: 'upi', label: 'UPI' },
                      { id: 'cheque', label: 'Cheque' },
                      { id: 'cash', label: 'Cash' },
                    ] as const
                  ).map((m) => (
                    <label
                      key={m.id}
                      className="p-gutter-sm bg-light-surface-container-low border border-border-subtle rounded flex items-center gap-gutter-sm cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={form.accepted_payment_methods.includes(m.id)}
                        onChange={() => toggleAcceptedMethod(m.id)}
                        className="w-4 h-4 rounded-sm border-border-strong text-light-primary"
                      />
                      <span className="font-body text-body-md">{m.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                <div className="md:col-span-2 flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Default Payment Method</label>
                  <select
                    value={form.default_payment_method}
                    onChange={(e) =>
                      setForm({ ...form, default_payment_method: e.target.value as PaymentMode })
                    }
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  >
                    <option value="bank_transfer">Bank Transfer (NEFT / RTGS)</option>
                    <option value="upi">UPI</option>
                    <option value="cheque">Cheque</option>
                    <option value="cash">Cash</option>
                  </select>
                </div>

                <div className="md:col-span-2 flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Payment Instructions</label>
                  <textarea
                    rows={2}
                    value={form.payment_instructions}
                    onChange={(e) => setForm({ ...form, payment_instructions: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  />
                </div>
              </div>

              <div className="pt-gutter-sm border-t border-border-subtle flex flex-col gap-gutter-md">
                <span className="font-title text-title-sm">
                  Bank Account Details (Printed on PDF Invoices)
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-md">Bank Name</label>
                    <input
                      type="text"
                      value={form.bank_name}
                      onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                      className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                    />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-md">Account Number</label>
                    <input
                      type="text"
                      value={form.bank_account_no}
                      onChange={(e) => setForm({ ...form, bank_account_no: e.target.value })}
                      className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono"
                    />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-md">IFSC Code</label>
                    <input
                      type="text"
                      maxLength={11}
                      value={form.bank_ifsc}
                      onChange={(e) =>
                        setForm({ ...form, bank_ifsc: e.target.value.toUpperCase() })
                      }
                      className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono uppercase"
                    />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-md">Business UPI ID</label>
                    <input
                      type="text"
                      value={form.upi_id}
                      onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
                      className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-mono-sm font-mono"
                    />
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 6. TEAM & ROLES */}
          {activeTab === 'team' && (
            <section className="p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg">
              <header className="pb-gutter-md border-b border-border-subtle flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  Team &amp; Role Management
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Invite workspace members, assign RBAC roles, and revoke access.
                </p>
              </header>

              {!canManageTeam ? (
                <div className="p-gutter-md rounded bg-warning-container text-on-warning-container font-body text-body-sm">
                  Only Owners and Admins can manage team members and invitations.
                </div>
              ) : (
                <>
                  <form
                    onSubmit={handleSendInvite}
                    className="p-gutter-md bg-light-surface-container-low border border-border-subtle rounded grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-end"
                  >
                    <div className="md:col-span-6 flex flex-col gap-gutter-xs">
                      <label className="font-label text-label-md text-light-on-surface">
                        Invite Member Email *
                      </label>
                      <input
                        type="email"
                        required
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="colleague@company.in"
                        className="bg-light-surface-container-lowest border border-border-strong rounded px-gutter-sm py-gutter-xs text-body-sm font-body"
                      />
                    </div>
                    <div className="md:col-span-3 flex flex-col gap-gutter-xs">
                      <label className="font-label text-label-md text-light-on-surface">
                        Assigned Role
                      </label>
                      <select
                        value={inviteRole}
                        onChange={(e) =>
                          setInviteRole(
                            e.target.value as 'admin' | 'accountant' | 'inventory_manager' | 'viewer'
                          )
                        }
                        className="bg-light-surface-container-lowest border border-border-strong rounded px-gutter-sm py-gutter-xs text-body-sm font-body"
                      >
                        {workspace?.profile?.role === 'owner' && <option value="admin">Admin</option>}
                        <option value="accountant">Accountant</option>
                        <option value="inventory_manager">Inventory Manager</option>
                        <option value="viewer">Viewer (Read-Only)</option>
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <button
                        type="submit"
                        disabled={inviteSubmitting}
                        className="w-full px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50"
                      >
                        {inviteSubmitting ? 'Sending...' : 'Send Invite'}
                      </button>
                    </div>
                  </form>

                  <div className="flex flex-col gap-gutter-sm">
                    <h4 className="font-title text-title-md text-light-on-surface">
                      Workspace Members ({teamMembers.length})
                    </h4>
                    <div className="w-full overflow-x-auto border border-border-subtle rounded">
                      <table className="w-full border-collapse text-left">
                        <thead className="bg-light-surface-container-low border-b border-border-subtle">
                          <tr>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                              Member
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                              Email
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                              Role
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                              Status
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle">
                          {teamLoading ? (
                            <tr>
                              <td colSpan={5} className="p-gutter-md text-center font-body text-body-sm text-light-on-surface-variant">
                                Loading team members...
                              </td>
                            </tr>
                          ) : teamMembers.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="p-gutter-md text-center font-body text-body-sm text-light-on-surface-variant">
                                No team members found.
                              </td>
                            </tr>
                          ) : (
                            teamMembers.map((member) => {
                              const isSelf = member.id === workspace?.userId;
                              const isOwner = member.role === 'owner';
                              return (
                                <tr key={member.id} className="hover:bg-light-surface-container-low">
                                  <td className="px-gutter-sm py-gutter-sm font-title text-title-sm text-light-on-surface">
                                    {member.full_name || 'Workspace User'}
                                    {isSelf && (
                                      <span className="ml-2 font-label text-label-sm text-light-primary">
                                        (You)
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-gutter-sm py-gutter-sm font-body text-body-sm text-light-on-surface-variant">
                                    {member.email}
                                  </td>
                                  <td className="px-gutter-sm py-gutter-sm">
                                    {isOwner || isSelf ? (
                                      <span className="font-label text-label-sm uppercase px-gutter-xs py-gutter-xs rounded-sm bg-light-surface-container border border-border-subtle">
                                        {member.role.replace('_', ' ')}
                                      </span>
                                    ) : (
                                      <select
                                        aria-label={`Role for ${member.email}`}
                                        value={member.role}
                                        onChange={(e) =>
                                          void handleMemberRoleChange(
                                            member.id,
                                            e.target.value as 'admin' | 'accountant' | 'inventory_manager' | 'viewer'
                                          )
                                        }
                                        className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-xs py-gutter-xs text-body-sm font-body"
                                      >
                                        {workspace?.profile?.role === 'owner' && (
                                          <option value="admin">admin</option>
                                        )}
                                        <option value="accountant">accountant</option>
                                        <option value="inventory_manager">inventory_manager</option>
                                        <option value="viewer">viewer</option>
                                      </select>
                                    )}
                                  </td>
                                  <td className="px-gutter-sm py-gutter-sm">
                                    <span
                                      className={`font-label text-label-sm uppercase px-gutter-xs py-gutter-xs rounded-sm ${
                                        member.is_active
                                          ? 'bg-success-container text-on-success-container'
                                          : 'bg-danger-container text-on-danger-container'
                                      }`}
                                    >
                                      {member.is_active ? 'Active' : 'Suspended'}
                                    </span>
                                  </td>
                                  <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap">
                                    {!isSelf && !isOwner && (
                                      <div className="inline-flex items-center gap-gutter-xs">
                                        <button
                                          type="button"
                                          onClick={() => void handleMemberActiveToggle(member)}
                                          className="px-gutter-xs py-gutter-xs rounded border border-border-strong text-light-on-surface font-label text-label-sm hover:bg-light-surface-container"
                                        >
                                          {member.is_active ? 'Suspend' : 'Activate'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleRemoveMember(member)}
                                          className="px-gutter-xs py-gutter-xs rounded border border-danger text-danger font-label text-label-sm hover:bg-danger-container"
                                        >
                                          Remove
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {teamInvitations.length > 0 && (
                    <div className="flex flex-col gap-gutter-sm">
                      <h4 className="font-title text-title-md text-light-on-surface">
                        Pending Invitations ({teamInvitations.length})
                      </h4>
                      <div className="w-full overflow-x-auto border border-border-subtle rounded">
                        <table className="w-full border-collapse text-left">
                          <thead className="bg-light-surface-container-low border-b border-border-subtle">
                            <tr>
                              <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                                Email
                              </th>
                              <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                                Role
                              </th>
                              <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                                Expires
                              </th>
                              <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                                Actions
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border-subtle">
                            {teamInvitations.map((inv) => (
                              <tr key={inv.id} className="hover:bg-light-surface-container-low">
                                <td className="px-gutter-sm py-gutter-sm font-body text-body-sm text-light-on-surface">
                                  {inv.email}
                                </td>
                                <td className="px-gutter-sm py-gutter-sm font-label text-label-sm uppercase text-light-on-surface-variant">
                                  {inv.role.replace('_', ' ')}
                                </td>
                                <td className="px-gutter-sm py-gutter-sm font-body text-body-sm text-light-on-surface-variant tabular-nums">
                                  {new Date(inv.expires_at).toLocaleDateString('en-IN')}
                                </td>
                                <td className="px-gutter-sm py-gutter-sm text-right">
                                  <button
                                    type="button"
                                    onClick={() => void handleRevokeInvitation(inv)}
                                    className="px-gutter-xs py-gutter-xs rounded border border-danger text-danger font-label text-label-sm hover:bg-danger-container"
                                  >
                                    Revoke
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* 7. ACCOUNT & SECURITY */}
          {activeTab === 'security' && (
            <section className="p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg">
              <header className="pb-gutter-md border-b border-border-subtle flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md">Account &amp; Security</h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Manage your user profile, email verification, password, and active session.
                </p>
              </header>

              <div className="p-gutter-md bg-light-surface-container-low border border-border-subtle rounded flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-title text-title-sm text-light-on-surface">
                    Email Verification Status
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    {workspace?.emailVerified
                      ? 'Your email address is verified.'
                      : 'Your email address is not yet verified.'}
                  </span>
                </div>
                {workspace?.emailVerified ? (
                  <span className="px-gutter-sm py-gutter-xs rounded-sm bg-success-container text-on-success-container font-label text-label-sm uppercase">
                    Verified
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    className="px-gutter-md py-gutter-xs rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container"
                  >
                    Resend Verification Email
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">User Profile Name</label>
                  <input
                    type="text"
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                  />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-md">Authenticated Email</label>
                  <input
                    type="email"
                    readOnly
                    value={workspace?.userEmail || ''}
                    className="bg-light-surface-container border border-border-subtle rounded px-gutter-sm py-gutter-sm text-body-md font-body text-light-on-surface-variant"
                  />
                </div>
              </div>

              <div className="pt-gutter-sm border-t border-border-subtle flex flex-col gap-gutter-md">
                <span className="font-title text-title-sm">Change Password</span>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-md">Current Password *</label>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                    />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-md">New Password *</label>
                    <input
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min. 8 characters"
                      className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                    />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <label className="font-label text-label-md">Confirm Password *</label>
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-md font-body"
                    />
                  </div>
                </div>
                <div>
                  <button
                    type="button"
                    disabled={passwordLoading}
                    onClick={handleUpdatePassword}
                    className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-low text-light-on-surface font-label text-label-md hover:bg-light-surface-container disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-title-sm">key</span>
                    <span>{passwordLoading ? 'Updating...' : 'Update Password'}</span>
                  </button>
                </div>
              </div>

              <div className="pt-gutter-md border-t border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-title text-title-sm">Session Sign Out</span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Sign out of StockFlow on this browser immediately.
                  </span>
                </div>
                <div className="flex items-center gap-gutter-sm shrink-0">
                  <button
                    type="button"
                    onClick={handleDeactivateAccount}
                    className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border border-border-strong text-light-on-surface-variant bg-light-surface-container-lowest font-label text-label-md hover:border-danger hover:text-danger shrink-0"
                  >
                    <span>Deactivate Account</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border border-danger text-danger bg-light-surface-container-lowest font-label text-label-md hover:bg-danger-container hover:text-on-danger-container shrink-0"
                  >
                    <span className="material-symbols-outlined text-title-sm">logout</span>
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Persistent Footer (only on settings sections editable by Owner/Admin) */}
          {canManageSettings && activeTab !== 'team' && (
            <footer className="px-gutter-lg lg:px-gutter-xl py-gutter-md bg-light-surface-container-low border-t border-border-subtle flex flex-wrap items-center justify-between gap-gutter-md">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface-variant font-label text-label-md hover:bg-light-surface-container"
              >
                Reset to Defaults
              </button>
              <div className="flex items-center gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => {
                    hydrateFormFromWorkspace();
                    showToast('Unsaved changes discarded.', 'info');
                  }}
                  className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveSettings}
                  className="inline-flex items-center justify-center px-gutter-lg py-gutter-sm bg-light-primary text-light-on-primary rounded border border-light-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </footer>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppLayout>
      <Suspense fallback={<div className="py-12 text-center">Loading settings...</div>}>
        <SettingsContent />
      </Suspense>
    </AppLayout>
  );
}
