"use client";
import RequireAuth from '@/components/RequireAuth';
import { useEffect, useRef, useState } from 'react';
import { apiBase, toApiUrl, parseErrorMessage } from '@/lib/api';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Label from '@/components/ui/Label';
import Button from '@/components/ui/Button';

interface CustomCategory {
  value: string;
  label: string;
  color: string;
}

const DEFAULT_CATEGORIES: CustomCategory[] = [
  { value: 'REGULAR', label: 'Regular', color: 'text-gray-300' },
  { value: 'VIP', label: 'VIP', color: 'text-brand-warning' },
  { value: 'VVIP', label: 'VVIP', color: 'text-brand-primary' },
  { value: 'MEDIA', label: 'Media', color: 'text-brand-primarySoft' },
  { value: 'SPONSOR', label: 'Sponsor', color: 'text-brand-success' },
  { value: 'SPEAKER', label: 'Speaker', color: 'text-brand-danger' },
  { value: 'ORGANIZER', label: 'Organizer', color: 'text-brand-info' },
];

const COLOR_OPTIONS = [
  { value: 'text-gray-300', label: 'Gray', bg: 'bg-gray-500' },
  { value: 'text-brand-warning', label: 'Amber', bg: 'bg-brand-warning' },
  { value: 'text-brand-primary', label: 'Gold', bg: 'bg-brand-primary' },
  { value: 'text-brand-primarySoft', label: 'Blue', bg: 'bg-brand-primary' },
  { value: 'text-brand-success', label: 'Green', bg: 'bg-brand-success' },
  { value: 'text-brand-danger', label: 'Rose', bg: 'bg-brand-danger' },
  { value: 'text-brand-info', label: 'Cyan', bg: 'bg-brand-info' },
  { value: 'text-orange-300', label: 'Orange', bg: 'bg-orange-500' },
  { value: 'text-brand-primarySoft', label: 'Accent', bg: 'bg-brand-primarySoft' },
  { value: 'text-indigo-300', label: 'Indigo', bg: 'bg-indigo-500' },
];

interface EventConfig {
  id: string;
  name: string;
  date?: string | null;
  time?: string | null;
  location?: string | null;
  logoUrl?: string | null;
  backgroundType: 'NONE' | 'IMAGE' | 'VIDEO';
  backgroundImageUrl?: string | null;
  backgroundVideoUrl?: string | null;
  overlayOpacity: number;
  checkinPopupTimeoutMs?: number;
  enablePhotoCapture: boolean;
  enableLuckyDraw: boolean;
  enableSouvenir: boolean;
  enableTournament: boolean;
  enablePublicRegistration: boolean;
  allowDuplicateGuestId: boolean;
  allowMultipleCheckinPerCounter?: boolean;
  customCategories?: CustomCategory[];
  rollSoundUrl?: string | null;
  tensionSoundUrl?: string | null;
  winSoundUrl?: string | null;
  grandWinSoundUrl?: string | null;
}

