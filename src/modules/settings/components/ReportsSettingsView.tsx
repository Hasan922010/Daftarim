import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Lock, ShieldCheck, Upload } from 'lucide-react';
import { useAuthStore } from '@/modules/auth';
import {
  analyticsService,
  backupService,
  exportDailyZReportPdf,
  exportToExcel,
} from '@/modules/reports';
import { useSettingsStore, type ReminderTone, type ThemeMode } from '@/modules/settings';
import { localize, type ScriptMode } from '@/shared/lib/i18n';
import type { UserRole } from '@/shared/types/common';
import { Button, Card, Input, Modal, Select, useToast } from '@/shared/ui/primitives';

export function ReportsSettingsView({
  onDataChanged,
  section = 'both',
}: {
  onDataChanged: () => void;
  section?: 'reports' | 'settings' | 'both';
}) {
  const { settings, update } = useSettingsStore();
  const { profile, lock, switchRole, setStaffPin } = useAuthStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [staffPinInput, setStaffPinInput] = useState('');
  const { showToast } = useToast();

  const role = profile?.role ?? 'owner';
  const L = (text: string) => localize(text, settings.script);

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await backupService.importJson(text);
      showToast(L('Zaxira nusxa muvaffaqiyatli tiklandi'), 'success');
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : L("Fayl formati noto'g'ri"), 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleRoleChange = async (nextRole: UserRole) => {
    if (role === 'staff' && nextRole === 'owner') {
      setPinInput('');
      setPinModalOpen(true);
      return;
    }
    await switchRole(nextRole);
  };

  const handleConfirmOwnerPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await switchRole('owner', pinInput);
    if (!ok) {
      showToast(L("PIN kod noto'g'ri"), 'error');
      return;
    }
    setPinModalOpen(false);
    setPinInput('');
    showToast(L("Do'kon egasi rejimi yoqildi"), 'success');
  };

  const showReports = section === 'reports' || section === 'both';
  const showSettings = section === 'settings' || section === 'both';

  return (
    <div className="space-y-4">
      {showReports && role === 'owner' && (
        <Card className="space-y-3">
          <h3 className="font-semibold">{L('Hisobotlar va Zaxira')}</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              onClick={async () => {
                const name = await exportToExcel();
                showToast(`${L('Saqlandi')}: ${name}`, 'success');
              }}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              Excel (.xlsx)
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                const sum = await analyticsService.getDashboardSummary();
                const name = await exportDailyZReportPdf(profile?.shopName ?? settings.shopName, sum);
                showToast(`${L('Saqlandi')}: ${name}`, 'success');
              }}
            >
              <FileText className="h-4 w-4 text-rose-600" />
              {L('PDF Z-Hisobot')}
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                const { fileName } = await backupService.exportJson();
                showToast(`Backup: ${fileName}`, 'success');
              }}
            >
              <Download className="h-4 w-4" />
              JSON Backup
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" />
              {L('Tiklash (JSON)')}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => void handleImportJson(e)}
            />
          </div>
        </Card>
      )}

      {showReports && role === 'staff' && (
        <Card>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {L("Hisobotlar va eksport faqat do'kon egasi uchun ruxsat etilgan.")}
          </p>
        </Card>
      )}

      {showSettings && (
        <Card className="space-y-3">
        <h3 className="font-semibold">{role === 'owner' ? L('Sozlamalar') : L('Kirish va Rol')}</h3>
        {role === 'owner' ? (
          <>
            <Select
              label={L('Mavzu')}
              value={settings.theme}
              onChange={(e) => void update({ theme: e.target.value as ThemeMode })}
            >
              <option value="light">{L('Yorug‘')}</option>
              <option value="dark">{L('Tungi')}</option>
              <option value="system">{L('Tizim')}</option>
            </Select>

            <div className="grid grid-cols-2 gap-2.5">
              <Select
                label={L('Yozuv alifbosi')}
                value={settings.script}
                onChange={(e) => void update({ script: e.target.value as ScriptMode })}
              >
                <option value="latn">Lotin</option>
                <option value="cyrl">Кирилл</option>
              </Select>

              <Select
                label={L('Eslatma ohangi')}
                value={settings.reminderTone}
                onChange={(e) => void update({ reminderTone: e.target.value as ReminderTone })}
              >
                <option value="soft">{L('Yumshoq (hurmat)')}</option>
                <option value="neutral">{L('Neytral')}</option>
                <option value="strict">{L("Qat'iy")}</option>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Select
                label={L('Ovozli javob (TTS)')}
                value={settings.ttsEnabled ? 'on' : 'off'}
                onChange={(e) => void update({ ttsEnabled: e.target.value === 'on' })}
              >
                <option value="on">{L('Yoqilgan')}</option>
                <option value="off">{L('O‘chirilgan')}</option>
              </Select>

              <Select
                label={L('Foydalanuvchi roli')}
                value={role}
                onChange={(e) => void handleRoleChange(e.target.value as UserRole)}
              >
                <option value="owner">{L('Do‘kon egasi')}</option>
                <option value="staff">{L('Sotuvchi')}</option>
              </Select>
            </div>

            <Input
              label={L('AI Proxy URL (ixtiyoriy, V2)')}
              value={settings.aiProxyUrl}
              onChange={(e) => void update({ aiProxyUrl: e.target.value })}
              placeholder="https://.../functions/v1/ai-agent"
            />

            <div className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-800">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    label={L(
                      profile?.staffPinHash
                        ? "Sotuvchi PIN kodi (o'rnatilgan)"
                        : 'Sotuvchi PIN kodi (alohida kirish)'
                    )}
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="6 raqam"
                    value={staffPinInput}
                    onChange={(e) => setStaffPinInput(e.target.value)}
                  />
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await setStaffPin(staffPinInput);
                      setStaffPinInput('');
                      showToast(L('Sotuvchi PIN kodi saqlandi'), 'success');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : L("Xatolik yuz berdi"), 'error');
                    }
                  }}
                >
                  {L('Saqlash')}
                </Button>
                {profile?.staffPinHash && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await setStaffPin(null);
                      showToast(L("Sotuvchi PIN kodi o'chirildi"), 'info');
                    }}
                  >
                    {L("O'chirish")}
                  </Button>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-2.5">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {L("Sotuvchi rejimida hisobotlar, narx o'zgartirish va sozlamalar yopiq.")}
            </p>
            <Button variant="secondary" className="w-full" onClick={() => void handleRoleChange('owner')}>
              <ShieldCheck className="h-4 w-4" />
              {L("Do'kon egasiga o'tish (PIN)")}
            </Button>
          </div>
        )}

        <Button variant="danger" className="w-full" onClick={lock}>
          <Lock className="h-4 w-4" />
          {L('Ilovani qulflash (PIN)')}
        </Button>
      </Card>
      )}

      <Modal
        open={pinModalOpen}
        title={L("Do'kon egasi PIN kodi")}
        onClose={() => setPinModalOpen(false)}
      >
        <form className="space-y-3" onSubmit={(e) => void handleConfirmOwnerPin(e)}>
          <Input
            label={L('6 raqamli PIN kod')}
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            autoFocus
            required
          />
          <Button type="submit" className="w-full">
            {L('Tasdiqlash')}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
