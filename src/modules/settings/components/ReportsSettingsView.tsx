import { useRef } from 'react';
import { Download, FileSpreadsheet, FileText, Lock, Moon, Sun, Upload } from 'lucide-react';
import { useAuthStore } from '@/modules/auth';
import {
  analyticsService,
  backupService,
  exportDailyZReportPdf,
  exportToExcel,
} from '@/modules/reports';
import { useSettingsStore, type ReminderTone } from '@/modules/settings';
import type { ScriptMode } from '@/shared/lib/i18n';
import type { UserRole } from '@/shared/types/common';
import { Button, Card, Input, Select, useToast } from '@/shared/ui/primitives';

export function ReportsSettingsView({ onDataChanged }: { onDataChanged: () => void }) {
  const { settings, update } = useSettingsStore();
  const { profile, lock, switchRole } = useAuthStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await backupService.importJson(text);
      showToast('Zaxira nusxa muvaffaqiyatli tiklandi', 'success');
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Fayl formati noto'g'ri", 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <h3 className="font-semibold">Hisobotlar va Zaxira</h3>
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            variant="secondary"
            onClick={async () => {
              const name = await exportToExcel();
              showToast(`Saqlandi: ${name}`, 'success');
            }}
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Excel (.xlsx)
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              const sum = await analyticsService.getDashboardSummary();
              const name = exportDailyZReportPdf(profile?.shopName ?? settings.shopName, sum);
              showToast(`Saqlandi: ${name}`, 'success');
            }}
          >
            <FileText className="h-4 w-4 text-rose-600" />
            PDF Z-Hisobot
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
            Tiklash (JSON)
          </Button>
          <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={(e) => void handleImportJson(e)} />
        </div>
      </Card>

      <Card className="space-y-3">
        <h3 className="font-semibold">Sozlamalar</h3>
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm">Mavzu (Yorug‘ / Tungi)</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void update({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
          >
            {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {settings.theme === 'dark' ? 'Yorug‘' : 'Tungi'}
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Select
            label="Yozuv alifbosi"
            value={settings.script}
            onChange={(e) => void update({ script: e.target.value as ScriptMode })}
          >
            <option value="latn">Lotin</option>
            <option value="cyrl">Кирилл</option>
          </Select>

          <Select
            label="Eslatma ohangi"
            value={settings.reminderTone}
            onChange={(e) => void update({ reminderTone: e.target.value as ReminderTone })}
          >
            <option value="soft">Yumshoq (hurmat)</option>
            <option value="neutral">Neytral</option>
            <option value="strict">Qat'iy</option>
          </Select>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Select
            label="Ovozli javob (TTS)"
            value={settings.ttsEnabled ? 'on' : 'off'}
            onChange={(e) => void update({ ttsEnabled: e.target.value === 'on' })}
          >
            <option value="on">Yoqilgan</option>
            <option value="off">O‘chirilgan</option>
          </Select>

          <Select
            label="Foydalanuvchi roli"
            value={profile?.role ?? 'owner'}
            onChange={(e) => void switchRole(e.target.value as UserRole)}
          >
            <option value="owner">Do‘kon egasi</option>
            <option value="staff">Sotuvchi</option>
          </Select>
        </div>

        <Input
          label="AI Proxy URL (ixtiyoriy, V2)"
          value={settings.aiProxyUrl}
          onChange={(e) => void update({ aiProxyUrl: e.target.value })}
          placeholder="https://.../functions/v1/ai-agent"
        />

        <Button variant="danger" className="w-full" onClick={lock}>
          <Lock className="h-4 w-4" />
          Ilovani qulflash (PIN)
        </Button>
      </Card>
    </div>
  );
}