export default function EventSettingsPage() {
  const [cfg, setCfg] = useState<EventConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [uploadingSound, setUploadingSound] = useState<string | null>(null);
  const [purging, setPurging] = useState(false);
  const [broadcastPreview, setBroadcastPreview] = useState(false);
  const previewTimer = useRef<any>(null);
  
  // Category management
  const [newCatValue, setNewCatValue] = useState('');
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatColor, setNewCatColor] = useState('text-gray-300');
  
  const getCategories = (): CustomCategory[] => {
    return cfg?.customCategories && cfg.customCategories.length > 0 
      ? cfg.customCategories 
      : DEFAULT_CATEGORIES;
  };
  
  const addCategory = () => {
    if (!newCatValue.trim() || !newCatLabel.trim()) return;
    const categories = getCategories();
    const exists = categories.some(c => c.value.toUpperCase() === newCatValue.toUpperCase().trim());
    if (exists) {
      setError('Kategori dengan value tersebut sudah ada');
      return;
    }
    const newCat: CustomCategory = {
      value: newCatValue.toUpperCase().trim().replace(/\s+/g, '_'),
      label: newCatLabel.trim(),
      color: newCatColor,
    };
    setCfg({ ...cfg!, customCategories: [...categories, newCat] });
    setNewCatValue('');
    setNewCatLabel('');
    setNewCatColor('text-gray-300');
  };
  
  const removeCategory = (value: string) => {
    const categories = getCategories();
    if (categories.length <= 1) {
      setError('Minimal harus ada 1 kategori');
      return;
    }
    setCfg({ ...cfg!, customCategories: categories.filter(c => c.value !== value) });
  };

  const tokenHeader = () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  };

  useEffect(() => {
    fetch(`${apiBase()}/events/active`, { headers: tokenHeader() })
      .then(async (r) => {
        if (r.status === 404) {
          setCfg({
            id: '',
            name: '',
            backgroundType: 'NONE',
            overlayOpacity: 0.5,
            enablePhotoCapture: false,
            enableLuckyDraw: false,
            enableSouvenir: false,
            enableTournament: false,
            enablePublicRegistration: false,
            allowDuplicateGuestId: false,
            allowMultipleCheckinPerCounter: false,
            checkinPopupTimeoutMs: 5000
          });
          return;
        }
        if (!r.ok) {
          const errorText = await r.text();
          throw new Error(parseErrorMessage(errorText));
        }
        setCfg(await r.json());
      })
      .catch((e) => setError(e.message));
  }, []);

  // Clear live preview override on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('theme:preview', { detail: null }));
      }
      // also clear broadcast preview on server
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
      if (token) {
        fetch(`${apiBase()}/events/preview/clear`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => { });
      }
    };
  }, []);

  const schedulePreview = (payload: Partial<EventConfig>) => {
    // Merge payload with current cfg to get complete preview data
    const mergedPayload = cfg ? {
      overlayOpacity: payload.overlayOpacity ?? cfg.overlayOpacity,
      backgroundType: payload.backgroundType ?? cfg.backgroundType,
      backgroundImageUrl: payload.backgroundImageUrl !== undefined ? payload.backgroundImageUrl : cfg.backgroundImageUrl,
      backgroundVideoUrl: payload.backgroundVideoUrl !== undefined ? payload.backgroundVideoUrl : cfg.backgroundVideoUrl,
    } : payload;

    // local UI preview
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('theme:preview', { detail: mergedPayload }));
    }
    // broadcast via SSE to all clients when enabled
    if (!broadcastPreview) return;
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    if (!token) return;
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => {
      fetch(`${apiBase()}/events/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(mergedPayload),
      }).catch(() => { });
    }, 150);
  };

  const save = async () => {
    if (!cfg) return;
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const res = await fetch(`${apiBase()}/events/active`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(tokenHeader() || {}) },
        body: JSON.stringify({
          name: cfg.name,
          date: cfg.date || null,
          time: cfg.time || null,
          location: cfg.location || null,
          backgroundType: cfg.backgroundType,
          backgroundImageUrl: cfg.backgroundType === 'IMAGE' ? (cfg.backgroundImageUrl || null) : null,
          backgroundVideoUrl: cfg.backgroundType === 'VIDEO' ? (cfg.backgroundVideoUrl || null) : null,
          overlayOpacity: cfg.overlayOpacity,
          checkinPopupTimeoutMs: cfg.checkinPopupTimeoutMs ?? 5000,
          enablePhotoCapture: cfg.enablePhotoCapture ?? false,
          enableLuckyDraw: cfg.enableLuckyDraw ?? false,
          enableSouvenir: cfg.enableSouvenir ?? false,
          enableTournament: cfg.enableTournament ?? false,
          enablePublicRegistration: cfg.enablePublicRegistration ?? false,
          allowDuplicateGuestId: cfg.allowDuplicateGuestId ?? false,
          allowMultipleCheckinPerCounter: cfg.allowMultipleCheckinPerCounter ?? false,
          customCategories: cfg.customCategories || null,
        })
      });
      if (!res.ok) {
        const errorText = await res.text();
        setError(parseErrorMessage(errorText));
      } else {
        setMessage('Tersimpan.');
        // Clear preview override after successful save
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('theme:preview', { detail: null }));
        }
        const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
        if (token) {
          fetch(`${apiBase()}/events/preview/clear`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => { });
        }
      }
    } catch (e: any) {
      setError(e.message || 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  const upload = async (kind: 'logo' | 'background', file: File) => {
    const fd = new FormData();
    fd.append(kind, file);
    try {
      if (kind === 'logo') setUploadingLogo(true); else setUploadingBg(true);
      const res = await fetch(`${apiBase()}/events/upload/${kind}`, {
        method: 'POST',
        headers: tokenHeader(),
        body: fd,
      });
      if (!res.ok) {
        const errorText = await res.text();
        return setError(parseErrorMessage(errorText));
      }
      const updated = await res.json();
      setCfg(updated);
      setMessage(`${kind === 'logo' ? 'Logo' : 'Background'} terunggah.`);
    } catch (e: any) {
      setError(parseErrorMessage(e.message) || 'Gagal upload');
    } finally {
      if (kind === 'logo') setUploadingLogo(false); else setUploadingBg(false);
    }
  };

  const uploadSound = async (type: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      setUploadingSound(type);
      const res = await fetch(`${apiBase()}/events/upload/sound/${type}`, {
        method: 'POST',
        headers: tokenHeader(),
        body: fd,
      });
      if (!res.ok) {
        const errorText = await res.text();
        return setError(parseErrorMessage(errorText));
      }
      const updated = await res.json();
      setCfg(updated);
      setMessage(`Suara ${type} terunggah.`);
    } catch (e: any) {
      setError(parseErrorMessage(e.message) || 'Gagal upload suara');
    } finally {
      setUploadingSound(null);
    }
  };

  const resetSound = async (type: string) => {
    if (!cfg) return;
    setError(null);
    setMessage(null);
    try {
      const updateData: any = {};
      switch(type) {
        case 'roll': updateData.rollSoundUrl = null; break;
        case 'tension': updateData.tensionSoundUrl = null; break;
        case 'win': updateData.winSoundUrl = null; break;
        case 'grandwin': updateData.grandWinSoundUrl = null; break;
      }

      const res = await fetch(`${apiBase()}/events/active`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(tokenHeader() || {}) },
        body: JSON.stringify(updateData)
      });
      if (!res.ok) {
        const errorText = await res.text();
        setError(parseErrorMessage(errorText));
      } else {
        const updated = await res.json();
        setCfg(updated);
        setMessage(`Suara ${type} direset ke default.`);
      }
    } catch (e: any) {
      setError(e.message || 'Gagal reset suara');
    }
  };

  const purge = async (resetBranding: boolean) => {
    if (typeof window !== 'undefined') {
      const ok = window.confirm(resetBranding ? 'Hapus semua tamu dan reset branding?' : 'Hapus semua tamu pada event aktif?');
      if (!ok) return;
    }
    setError(null);
    setMessage(null);
    setPurging(true);
    try {
      const res = await fetch(`${apiBase()}/events/purge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(tokenHeader() || {}) },
        body: JSON.stringify({ resetBranding })
      });
      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(parseErrorMessage(errorText));
      }
      setMessage(resetBranding ? 'Tamu terhapus dan branding direset.' : 'Tamu terhapus.');
      const r = await fetch(`${apiBase()}/events/active`, { headers: tokenHeader() });
      if (r.ok) setCfg(await r.json());
    } catch (e: any) {
      setError(e.message || 'Gagal menghapus data.');
    } finally {
      setPurging(false);
    }
  };


  const [activeTab, setActiveTab] = useState<'general' | 'media' | 'categories' | 'danger'>('general');
  const logoInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);

  if (!cfg) return <RequireAuth><div className="p-6 text-sm text-brand-textMuted">Loading...</div></RequireAuth>;

  return (
    <RequireAuth>
      <div className="min-h-screen p-4 sm:p-6 lg:px-8">
        <div className="mx-auto w-full max-w-5xl space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="admin-title flex items-center gap-2.5">
                <Settings2 size={22} className="text-brand-primary shrink-0" />
                <span>Event &amp; Stasiun Settings</span>
              </h1>
              <p className="text-sm text-brand-textMuted mt-1">
                Atur identitas acara, fitur operasional, tampilan kiosk, suara undian, dan kategori tamu.
              </p>
            </div>
            <Button
              onClick={save}
              disabled={saving}
              size="md"
              className="flex items-center gap-2 shrink-0 justify-center"
            >
              {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
              {saving ? 'Menyimpan...' : 'Save Changes'}
            </Button>
          </div>

          {/* Quick Management Links */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { href: '/admin/prizes', title: 'Prize Inventory', sub: 'Hadiah lucky draw', icon: <Trophy size={18} className="text-brand-warning" />, box: 'bg-brand-warning/15' },
              { href: '/admin/souvenirs', title: 'Souvenir', sub: 'Stok souvenir', icon: <Package size={18} className="text-brand-primary" />, box: 'bg-brand-primary/15' },
              { href: '/admin/settings/users', title: 'Users', sub: 'Admin & akses', icon: <UserCog size={18} className="text-brand-primarySoft" />, box: 'bg-brand-primary/15' },
              { href: '/admin/settings/email', title: 'Email SMTP', sub: 'Konfigurasi email', icon: <Mail size={18} className="text-brand-info" />, box: 'bg-brand-info/15' },
              { href: '/admin/settings/public-registration', title: 'Registrasi Publik', sub: 'Form & kuota', icon: <UserPlus size={18} className="text-brand-success" />, box: 'bg-brand-success/15' },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center justify-between gap-2 p-3.5 rounded-xl bg-brand-surface border border-brand-border hover:border-brand-primary/40 hover:bg-white/[0.04] transition-all group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`p-2 rounded-lg ${item.box} shrink-0`}>{item.icon}</div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-brand-text truncate">{item.title}</div>
                    <div className="text-[11px] text-brand-textMuted truncate">{item.sub}</div>
                  </div>
                </div>
                <ChevronRight size={15} className="text-brand-textDim group-hover:text-brand-primary transition-colors shrink-0" />
              </Link>
            ))}
          </div>

          {error && <div className="text-sm text-brand-danger bg-brand-danger/10 p-3.5 rounded-xl border border-brand-danger/25">{error}</div>}
          {message && <div className="text-sm text-brand-success bg-brand-success/10 p-3.5 rounded-xl border border-brand-success/25">{message}</div>}

          {/* Section Tabs */}
          <div className="flex gap-2 border-b border-brand-border pb-2.5 overflow-x-auto scrollbar-hide">
            {[
              { id: 'general' as const, label: 'Umum & Fitur', icon: <Settings2 size={15} /> },
              { id: 'media' as const, label: 'Tampilan & Audio', icon: <Monitor size={15} /> },
              { id: 'categories' as const, label: 'Kategori Tamu', icon: <Tag size={15} /> },
              { id: 'danger' as const, label: 'Reset & Data', icon: <AlertTriangle size={15} /> },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors shrink-0 border ${
                  activeTab === t.id
                    ? 'bg-brand-primary/15 text-brand-primary border-brand-primary/35'
                    : 'text-brand-textMuted border-transparent hover:text-brand-text hover:bg-white/[0.04]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <Card className="space-y-6 p-4 sm:p-6 md:p-7">
            {/* TAB 1: General & Operational Features */}
            {activeTab === 'general' && (
              <div className="space-y-6">
                <div className="grid gap-5">
                  <div>
                    <Label className="mb-2 flex items-center gap-2" htmlFor="event-name">
                      <Type size={15} className="text-brand-primary" />
                      Event Name
                    </Label>
                    <Input
                      id="event-name"
                      value={cfg.name}
                      onChange={(e) => setCfg({ ...cfg, name: e.target.value })}
                      className="text-base sm:text-lg"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div>
                      <Label className="mb-2 flex items-center gap-2" htmlFor="event-date">
                        <Calendar size={15} className="text-brand-primary" />
                        Tanggal
                      </Label>
                      <Input
                        id="event-date"
                        type="date"
                        value={cfg.date?.slice(0, 10) || ''}
                        onChange={(e) => setCfg({ ...cfg, date: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label className="mb-2 flex items-center gap-2" htmlFor="event-time">
                        <Clock size={15} className="text-brand-primary" />
                        Jam
                      </Label>
                      <Input
                        id="event-time"
                        type="time"
                        value={cfg.time || ''}
                        onChange={(e) => setCfg({ ...cfg, time: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label className="mb-2 flex items-center gap-2" htmlFor="event-location">
                        <MapPin size={15} className="text-brand-primary" />
                        Location
                      </Label>
                      <Input
                        id="event-location"
                        value={cfg.location || ''}
                        onChange={(e) => setCfg({ ...cfg, location: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4 rounded-xl bg-brand-bgSubtle p-4 sm:p-5 border border-brand-border">
                  <h3 className="text-base font-semibold text-brand-text flex items-center gap-2">
                    <Settings2 size={18} className="text-brand-primary" />
                    Pengaturan Kiosk &amp; Fitur Operasional
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="mb-2 text-sm text-brand-textMuted flex justify-between">
                        <span>Overlay Opacity</span>
                        <span className="font-mono text-brand-primary">{Math.round(cfg.overlayOpacity * 100)}%</span>
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        className="w-full accent-brand-primary h-2 bg-brand-surface rounded-lg appearance-none cursor-pointer"
                        value={cfg.overlayOpacity}
                        onChange={(e) => { const v = Number(e.target.value); setCfg({ ...cfg, overlayOpacity: v }); schedulePreview({ overlayOpacity: v }); }}
                      />
                    </div>

                    <div>
                      <label className="mb-2 text-sm text-brand-textMuted flex justify-between">
                        <span>Check-in Popup Timeout</span>
                        <span className="font-mono text-brand-primary">{Math.round(((cfg.checkinPopupTimeoutMs ?? 5000) / 1000))}s</span>
                      </label>
                      <input
                        type="range"
                        min={1}
                        max={60}
                        step={1}
                        className="w-full accent-brand-primary h-2 bg-brand-surface rounded-lg appearance-none cursor-pointer"
                        value={Math.round(((cfg.checkinPopupTimeoutMs ?? 5000) / 1000))}
                        onChange={(e) => {
                          const seconds = Number(e.target.value) || 5;
                          setCfg({ ...cfg, checkinPopupTimeoutMs: seconds * 1000 });
                        }}
                      />
                    </div>
                  </div>

                  <div className="pt-4 border-t border-brand-border grid grid-cols-1 md:grid-cols-2 gap-3">
                    {[
                      {
                        icon: <Camera size={18} className="text-brand-success shrink-0 mt-0.5" />,
                        title: 'Photo Capture saat Check-in',
                        desc: 'Opsi ambil foto tamu via webcam setelah check-in',
                        checked: Boolean(cfg.enablePhotoCapture),
                        activeBg: 'bg-brand-success',
                        onChange: (checked: boolean) => setCfg({ ...cfg, enablePhotoCapture: checked }),
                      },
                      {
                        icon: <Users size={18} className="text-brand-warning shrink-0 mt-0.5" />,
                        title: 'Izinkan Duplikat Guest ID',
                        desc: 'Tamu dengan ID sama bisa didaftarkan lebih dari satu',
                        checked: Boolean(cfg.allowDuplicateGuestId),
                        activeBg: 'bg-brand-warning',
                        onChange: (checked: boolean) => setCfg({ ...cfg, allowDuplicateGuestId: checked }),
                      },
                      {
                        icon: <UserCheck size={18} className="text-brand-primary shrink-0 mt-0.5" />,
                        title: 'Multiple Check-in Per Counter',
                        desc: 'Tamu dapat check-in di beberapa counter (maks 1x/counter)',
                        checked: Boolean(cfg.allowMultipleCheckinPerCounter),
                        activeBg: 'bg-brand-primary',
                        onChange: (checked: boolean) => setCfg({ ...cfg, allowMultipleCheckinPerCounter: checked }),
                      },
                      {
                        icon: <Trophy size={18} className="text-brand-warning shrink-0 mt-0.5" />,
                        title: 'Enable Tournament',
                        desc: 'Aktifkan fitur manajemen turnamen pada event ini',
                        checked: Boolean(cfg.enableTournament),
                        activeBg: 'bg-brand-warning',
                        onChange: (checked: boolean) => setCfg({ ...cfg, enableTournament: checked }),
                      },
                      {
                        icon: <UserPlus size={18} className="text-brand-success shrink-0 mt-0.5" />,
                        title: 'Enable Public Registration',
                        desc: 'Aktifkan halaman registrasi publik /register',
                        checked: Boolean(cfg.enablePublicRegistration),
                        activeBg: 'bg-brand-success',
                        onChange: (checked: boolean) => setCfg({ ...cfg, enablePublicRegistration: checked }),
                      },
                    ].map((toggle) => (
                      <label
                        key={toggle.title}
                        className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-brand-border bg-brand-surface/70 cursor-pointer hover:border-brand-primary/30 transition-colors"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          {toggle.icon}
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-brand-text">{toggle.title}</div>
                            <div className="text-xs text-brand-textMuted mt-0.5">{toggle.desc}</div>
                          </div>
                        </div>
                        <div className={`w-11 h-6 shrink-0 rounded-full transition-colors relative ${toggle.checked ? toggle.activeBg : 'bg-white/15'}`}>
                          <div className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${toggle.checked ? 'translate-x-5' : 'translate-x-0'}`} />
                          <input
                            type="checkbox"
                            className="hidden"
                            checked={toggle.checked}
                            onChange={(e) => toggle.onChange(e.target.checked)}
                          />
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Media, Background, Live Preview & Sounds */}
            {activeTab === 'media' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div className="space-y-3">
                    <div className="text-sm font-semibold text-brand-text flex items-center gap-2">
                      <ImageIcon size={16} className="text-brand-primary" />
                      Logo Event
                    </div>
                    <div className="p-5 rounded-xl bg-brand-bgSubtle border border-dashed border-brand-primary/40 hover:border-brand-primary/70 transition-colors flex flex-col items-center justify-center min-h-[210px] gap-4">
                      {cfg.logoUrl ? (
                        <img src={toApiUrl(cfg.logoUrl)} className="h-24 object-contain" alt="logo" />
                      ) : (
                        <div className="text-brand-textDim text-sm">Belum ada logo</div>
                      )}
                      <div>
                        <input
                          ref={logoInputRef}
                          disabled={uploadingLogo}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload('logo', f); }}
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={uploadingLogo}
                          onClick={() => logoInputRef.current?.click()}
                          className="flex items-center gap-2"
                        >
                          {uploadingLogo ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                          <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="text-sm font-semibold text-brand-text flex items-center gap-2">
                      <Monitor size={16} className="text-brand-primary" />
                      Background Kiosk &amp; Display
                    </div>
                    <div className="p-4 rounded-xl bg-brand-bgSubtle border border-brand-border space-y-4">
                      <div className="flex flex-wrap gap-2">
                        {(['NONE', 'IMAGE', 'VIDEO'] as const).map((t) => (
                          <label
                            key={t}
                            className={`flex-1 flex items-center justify-center gap-2 p-2 rounded-lg cursor-pointer transition-colors border text-xs font-medium ${
                              cfg.backgroundType === t
                                ? 'bg-brand-primary/20 text-brand-primary border-brand-primary/50'
                                : 'bg-brand-surface text-brand-textMuted border-brand-border hover:text-brand-text'
                            }`}
                          >
                            <input
                              type="radio"
                              name="bgtype"
                              className="hidden"
                              checked={cfg.backgroundType === t}
                              onChange={() => { setCfg({ ...cfg, backgroundType: t }); schedulePreview({ backgroundType: t }); }}
                            />
                            <span>{t}</span>
                          </label>
                        ))}
                      </div>

                      <div className="relative min-h-[150px] rounded-lg overflow-hidden bg-black/30 flex items-center justify-center border border-brand-border">
                        {cfg.backgroundType === 'IMAGE' && cfg.backgroundImageUrl && (
                          <img src={toApiUrl(cfg.backgroundImageUrl)} className="w-full h-full object-cover absolute inset-0" alt="background preview" />
                        )}
                        {cfg.backgroundType === 'VIDEO' && cfg.backgroundVideoUrl && (
                          // eslint-disable-next-line jsx-a11y/media-has-caption
                          <video src={toApiUrl(cfg.backgroundVideoUrl)} className="w-full h-full object-cover absolute inset-0" controls loop muted />
                        )}
                        {(!cfg.backgroundType || cfg.backgroundType === 'NONE' || (cfg.backgroundType === 'IMAGE' && !cfg.backgroundImageUrl) || (cfg.backgroundType === 'VIDEO' && !cfg.backgroundVideoUrl)) && (
                          <div className="text-brand-textDim text-sm">No Background</div>
                        )}
                      </div>

                      <div>
                        <input
                          ref={bgInputRef}
                          disabled={uploadingBg}
                          type="file"
                          accept="image/*,video/*"
                          className="hidden"
                          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload('background', f); }}
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={uploadingBg}
                          onClick={() => bgInputRef.current?.click()}
                          className="w-full flex items-center justify-center gap-2"
                        >
                          {uploadingBg ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                          <span>{uploadingBg ? 'Uploading...' : 'Change Background'}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Broadcast Preview */}
                <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-brand-bgSubtle border border-brand-border">
                  <label className="flex items-center gap-3 cursor-pointer group">
                    <div className={`w-10 h-6 rounded-full transition-colors relative ${broadcastPreview ? 'bg-brand-primary' : 'bg-white/15'}`}>
                      <div className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${broadcastPreview ? 'translate-x-4' : 'translate-x-0'}`} />
                    </div>
                    <input
                      type="checkbox"
                      className="hidden"
                      checked={broadcastPreview}
                      onChange={(e) => {
                        const on = e.target.checked; setBroadcastPreview(on);
                        if (on && cfg) {
                          schedulePreview({
                            overlayOpacity: cfg.overlayOpacity,
                            backgroundType: cfg.backgroundType,
                            backgroundImageUrl: cfg.backgroundImageUrl,
                            backgroundVideoUrl: cfg.backgroundVideoUrl,
                          });
                        } else {
                          const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
                          if (token) fetch(`${apiBase()}/events/preview/clear`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => { });
                          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('theme:preview', { detail: null }));
                        }
                      }}
                    />
                    <div>
                      <span className="text-sm font-medium text-brand-text block">Live Preview (Broadcast)</span>
                      <span className="text-xs text-brand-textMuted">Kirim perubahan tampilan sementara ke semua layar display</span>
                    </div>
                  </label>

                  {broadcastPreview && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => { const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null; if (token) fetch(`${apiBase()}/events/preview/clear`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => { }); if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('theme:preview', { detail: null })); }}
                      className="flex items-center gap-2"
                    >
                      <EyeOff size={16} />
                      Stop Preview
                    </Button>
                  )}
                </div>

                {/* Lucky Draw Sounds */}
                <div className="space-y-4 rounded-xl bg-brand-bgSubtle p-4 sm:p-5 border border-brand-border">
                  <div>
                    <h3 className="text-base font-semibold text-brand-text flex items-center gap-2">
                      <Music size={18} className="text-brand-primary" />
                      Lucky Draw Sounds
                    </h3>
                    <p className="text-xs text-brand-textMuted mt-0.5">
                      Kustomisasi suara saat pengundian (.mp3 / .wav, maks 10MB).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {[
                      { id: 'roll', label: 'Rolling Sound', url: cfg.rollSoundUrl, default: '/sounds/roll.mp3' },
                      { id: 'tension', label: 'Tension Sound', url: cfg.tensionSoundUrl, default: '/sounds/tension.mp3' },
                      { id: 'win', label: 'Win Sound', url: cfg.winSoundUrl, default: '/sounds/win.mp3' },
                      { id: 'grandwin', label: 'Grand Win Sound', url: cfg.grandWinSoundUrl, default: '/sounds/grand-win.mp3' },
                    ].map((sound) => (
                      <div key={sound.id} className="p-3.5 rounded-xl bg-brand-surface border border-brand-border space-y-3">
                        <div className="flex justify-between items-center">
                          <Label className="text-brand-text">{sound.label}</Label>
                          {sound.url ? (
                            <span className="text-2xs bg-brand-primary/20 text-brand-primary px-2 py-0.5 rounded-full font-mono">Custom</span>
                          ) : (
                            <span className="text-2xs bg-brand-bgSubtle text-brand-textDim px-2 py-0.5 rounded-full font-mono border border-brand-border">Default</span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const audio = new Audio(toApiUrl(sound.url || sound.default));
                              audio.play().catch(e => console.warn('Preview failed', e));
                            }}
                            className="p-2 rounded-lg bg-brand-bgSubtle hover:bg-brand-primary/15 text-brand-textMuted hover:text-brand-primary transition-colors border border-brand-border"
                            title="Preview"
                          >
                            <Volume2 size={15} />
                          </button>
                          <div className="flex-1 min-w-0">
                            <div className="text-xs text-brand-textDim truncate font-mono">
                              {sound.url ? sound.url.split('/').pop() : sound.default.split('/').pop()}
                            </div>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <input
                            id={`sound-${sound.id}`}
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) uploadSound(sound.id, f);
                            }}
                          />
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={uploadingSound !== null}
                            onClick={() => document.getElementById(`sound-${sound.id}`)?.click()}
                            className="flex-1 text-xs h-8"
                          >
                            {uploadingSound === sound.id ? <Loader2 className="animate-spin" size={14} /> : <Upload size={14} />}
                            <span>{uploadingSound === sound.id ? '...' : 'Upload'}</span>
                          </Button>
                          {sound.url && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => resetSound(sound.id)}
                              className="text-brand-textMuted hover:text-brand-danger h-8 px-2"
                              title="Reset to Default"
                            >
                              <RotateCcw size={14} />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Guest Categories */}
            {activeTab === 'categories' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-base font-semibold text-brand-text flex items-center gap-2">
                    <Tag size={18} className="text-brand-primary" />
                    Kategori Tamu
                  </h3>
                  <p className="text-xs text-brand-textMuted mt-0.5">
                    Kelola label kategori tamu seperti Regular, VIP, VVIP, Media, dll.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {getCategories().map((cat) => {
                    const colorOpt = COLOR_OPTIONS.find(c => c.value === cat.color);
                    return (
                      <div
                        key={cat.value}
                        className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-brand-border bg-brand-bgSubtle"
                      >
                        <span className={`w-2.5 h-2.5 rounded-full ${colorOpt?.bg || 'bg-brand-textMuted'}`} />
                        <span className="text-sm text-brand-text">{cat.label}</span>
                        <span className="text-xs text-brand-textDim font-mono">({cat.value})</span>
                        <button
                          type="button"
                          onClick={() => removeCategory(cat.value)}
                          className="ml-0.5 p-0.5 rounded-full hover:bg-brand-danger/20 text-brand-textDim hover:text-brand-danger transition-colors"
                          title="Hapus kategori"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-4 border-t border-brand-border space-y-3">
                  <div className="text-sm font-medium text-brand-text">Tambah Kategori Baru</div>
                  <div className="flex flex-wrap gap-3 items-end">
                    <div className="flex-1 min-w-[130px]">
                      <label className="block text-xs text-brand-textMuted mb-1">Value (ID)</label>
                      <Input
                        value={newCatValue}
                        onChange={(e) => setNewCatValue(e.target.value.toUpperCase())}
                        placeholder="VVIP"
                        className="text-sm"
                      />
                    </div>
                    <div className="flex-1 min-w-[130px]">
                      <label className="block text-xs text-brand-textMuted mb-1">Label</label>
                      <Input
                        value={newCatLabel}
                        onChange={(e) => setNewCatLabel(e.target.value)}
                        placeholder="VVIP Guest"
                        className="text-sm"
                      />
                    </div>
                    <div className="min-w-[120px]">
                      <label className="block text-xs text-brand-textMuted mb-1">Warna</label>
                      <select
                        value={newCatColor}
                        onChange={(e) => setNewCatColor(e.target.value)}
                        className="control h-10 w-full rounded-lg border border-brand-border bg-brand-surface px-3 text-sm text-brand-text focus:border-brand-primary focus:outline-none"
                      >
                        {COLOR_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value} className="bg-brand-bgElevated">
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={addCategory}
                      disabled={!newCatValue.trim() || !newCatLabel.trim()}
                      className="flex items-center gap-1 h-10"
                    >
                      <Plus size={15} />
                      Tambah
                    </Button>
                  </div>
                </div>

                <div className="pt-4 border-t border-brand-border">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setCfg({ ...cfg!, customCategories: [...DEFAULT_CATEGORIES] })}
                    className="text-brand-textMuted hover:text-brand-text"
                  >
                    Reset ke Default
                  </Button>
                </div>
              </div>
            )}

            {/* TAB 4: Danger Zone */}
            {activeTab === 'danger' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-brand-danger/30 bg-brand-danger/5 p-5 space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-brand-danger flex items-center gap-2">
                      <AlertTriangle size={18} />
                      Zona Berbahaya
                    </h3>
                    <p className="text-xs text-brand-textMuted mt-1">
                      Aksi di bawah bersifat permanen untuk event aktif saat ini. Pastikan data sudah di-export sebelum menghapus.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-brand-border bg-brand-surface p-4 flex flex-col justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-brand-text">Purge Guests</div>
                        <p className="text-xs text-brand-textMuted mt-1">
                          Hapus semua data tamu dan riwayat check-in pada event aktif (konfigurasi event tetap aman).
                        </p>
                      </div>
                      <Button
                        onClick={() => purge(false)}
                        disabled={purging}
                        size="sm"
                        variant="secondary"
                        className="w-fit flex items-center gap-2"
                      >
                        <Trash2 size={15} />
                        {purging ? 'Processing...' : 'Purge Guests'}
                      </Button>
                    </div>

                    <div className="rounded-xl border border-brand-danger/30 bg-brand-surface p-4 flex flex-col justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-brand-danger">Reset All Data</div>
                        <p className="text-xs text-brand-textMuted mt-1">
                          Hapus seluruh tamu, riwayat check-in, hadiah, dan souvenir event aktif.
                        </p>
                      </div>
                      <Button
                        onClick={() => purge(true)}
                        disabled={purging}
                        size="sm"
                        variant="danger"
                        className="w-fit flex items-center gap-2"
                      >
                        <AlertTriangle size={15} />
                        {purging ? 'Processing...' : 'Reset All'}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Footer Save Bar */}
            {activeTab !== 'danger' && (
              <div className="pt-5 border-t border-brand-border flex justify-end">
                <Button
                  onClick={save}
                  disabled={saving}
                  size="md"
                  className="flex items-center gap-2 min-w-[150px] justify-center"
                >
                  {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
                  {saving ? 'Menyimpan...' : 'Save Changes'}
                </Button>
              </div>
            )}
          </Card>
        </div>
      </div>
    </RequireAuth>
  );
}

import { Type, Calendar, Clock, MapPin, Settings2, Image as ImageIcon, Monitor, Upload, Loader2, EyeOff, Save, Trash2, AlertTriangle, Gift, Dices, Package, UserCog, Trophy, ChevronRight, Camera, Users, UserCheck, Tag, X, Plus, Mail, Music, RotateCcw, Volume2, UserPlus } from 'lucide-react';
import Link from 'next/link';
