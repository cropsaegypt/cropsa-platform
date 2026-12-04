import React, { useState } from 'react';
import { useStore } from '../context/Store';
import { Application, ApplicationStatus, STATUS_ARABIC } from '../types';
import { X, Phone, Calendar, FileText, Send, Check, AlertTriangle, Building2 } from 'lucide-react';

const MISSING_PAPER_OPTIONS = [
  'بطاقة الرقم القومي',
  'إيصال مرافق حديث',
  'حيازة زراعية',
  'سجل تجاري',
  'إثبات دخل',
  'شيكات / إيصالات أمانة',
  'أصل عقد التمويل'
];

const CHANNEL_LABELS: Record<string, string> = {
  PORTAL: 'عبر بوابة الشركة',
  WHATSAPP: 'واتساب',
  EMAIL: 'بريد إلكتروني',
  WHATSAPP_AND_EMAIL: 'واتساب وبريد إلكتروني'
};

const toDateInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

interface ContactModalProps {
  app: Application;
  onClose: () => void;
}

export const ClientContactModal: React.FC<ContactModalProps> = ({ app, onClose }) => {
  const { currentUser, updateApplication } = useStore();
  const [branch, setBranch] = useState<'CHOOSE' | 'NOT_READY' | 'READY'>('CHOOSE');
  const [missingPaper, setMissingPaper] = useState<string>('');
  const [paperNote, setPaperNote] = useState<string>('');
  const [followUpDate, setFollowUpDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toDateInput(d);
  });
  const [followUpTime, setFollowUpTime] = useState<string>('12:00');
  const [error, setError] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const saveNotReady = async () => {
    if (!followUpDate) {
      setError('اختار ميعاد المتابعة الأول');
      return;
    }
    const parsed = new Date(`${followUpDate}T${followUpTime || '12:00'}:00`);
    if (isNaN(parsed.getTime())) {
      setError('ميعاد المتابعة غير صحيح');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      const nowStr = new Date().toISOString();
      const noteParts: string[] = [];
      if (missingPaper) noteParts.push(`الورق الناقص: ${missingPaper}`);
      if (paperNote.trim()) noteParts.push(paperNote.trim());
      const followUpNote = noteParts.join(' — ') || 'متابعة استكمال أوراق العميل';
      const historyEntry = {
        action: 'FOLLOW_UP',
        timestamp: nowStr,
        performedBy: currentUser.id,
        performedByName: currentUser.name,
        details: `📞 تم التواصل مع العميل — العميل غير جاهز ومتوقف لحد استكمال الورق. ${followUpNote} | ميعاد المتابعة: ${parsed.toLocaleString('ar-EG', { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
      };
      await updateApplication(app.id, {
        needsFollowUp: true,
        followUpType: 'SCHEDULED',
        followUpDate: parsed.toISOString(),
        followUpNote,
        followUpBy: currentUser.id,
        followUpByName: currentUser.name,
        history: [historyEntry, ...(app.history || [])]
      });
      onClose();
    } catch (e) {
      setError('حصل خطأ أثناء الحفظ، جرّب تاني');
    } finally {
      setIsSaving(false);
    }
  };

  const saveReady = async () => {
    setIsSaving(true);
    setError('');
    try {
      const nowStr = new Date().toISOString();
      const historyEntry = {
        action: ApplicationStatus.FINANCING_ENTITY,
        timestamp: nowStr,
        performedBy: currentUser.id,
        performedByName: currentUser.name,
        details: '✅ تم التواصل مع العميل — العميل جاهز، تم نقله إلى مرحلة جهات التمويل'
      };
      await updateApplication(app.id, {
        status: ApplicationStatus.FINANCING_ENTITY,
        needsFollowUp: false,
        followUpDate: undefined,
        followUpNote: undefined,
        followUpType: undefined,
        lastStageDate: nowStr,
        history: [historyEntry, ...(app.history || [])]
      });
      onClose();
    } catch (e) {
      setError('حصل خطأ أثناء الحفظ، جرّب تاني');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-gradient-to-r from-indigo-900 to-sky-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="p-2 bg-white/10 rounded-xl">
              <Phone className="h-5 w-5 text-amber-300" />
            </span>
            <div>
              <h3 className="text-base font-black">التواصل مع العميل</h3>
              <p className="text-[11px] text-indigo-200">سجّل نتيجة المكالمة: العميل مش جاهز ولا جاهز للإرسال لجهة التمويل</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-white/10 rounded-full cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 bg-slate-50 border-b border-slate-100 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-sm text-slate-900">{app.clientName}</span>
            <span className="font-mono text-xs text-emerald-700 font-black">{Number(app.requestedAmount || 0).toLocaleString()} ج.م</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-600 flex-wrap">
            {app.phoneNumber && (
              <a href={`tel:${app.phoneNumber}`} className="flex items-center gap-1 text-blue-700 font-mono font-bold">
                <Phone className="h-3 w-3" />
                {app.phoneNumber}
              </a>
            )}
            <span className="font-bold">المرحلة الحالية: {STATUS_ARABIC[app.status] || app.status}</span>
          </div>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto">
          {error && (
            <div className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" />
              {error}
            </div>
          )}

          {branch === 'CHOOSE' && (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setBranch('NOT_READY')}
                className="w-full text-right p-3.5 rounded-2xl border-2 border-amber-300 bg-amber-50 hover:bg-amber-100 transition-colors cursor-pointer space-y-1"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  <span className="font-black text-sm text-amber-950">العميل مش جاهز</span>
                </div>
                <p className="text-[11px] text-amber-900 font-bold leading-relaxed">
                  العميل يفضل في مكانه ومش هيتحرك. تكتب الورق الناقص (اختياري) وتحدد ميعاد متابعة يدخل أجندة المتابعات.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setBranch('READY')}
                className="w-full text-right p-3.5 rounded-2xl border-2 border-emerald-300 bg-emerald-50 hover:bg-emerald-100 transition-colors cursor-pointer space-y-1"
              >
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-700" />
                  <span className="font-black text-sm text-emerald-950">العميل جاهز</span>
                </div>
                <p className="text-[11px] text-emerald-900 font-bold leading-relaxed">
                  الطلب ينتقل لمرحلة «جهات التمويل» وهناك تختار جهة التمويل والبرنامج وتبعته.
                </p>
              </button>
            </div>
          )}

          {branch === 'NOT_READY' && (
            <div className="space-y-3">
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] font-bold text-amber-900">
                العميل هيفضل في مرحلة «{STATUS_ARABIC[app.status] || app.status}» ومش هيتحرك لحد ما تسجّل إنه جاهز.
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-black text-slate-700 flex items-center gap-1">
                  <FileText className="h-3.5 w-3.5 text-slate-500" />
                  الورق الناقص (اختياري)
                </label>
                <div className="flex items-center gap-1 flex-wrap">
                  {MISSING_PAPER_OPTIONS.map((paper) => (
                    <button
                      key={paper}
                      type="button"
                      onClick={() => setMissingPaper(prev => (prev === paper ? '' : paper))}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        missingPaper === paper
                          ? 'bg-amber-600 text-white border-amber-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {paper}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={paperNote}
                  onChange={(e) => setPaperNote(e.target.value)}
                  placeholder="أو اكتب أي ملاحظة على الورق الناقص..."
                  className="w-full mt-1.5 px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-black text-slate-700 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-slate-500" />
                    ميعاد المتابعة
                  </label>
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400 font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black text-slate-700">الساعة</label>
                  <input
                    type="time"
                    value={followUpTime}
                    onChange={(e) => setFollowUpTime(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400 font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { label: 'بكرة', days: 1 },
                  { label: 'بعد 3 أيام', days: 3 },
                  { label: 'بعد أسبوع', days: 7 }
                ].map((quick) => (
                  <button
                    key={quick.label}
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + quick.days);
                      setFollowUpDate(toDateInput(d));
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    {quick.label}
                  </button>
                ))}
              </div>

              <div className="text-[11px] font-bold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                ميعاد المتابعة هينزل في «أجندة متابعات الحالة» تلقائيًا.
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={saveNotReady}
                  className="flex-1 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-black text-xs px-3 py-2.5 rounded-xl cursor-pointer"
                >
                  {isSaving ? 'جاري الحفظ...' : 'تأكيد: العميل مش جاهز'}
                </button>
                <button
                  type="button"
                  onClick={() => { setBranch('CHOOSE'); setError(''); }}
                  className="px-3 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  رجوع
                </button>
              </div>
            </div>
          )}

          {branch === 'READY' && (
            <div className="space-y-3">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-[11px] font-bold text-emerald-900">
                الطلب هينتقل من «{STATUS_ARABIC[app.status] || app.status}» إلى مرحلة «جهات التمويل»، وبعدها تختار الجهة والبرنامج وتعلّم الإرسال.
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={saveReady}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-xs px-3 py-2.5 rounded-xl cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Send className="h-3.5 w-3.5" />
                  {isSaving ? 'جاري النقل...' : 'تأكيد: جاهز — انقله لجهات التمويل'}
                </button>
                <button
                  type="button"
                  onClick={() => { setBranch('CHOOSE'); setError(''); }}
                  className="px-3 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  رجوع
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface SendModalProps {
  app: Application;
  onClose: () => void;
}

export const SendToEntityModal: React.FC<SendModalProps> = ({ app, onClose }) => {
  const { currentUser, companies, financingPrograms, updateApplication } = useStore();
  const [companyId, setCompanyId] = useState<string>(app.companyId || '');
  const [programId, setProgramId] = useState<string>(app.selectedProgramId || '');
  const [error, setError] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const company = (companies || []).find(c => c.id === companyId);
  const programs = (financingPrograms || []).filter(p => p.companyId === companyId && p.active !== false);
  const program = programs.find(p => p.id === programId);
  const channelLabel = company ? (CHANNEL_LABELS[company.receivingChannel || 'PORTAL'] || 'عبر بوابة الشركة') : '';
  const channelTarget = company
    ? (company.dispatchEmail || company.whatsappNumber || company.email || company.phone || '')
    : '';

  const handleConfirm = async () => {
    if (!company) {
      setError('اختار جهة التمويل الأول');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      const nowStr = new Date().toISOString();
      const methodLabel = `${channelLabel}${channelTarget ? ' — ' + channelTarget : ''}`;
      const historyEntry = {
        action: 'SENT_TO_ENTITY',
        timestamp: nowStr,
        performedBy: currentUser.id,
        performedByName: currentUser.name,
        details: `📤 تم تسجيل إرسال الطلب إلى جهة التمويل: ${company.name}${program ? ' | البرنامج: ' + program.name : ''} | طريقة الإرسال: ${methodLabel}`
      };
      await updateApplication(app.id, {
        companyId: company.id,
        companyName: company.name,
        assignedCompanyIds: [company.id],
        isUnknownCompany: false,
        selectedProgramId: program ? program.id : undefined,
        selectedProgramName: program ? program.name : app.selectedProgramName,
        programInterestRate: program ? program.interestRate : app.programInterestRate,
        programAdminFeePercent: program ? program.adminFeePercent : app.programAdminFeePercent,
        entitySentAt: nowStr,
        entitySentByName: currentUser.name,
        entitySendMethod: methodLabel,
        lastStageDate: nowStr,
        history: [historyEntry, ...(app.history || [])]
      });
      onClose();
    } catch (e) {
      setError('حصل خطأ أثناء الحفظ، جرّب تاني');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-gradient-to-r from-emerald-900 to-teal-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="p-2 bg-white/10 rounded-xl">
              <Building2 className="h-5 w-5 text-amber-300" />
            </span>
            <div>
              <h3 className="text-base font-black">إرسال الطلب لجهة التمويل</h3>
              <p className="text-[11px] text-emerald-200">{app.clientName}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-white/10 rounded-full cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto">
          {error && (
            <div className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" />
              {error}
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[11px] font-black text-slate-700">جهة التمويل</label>
            <select
              value={companyId}
              onChange={(e) => { setCompanyId(e.target.value); setProgramId(''); }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
            >
              <option value="">اختار جهة التمويل...</option>
              {(companies || []).filter(c => c.status !== 'SUSPENDED').map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-black text-slate-700">برنامج التمويل (اختياري)</label>
            <select
              value={programId}
              onChange={(e) => setProgramId(e.target.value)}
              disabled={!companyId}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold disabled:bg-slate-50 disabled:text-slate-400"
            >
              <option value="">بدون برنامج محدد</option>
              {programs.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          {company && (
            <div className="text-[11px] font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 space-y-1">
              <div>طريقة الإرسال المسجلة للجهة: <span className="text-slate-900">{channelLabel}</span></div>
              {channelTarget && <div>جهة الاتصال: <span className="font-mono text-slate-900">{channelTarget}</span></div>}
            </div>
          )}

          <div className="text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
            التأكيد هنا بيسجّل الإرسال في سجل الطلب بس. المنظومة مش بتبعت إيميل ولا رسالة للبنك بنفسها.
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={isSaving || !company}
              onClick={handleConfirm}
              className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-xs px-3 py-2.5 rounded-xl cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Send className="h-3.5 w-3.5" />
              {isSaving ? 'جاري التسجيل...' : 'تأكيد الإرسال للجهة'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
