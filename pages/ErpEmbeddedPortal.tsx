import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FilePlus2,
  ListChecks,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Send,
  Upload,
  X,
  Phone,
  UserCheck,
  Building2,
  MessageSquare,
  Paperclip,
  RefreshCw,
  ShieldAlert,
  Search,
  FileText,
  Download,
  Eye,
  History,
  Filter,
  Trash2,
  LayoutGrid,
  Columns,
  ChevronRight,
  ChevronLeft
} from 'lucide-react';
import { useStore } from '../context/Store';
import { Application, ApplicationDocument, ApplicationStatus, STATUS_ARABIC } from '../types';
import { getLastUpdateTimestamp, isApplicationFinalized, getClientTypeBadge } from '../utils/businessDays';
import { downloadMergedApplicationPdf } from '../utils/pdfBundle';
import { compressImage } from '../utils/imageCompression';

interface ErpCustomerLite {
  id: string;
  name: string;
  phone: string;
  nationalId?: string;
  governorate?: string;
  expectedValue?: number;
}

export const ErpEmbeddedPortal: React.FC = () => {
  const {
    applications,
    clients,
    companies,
    workflowStages,
    applicationQuestions,
    salesRepresentatives,
    createApplication,
    addApplicationComment,
    uploadApplicationDocument,
    refreshCloudData,
    syncSalesRepresentativesBatch
  } = useStore();

  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const initialMode = (params.get('mode') === 'tracker' ? 'tracker' : 'submit') as 'submit' | 'tracker';

  const [activeTab, setActiveTab] = useState<'submit' | 'tracker'>(initialMode);
  const [repId, setRepId] = useState<string>(params.get('repId') || 'erp_rep');
  const [repName, setRepName] = useState<string>(params.get('repName') || 'موظف مبيعات');
  const [repRole, setRepRole] = useState<string>(params.get('repRole') || 'SALES_REP');

  // ERP Customers list synced from parent ERP window
  const [erpCustomers, setErpCustomers] = useState<ErpCustomerLite[]>([]);
  const [customerSearchQuery, setCustomerSearchQuery] = useState<string>('');
  const [selectedErpCustomer, setSelectedErpCustomer] = useState<ErpCustomerLite | null>(() => {
    const cName = params.get('clientName');
    const cPhone = params.get('clientPhone');
    if (cName) {
      return {
        id: params.get('clientId') || `erp_c_${Date.now()}`,
        name: cName,
        phone: cPhone || '',
        nationalId: params.get('clientNationalId') || '',
        governorate: params.get('governorate') || 'القاهرة',
        expectedValue: Number(params.get('expectedValue')) || 50000
      };
    }
    return null;
  });

  // Submit Form State
  const [clientName, setClientName] = useState<string>(params.get('clientName') || '');
  const [clientNationalId, setClientNationalId] = useState<string>(params.get('clientNationalId') || '');
  const [phoneNumber, setPhoneNumber] = useState<string>(params.get('clientPhone') || '');
  const [governorate, setGovernorate] = useState<string>(params.get('governorate') || 'القاهرة');
  const [profession, setProfession] = useState<'MERCHANT' | 'FARMER' | 'FARM_OWNER' | 'EQUIPMENT_OWNER'>('FARMER');
  const [requestedAmount, setRequestedAmount] = useState<number>(Number(params.get('expectedValue')) || 50000);
  const [durationMonths, setDurationMonths] = useState<number>(12);
  const [driveLink, setDriveLink] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [customAnswers, setCustomAnswers] = useState<Record<string, any>>({});
  const [stagedDocs, setStagedDocs] = useState<Array<{ title: string; fileName: string; fileType: string; dataUrl: string }>>([]);
  const [confirmDuplicateSubmit, setConfirmDuplicateSubmit] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitSuccess, setSubmitSuccess] = useState<string>('');
  const [submitError, setSubmitError] = useState<string>('');

  // Tracker Filters & Details State
  const [trackerSearch, setTrackerSearch] = useState<string>(params.get('focusClient') || '');
  const [trackerStageFilter, setTrackerStageFilter] = useState<string>('ALL');
  const [trackerCompanyFilter, setTrackerCompanyFilter] = useState<string>('ALL');
  const [trackerUpdateFilter, setTrackerUpdateFilter] = useState<'ALL' | 'UPDATED' | 'STALE'>('ALL');
  const [trackerRepFilter, setTrackerRepFilter] = useState<string>('ALL');
  const [trackerViewMode, setTrackerViewMode] = useState<'kanban' | 'grid'>('kanban');
  const kanbanScrollRef = useRef<HTMLDivElement>(null);
  const isDraggingKanban = useRef(false);
  const dragStartX = useRef(0);
  const dragStartScrollLeft = useRef(0);

  const [selectedCase, setSelectedCase] = useState<Application | null>(null);
  const [previewDoc, setPreviewDoc] = useState<ApplicationDocument | null>(null);
  const [replyText, setReplyText] = useState<string>('');
  const [isSendingReply, setIsSendingReply] = useState<boolean>(false);
  const [isUploadingDoc, setIsUploadingDoc] = useState<boolean>(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [docTitle, setDocTitle] = useState<string>('');

  const isAdminInErp = useMemo(() => {
    const r = (repRole || '').toUpperCase().trim();
    return ['SUPERADMIN', 'SUPER_ADMIN', 'ADMIN', 'SALESMANAGER', 'SALES_MANAGER', 'GENERAL_MANAGER', 'EXECUTIVE'].includes(r);
  }, [repRole]);

  // Listen to ERP parent window postMessage
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'ERP_INIT') {
        if (e.data.repId) setRepId(String(e.data.repId));
        if (e.data.repName) setRepName(String(e.data.repName));
        if (e.data.repRole) setRepRole(String(e.data.repRole));
        if (e.data.mode === 'submit' || e.data.mode === 'tracker') setActiveTab(e.data.mode);

        if (Array.isArray(e.data.erpCustomers)) {
          setErpCustomers(e.data.erpCustomers);
        }
        if (Array.isArray(e.data.erpEmployees)) {
          syncSalesRepresentativesBatch(e.data.erpEmployees);
        }

        if (e.data.customer) {
          const c = e.data.customer;
          const lite: ErpCustomerLite = {
            id: c.id || `erp_c_${Date.now()}`,
            name: c.name || '',
            phone: c.phone || '',
            nationalId: c.nationalId || '',
            governorate: c.governorate || 'القاهرة',
            expectedValue: Number(c.expectedValue) || 50000
          };
          setSelectedErpCustomer(lite);
          setClientName(lite.name);
          setPhoneNumber(lite.phone);
          setClientNationalId(lite.nationalId || '');
          setGovernorate(lite.governorate || 'القاهرة');
          setRequestedAmount(lite.expectedValue || 50000);
          if (e.data.mode === 'tracker' && lite.name) {
            setTrackerSearch(lite.name);
          }
        } else if (e.data.mode === 'submit' && !params.get('clientName')) {
          setSelectedErpCustomer(null);
          setClientName('');
          setPhoneNumber('');
          setClientNationalId('');
        }
      }
    };
    window.addEventListener('message', onMsg);

    if (repName && repName !== 'موظف مبيعات') {
      syncSalesRepresentativesBatch([repName]);
    }
    refreshCloudData();
    return () => window.removeEventListener('message', onMsg);
  }, []);

  useEffect(() => {
    if (selectedCase) {
      const updated = applications.find(a => a.id === selectedCase.id);
      if (updated) setSelectedCase(updated);
    }
  }, [applications]);

  useEffect(() => {
    const focusName = params.get('focusClient');
    if (focusName && applications.length > 0 && !selectedCase) {
      const norm = (s?: string) => (s || '').trim().toLowerCase();
      const found = applications.find(a => norm(a.clientName) === norm(focusName));
      if (found) setSelectedCase(found);
    }
  }, [applications]);

  const getStageLabel = (status: string) => {
    return workflowStages.find(s => s.key === status)?.label || STATUS_ARABIC[status] || status;
  };

  // Autocomplete matching ERP customers (requires >= 2 chars)
  const autocompleteCustomers = useMemo(() => {
    const q = customerSearchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const pool = erpCustomers.length > 0
      ? erpCustomers
      : clients.map(c => ({
          id: c.id,
          name: c.name,
          phone: c.phoneNumber || '',
          nationalId: c.nationalId,
          governorate: c.governorate,
          expectedValue: c.totalApprovedAmount || 50000
        }));

    return pool
      .filter(c =>
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.includes(q)) ||
        (c.nationalId && c.nationalId.includes(q))
      )
      .slice(0, 12);
  }, [customerSearchQuery, erpCustomers, clients]);

  const handleSelectAutocompleteCustomer = (cust: ErpCustomerLite) => {
    setSelectedErpCustomer(cust);
    setClientName(cust.name);
    setPhoneNumber(cust.phone || '');
    setClientNationalId(cust.nationalId || '');
    setGovernorate(cust.governorate || 'القاهرة');
    setRequestedAmount(cust.expectedValue || 50000);
    setCustomerSearchQuery('');
    setConfirmDuplicateSubmit(false);
    setSubmitError('');
  };

  // Detect duplicate / existing applications for selected client
  const duplicateExistingApps = useMemo(() => {
    if (!selectedErpCustomer) return [];
    const norm = (s?: string) => (s || '').trim().toLowerCase().replace(/[أإآا]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
    const ph = (selectedErpCustomer.phone || '').replace(/\D/g, '').slice(-9);
    const nid = (selectedErpCustomer.nationalId || '').replace(/\D/g, '');
    const targetName = norm(selectedErpCustomer.name);

    return applications.filter(app => {
      if (nid.length === 14 && app.clientNationalId === nid) return true;
      if (ph.length >= 9 && (app.phoneNumber || app.clientPhone || '').replace(/\D/g, '').endsWith(ph)) return true;
      if (targetName && norm(app.clientName) === targetName) return true;
      return false;
    });
  }, [selectedErpCustomer, applications]);

  const matchedPortalClient = useMemo(() => {
    const nid = clientNationalId.replace(/\D/g, '');
    const ph = phoneNumber.replace(/\D/g, '');
    if (nid.length === 14) {
      const found = clients.find(c => c.nationalId === nid);
      if (found) return found;
    }
    if (ph.length >= 9) {
      const tail = ph.slice(-9);
      const found = clients.find(c => (c.phoneNumber || '').replace(/\D/g, '').endsWith(tail));
      if (found) return found;
    }
    return null;
  }, [clients, clientNationalId, phoneNumber]);

  const isErpOriginatedApp = (app: Application): boolean => {
    return (
      app.source === 'ERP' ||
      String(app.id || '').startsWith('erp_') ||
      String(app.salesmanId || '').startsWith('erp_')
    );
  };

  const visibleCases = useMemo(() => {
    const erpOnly = applications.filter(app => !app.isArchived && app.status !== ApplicationStatus.ARCHIVED && isErpOriginatedApp(app));
    if (isAdminInErp) return erpOnly;
    const norm = (s?: string) => (s || '').trim().toLowerCase();
    const myName = norm(repName);
    const erpPrefixedId = repId ? (repId.startsWith('erp_') ? repId : `erp_${repId}`) : '';
    const rawId = repId ? (repId.startsWith('erp_') ? repId.slice(4) : repId) : '';
    return erpOnly.filter(app => {
      if (repId && (
        app.salesmanId === repId ||
        app.salesmanId === erpPrefixedId ||
        app.salesmanId === rawId ||
        app.submittedBy === repId ||
        app.submittedBy === erpPrefixedId ||
        app.submittedBy === rawId
      )) return true;
      if (myName && myName !== 'موظف مبيعات') {
        if (norm(app.salesmanName) === myName || norm(app.submittedByName) === myName) return true;
      }
      return false;
    });
  }, [applications, isAdminInErp, repId, repName]);

  const hasRecentUpdate = (app: Application): boolean => {
    const lastTs = new Date(getLastUpdateTimestamp(app)).getTime();
    return Date.now() - lastTs <= 24 * 60 * 60 * 1000;
  };

  const filteredTrackerCases = useMemo(() => {
    const q = trackerSearch.trim().toLowerCase();
    return visibleCases.filter(app => {
      if (trackerStageFilter !== 'ALL' && app.status !== trackerStageFilter) return false;
      if (trackerCompanyFilter !== 'ALL' && app.companyId !== trackerCompanyFilter && !app.assignedCompanyIds?.includes(trackerCompanyFilter)) return false;
      if (trackerUpdateFilter === 'UPDATED' && !hasRecentUpdate(app)) return false;
      if (trackerUpdateFilter === 'STALE' && (hasRecentUpdate(app) || isApplicationFinalized(app.status))) return false;
      if (trackerRepFilter !== 'ALL' && (app.salesmanName || '') !== trackerRepFilter) return false;
      if (q) {
        const match =
          (app.clientName || '').toLowerCase().includes(q) ||
          (app.phoneNumber || '').includes(q) ||
          (app.clientNationalId || '').includes(q) ||
          (app.salesmanName || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [visibleCases, trackerSearch, trackerStageFilter, trackerCompanyFilter, trackerUpdateFilter, trackerRepFilter]);

  const trackerKpis = useMemo(() => {
    const total = visibleCases.length;
    const updatedCount = visibleCases.filter(a => hasRecentUpdate(a)).length;
    const staleCount = visibleCases.filter(a => !hasRecentUpdate(a) && !isApplicationFinalized(a.status)).length;
    const approvedCount = visibleCases.filter(a => a.status === ApplicationStatus.APPROVED || a.status === ApplicationStatus.AMOUNT_TRANSFERRED).length;
    const rejectedCount = visibleCases.filter(a => a.status === ApplicationStatus.REJECTED).length;
    return { total, updatedCount, staleCount, approvedCount, rejectedCount };
  }, [visibleCases]);

  const allTrackerReps = useMemo(() => {
    const set = new Set<string>(salesRepresentatives || []);
    visibleCases.forEach(a => { if (a.salesmanName) set.add(a.salesmanName); });
    return Array.from(set).filter(Boolean);
  }, [salesRepresentatives, visibleCases]);

  const handleStageFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const isImage = file.type.startsWith('image/');
      let dataUrl = '';
      if (isImage) {
        dataUrl = await compressImage(file);
      } else {
        dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
      }
      setStagedDocs(prev => [
        ...prev,
        {
          title: file.name.replace(/\.[^.]+$/, ''),
          fileName: file.name,
          fileType: file.type || 'application/pdf',
          dataUrl
        }
      ]);
    }
    e.target.value = '';
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitSuccess('');

    if (!selectedErpCustomer) {
      setSubmitError('لا يمكن تقديم طلب إلا لعميل مسجل بالفعل في قاعدة عملاء الـ ERP. يرجى البحث واختيار العميل أولاً.');
      return;
    }

    if (duplicateExistingApps.length > 0 && !confirmDuplicateSubmit) {
      setSubmitError('هذا العميل لديه طلب مسجل بالفعل! يمكنك متابعة طلبه القائم أو تفعيل خيار "تأكيد رفع الطلب كحالة متكررة للتدخل".');
      return;
    }

    setIsSubmitting(true);
    try {
      const firstStage = (workflowStages[0]?.key as ApplicationStatus) || ApplicationStatus.NEW_CLIENT;
      const docsPayload: ApplicationDocument[] = stagedDocs.map((d, idx) => ({
        id: `doc_${Date.now()}_${idx}`,
        title: d.title,
        fileName: d.fileName,
        fileType: d.fileType,
        dataUrl: d.dataUrl,
        uploadedBy: repId,
        uploadedByName: repName,
        uploadedAt: new Date().toISOString()
      }));

      await createApplication({
        clientName: selectedErpCustomer.name,
        clientNationalId: clientNationalId.trim() || `TEMP-NID-${Date.now().toString().slice(-6)}`,
        phoneNumber: phoneNumber.trim() || selectedErpCustomer.phone,
        whatsappNumber: phoneNumber.trim() || selectedErpCustomer.phone,
        governorate: governorate.trim() || 'القاهرة',
        profession,
        financeType: 'INSTALLMENT',
        requestedAmount: Number(requestedAmount) || 50000,
        durationMonths: Number(durationMonths) || 12,
        status: firstStage,
        salesmanId: repId && !repId.startsWith('erp_') ? `erp_${repId}` : (repId || 'erp_rep'),
        salesmanName: repName,
        submittedBy: repId,
        submittedByName: repName,
        documentLink: driveLink.trim() || undefined,
        documents: docsPayload,
        description: notes.trim() || 'طلب تمويل مرفوع مباشرة من نظام الـ ERP',
        customAnswers,
        assignedCompanyIds: [],
        isUnknownCompany: true,
        isDuplicateRequest: duplicateExistingApps.length > 0,
        duplicateOfAppId: duplicateExistingApps[0]?.id,
        source: 'ERP'
      });

      setSubmitSuccess(`تم إرسال طلب العميل (${selectedErpCustomer.name}) بنجاح بمرحلة "${getStageLabel(firstStage)}" ✅`);
      setStagedDocs([]);
      setConfirmDuplicateSubmit(false);
      window.parent?.postMessage({ type: 'ERP_APP_SUBMITTED', clientName: selectedErpCustomer.name, repName }, '*');
      setTimeout(() => {
        setActiveTab('tracker');
        setSubmitSuccess('');
      }, 1200);
    } catch (err) {
      console.error('ERP embedded submit error:', err);
      setSubmitError('حدث خطأ أثناء إرسال الطلب، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase || !replyText.trim()) return;
    setIsSendingReply(true);
    try {
      await addApplicationComment(selectedCase.id, `[رد ${repName}]: ${replyText.trim()}`, false, 'GENERAL');
      setReplyText('');
    } finally {
      setIsSendingReply(false);
    }
  };

  const handleUploadCaseDocs = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !selectedCase) return;
    setIsUploadingDoc(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const isImage = file.type.startsWith('image/');
        const dataUrl = isImage
          ? await compressImage(file)
          : await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.readAsDataURL(file);
            });
        await uploadApplicationDocument(selectedCase.id, {
          title: docTitle.trim() || file.name.replace(/\.[^.]+$/, ''),
          fileName: file.name,
          fileType: file.type || 'application/pdf',
          dataUrl
        });
      }
      setDocTitle('');
    } finally {
      setIsUploadingDoc(false);
    }
    e.target.value = '';
  };

  const handleDownloadFullPdf = async (app: Application) => {
    setIsGeneratingPdf(true);
    try {
      await downloadMergedApplicationPdf(app, getStageLabel(app.status));
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 p-2 sm:p-3" dir="rtl">
      <div className="w-full space-y-3">
        {/* Top Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black shadow-xs">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <span>بوابة طلبات التقسيط والتمويل</span>
                {isAdminInErp && (
                  <span className="bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-black px-2 py-0.5 rounded-full">
                    صلاحية مدير (كل الحالات)
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500">المستخدم النشط: <strong className="text-emerald-700">{repName}</strong></p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab('submit')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'submit'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <FilePlus2 className="h-4 w-4" />
              <span>تقديم طلب تقسيط</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('tracker');
                refreshCloudData();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'tracker'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ListChecks className="h-4 w-4" />
              <span>متابعة الحالات ({visibleCases.length})</span>
              {trackerKpis.updatedCount > 0 && (
                <span className="bg-amber-400 text-slate-950 text-[10px] font-black px-1.5 py-0.2 rounded-full">
                  {trackerKpis.updatedCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* TAB 1: Submit Request */}
        {activeTab === 'submit' && (
          <form onSubmit={handleSubmitRequest} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
              <div>
                <h3 className="text-sm font-black text-slate-900">تقديم طلب تقسيط لعميل مسجل بالـ ERP</h3>
                <p className="text-[11px] text-slate-500">لا يمكن رفع طلب إلا لعميل مسجل بالفعل في قاعدة عملاء الـ ERP</p>
              </div>
              {matchedPortalClient && (
                <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1 rounded-xl font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>مربوط بملف العميل بقاعدة البيانات: {matchedPortalClient.name}</span>
                </span>
              )}
            </div>

            {/* Smart ERP Customer Search */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <label className="block font-black text-slate-800 flex items-center gap-1.5">
                <Search className="h-4 w-4 text-emerald-600" />
                <span>اختيار العميل من قاعدة بيانات الـ ERP (اكتب حرفين على الأقل للبحث بالاسم أو الهاتف أو الرقم القومي):</span>
              </label>

              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customerSearchQuery}
                  onChange={e => setCustomerSearchQuery(e.target.value)}
                  placeholder="ابحث باسم العميل أو رقم الموبايل..."
                  className="w-full bg-white border border-slate-300 rounded-xl pr-9 pl-3 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {autocompleteCustomers.length > 0 && (
                  <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-slate-100">
                    {autocompleteCustomers.map(c => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectAutocompleteCustomer(c)}
                        className="w-full text-right px-4 py-2.5 hover:bg-emerald-50 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div>
                          <p className="font-black text-slate-900">{c.name}</p>
                          <p className="text-[11px] text-slate-500 font-mono">{c.phone} {c.governorate ? `• ${c.governorate}` : ''}</p>
                        </div>
                        <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-lg">
                          اختيار العميل
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {selectedErpCustomer ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <p className="font-black text-emerald-950 text-sm">✅ العميل المحدد: {selectedErpCustomer.name}</p>
                    <p className="text-[11px] text-emerald-700 font-mono">الهاتف: {selectedErpCustomer.phone || 'غير مسجل'} {selectedErpCustomer.governorate ? `• ${selectedErpCustomer.governorate}` : ''}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedErpCustomer(null);
                      setClientName('');
                      setPhoneNumber('');
                      setClientNationalId('');
                    }}
                    className="text-xs font-bold text-rose-700 bg-white border border-rose-200 px-3 py-1 rounded-lg hover:bg-rose-50 cursor-pointer"
                  >
                    تغيير العميل
                  </button>
                </div>
              ) : (
                <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-bold">
                  ⚠️ يجب اختيار عميل مسجل من القائمة أعلاه قبل إرسال الطلب.
                </div>
              )}
            </div>

            {/* Duplicate Case Alert */}
            {duplicateExistingApps.length > 0 && (
              <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-black text-amber-950 text-xs">
                        تنبيه: هذا العميل لديه بالفعل ({duplicateExistingApps.length}) طلب مسجل بالمنظومة!
                      </h4>
                      <div className="mt-1.5 space-y-1">
                        {duplicateExistingApps.map(d => (
                          <div key={d.id} className="text-[11px] bg-white/80 border border-amber-200 rounded-lg px-2.5 py-1 flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900">المرحلة: {getStageLabel(d.status)}</span>
                            <span className="text-slate-500">• المبلغ: {Number(d.requestedAmount).toLocaleString()} ج.م</span>
                            <span className="text-slate-500">• الشركة: {d.companyName || 'غير محددة'}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTab('tracker');
                                setSelectedCase(d);
                              }}
                              className="text-sky-700 font-black hover:underline cursor-pointer"
                            >
                              فتح ومتابعة الحالة ↗
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 bg-white border border-amber-300 px-3 py-2 rounded-xl cursor-pointer font-black text-amber-950">
                  <input
                    type="checkbox"
                    checked={confirmDuplicateSubmit}
                    onChange={e => setConfirmDuplicateSubmit(e.target.checked)}
                  />
                  <span>تأكيد رفع الطلب كحالة متكررة (سيظهر تنبيه للإدارة للتدخل والمراجعة)</span>
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">اسم العميل *</label>
                <input
                  type="text"
                  readOnly
                  value={clientName}
                  placeholder="يُملأ تلقائياً من قاعدة عملاء الـ ERP"
                  className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2.5 font-bold text-slate-700 outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">رقم الهاتف *</label>
                <input
                  type="text"
                  required
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">الرقم القومي (14 رقم)</label>
                <input
                  type="text"
                  value={clientNationalId}
                  onChange={e => setClientNationalId(e.target.value)}
                  placeholder="14 رقم..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">المحافظة</label>
                <input
                  type="text"
                  value={governorate}
                  onChange={e => setGovernorate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">النشاط / المهنة</label>
                <select
                  value={profession}
                  onChange={e => setProfession(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="FARMER">مزارع</option>
                  <option value="MERCHANT">تاجر</option>
                  <option value="COMPANY">مؤسسة</option>
                  <option value="FARM_OWNER">صاحب مزرعة</option>
                  <option value="EQUIPMENT_OWNER">معدات وآلات</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">المبلغ المطلوب (ج.م) *</label>
                <input
                  type="number"
                  required
                  value={requestedAmount || ''}
                  onChange={e => setRequestedAmount(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">مدة التقسيط (شهور)</label>
                <input
                  type="number"
                  value={durationMonths}
                  onChange={e => setDurationMonths(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">رابط Google Drive (اختياري)</label>
                <input
                  type="url"
                  value={driveLink}
                  onChange={e => setDriveLink(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                  dir="ltr"
                />
              </div>
            </div>

            {/* Direct Multi-File Upload */}
            <div className="bg-sky-50/60 border border-sky-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h4 className="font-black text-sky-950 flex items-center gap-1.5">
                    <Paperclip className="h-4 w-4 text-sky-600" />
                    <span>رفع أوراق ومستندات العميل مباشرة (صور JPG/PNG أو ملفات PDF)</span>
                  </h4>
                  <p className="text-[11px] text-sky-700">يمكنك اختيار أكثر من صورة أو ملف PDF معاً، وسيتم دمجها تلقائياً في ملف PDF شامل للعميل</p>
                </div>
                <label className="bg-sky-600 hover:bg-sky-700 text-white font-bold px-4 py-2 rounded-xl cursor-pointer flex items-center gap-1.5 shadow-xs">
                  <Upload className="h-4 w-4" />
                  <span>اختر صور / ملفات PDF</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf"
                    onChange={handleStageFiles}
                    className="hidden"
                  />
                </label>
              </div>

              {stagedDocs.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {stagedDocs.map((doc, idx) => (
                    <div key={idx} className="bg-white border border-sky-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 truncate">
                        <FileText className="h-4 w-4 text-sky-600 shrink-0" />
                        <span className="font-bold text-slate-800 truncate">{doc.fileName}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStagedDocs(prev => prev.filter((_, i) => i !== idx))}
                        className="text-rose-600 hover:bg-rose-50 p-1 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Dynamic Custom Fields */}
            {applicationQuestions && applicationQuestions.filter(q => q.active !== false).length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <h4 className="font-black text-slate-800">بيانات وحقول إضافية مخصصة</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[...applicationQuestions]
                    .filter(q => q.active !== false)
                    .sort((a, b) => (a.order || 0) - (b.order || 0))
                    .map(q => {
                      const qLabel = q.labelAr || q.labelEn || (q as any).label || 'حقل إضافي';
                      const qType = String(q.type || 'text').toLowerCase();
                      return (
                        <div key={q.id}>
                          <label className="block font-bold text-slate-700 mb-1">
                            {qLabel} {q.required && <span className="text-rose-600">*</span>}
                          </label>
                          {qType === 'select' && q.options && q.options.length > 0 ? (
                            <select
                              required={q.required}
                              value={customAnswers[q.id] || ''}
                              onChange={e => setCustomAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 font-bold"
                            >
                              <option value="">-- اختر --</option>
                              {q.options.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          ) : qType === 'boolean' || qType === 'yes_no' ? (
                            <select
                              required={q.required}
                              value={customAnswers[q.id] === true ? 'نعم' : customAnswers[q.id] === false ? 'لا' : (customAnswers[q.id] || '')}
                              onChange={e => setCustomAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 font-bold"
                            >
                              <option value="">-- اختر --</option>
                              <option value="نعم">نعم</option>
                              <option value="لا">لا</option>
                            </select>
                          ) : (
                            <input
                              type={qType === 'number' ? 'number' : 'text'}
                              required={q.required}
                              placeholder={q.description || qLabel}
                              value={customAnswers[q.id] || ''}
                              onChange={e => setCustomAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2"
                            />
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1">ملاحظات إضافية</label>
              <textarea
                rows={2}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="أي تفاصيل أو ملاحظات عن العميل..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {submitError && (
              <div className="bg-rose-50 text-rose-700 border border-rose-200 rounded-xl p-3 font-bold flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {submitSuccess && (
              <div className="bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl p-3 font-bold flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{submitSuccess}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSubmitting || !selectedErpCustomer}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-6 py-2.5 rounded-xl shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span>{isSubmitting ? 'جاري الإرسال...' : 'إرسال الطلب الآن'}</span>
              </button>
            </div>
          </form>
        )}

        {/* TAB 2: Executive Sleek Case Tracker */}
        {activeTab === 'tracker' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs">
                <p className="text-[11px] text-slate-500 font-bold">إجمالي الحالات</p>
                <p className="text-xl font-black text-slate-900 mt-0.5">{trackerKpis.total}</p>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 shadow-2xs">
                <p className="text-[11px] text-emerald-700 font-bold">محدثة حديثاً (خضراء)</p>
                <p className="text-xl font-black text-emerald-800 mt-0.5">{trackerKpis.updatedCount}</p>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 shadow-2xs">
                <p className="text-[11px] text-rose-700 font-bold">بدون تحديث (حمراء)</p>
                <p className="text-xl font-black text-rose-800 mt-0.5">{trackerKpis.staleCount}</p>
              </div>
              <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3.5 shadow-2xs">
                <p className="text-[11px] text-sky-700 font-bold">طلبات معتمدة</p>
                <p className="text-xl font-black text-sky-900 mt-0.5">{trackerKpis.approvedCount}</p>
              </div>
              <div className="bg-slate-100 border border-slate-200 rounded-2xl p-3.5 shadow-2xs">
                <p className="text-[11px] text-slate-600 font-bold">مرفوضة</p>
                <p className="text-xl font-black text-rose-700 mt-0.5">{trackerKpis.rejectedCount}</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 font-black text-slate-800">
                  <Filter className="h-4 w-4 text-emerald-600" />
                  <span>فلاتر البحث والمتابعة</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setTrackerViewMode('kanban')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        trackerViewMode === 'kanban'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Columns className="h-3.5 w-3.5" />
                      <span>كانبان المراحل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrackerViewMode('grid')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        trackerViewMode === 'grid'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      <span>شبكة الكروت</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => refreshCloudData()}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>تحديث فوري</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={trackerSearch}
                    onChange={e => setTrackerSearch(e.target.value)}
                    placeholder="بحث بالاسم / الهاتف / القومي..."
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pr-8 pl-3 py-2 font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <select
                  value={trackerStageFilter}
                  onChange={e => setTrackerStageFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 font-bold outline-none"
                >
                  <option value="ALL">جميع المراحل ({visibleCases.length})</option>
                  {workflowStages.map(st => (
                    <option key={st.key} value={st.key}>{st.label}</option>
                  ))}
                </select>

                <select
                  value={trackerCompanyFilter}
                  onChange={e => setTrackerCompanyFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 font-bold outline-none"
                >
                  <option value="ALL">جميع الشركات</option>
                  {companies.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>

                <select
                  value={trackerUpdateFilter}
                  onChange={e => setTrackerUpdateFilter(e.target.value as any)}
                  className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 font-bold outline-none"
                >
                  <option value="ALL">حالة التحديث: الكل</option>
                  <option value="UPDATED">🟢 وصلها تحديث حديث</option>
                  <option value="STALE">🔴 بدون تحديث</option>
                </select>

                {isAdminInErp && (
                  <select
                    value={trackerRepFilter}
                    onChange={e => setTrackerRepFilter(e.target.value)}
                    className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 font-bold outline-none"
                  >
                    <option value="ALL">جميع الموظفين</option>
                    {allTrackerReps.map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {filteredTrackerCases.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-xs">
                لا توجد طلبات تطابق معايير البحث الحالية.
              </div>
            ) : trackerViewMode === 'kanban' ? (
              (() => {
                const orderedKeys: string[] = workflowStages.map(s => s.key);
                filteredTrackerCases.forEach(a => {
                  if (!orderedKeys.includes(a.status)) orderedKeys.push(a.status);
                });
                const activeStages = orderedKeys.filter(stKey =>
                  filteredTrackerCases.some(a => a.status === stKey)
                );

                return (
                  <div className="space-y-2.5" dir="rtl">
                    {/* Pipeline Quick Navigation Bar */}
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2 shadow-2xs">
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => kanbanScrollRef.current?.scrollBy({ left: 320, behavior: 'smooth' })}
                          className="p-1.5 bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-800 rounded-lg border border-slate-200 cursor-pointer"
                          title="تحريك لليمين"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => kanbanScrollRef.current?.scrollBy({ left: -320, behavior: 'smooth' })}
                          className="p-1.5 bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-800 rounded-lg border border-slate-200 cursor-pointer"
                          title="تحريك لليسار"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 flex-1">
                        {activeStages.map(stKey => {
                          const cnt = filteredTrackerCases.filter(a => a.status === stKey).length;
                          return (
                            <button
                              key={stKey}
                              type="button"
                              onClick={() => {
                                const el = document.getElementById(`kanban-col-${stKey}`);
                                el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-[11px] font-bold text-slate-700 hover:text-emerald-900 whitespace-nowrap flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <span>{getStageLabel(stKey)}</span>
                              <span className="bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded-full text-[10px] font-black">{cnt}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      ref={kanbanScrollRef}
                      onMouseDown={(e) => {
                        if ((e.target as HTMLElement).closest('[data-kanban-card]')) return;
                        if (!kanbanScrollRef.current) return;
                        isDraggingKanban.current = true;
                        dragStartX.current = e.pageX;
                        dragStartScrollLeft.current = kanbanScrollRef.current.scrollLeft;
                      }}
                      onMouseMove={(e) => {
                        if (!isDraggingKanban.current || !kanbanScrollRef.current) return;
                        e.preventDefault();
                        const dx = e.pageX - dragStartX.current;
                        kanbanScrollRef.current.scrollLeft = dragStartScrollLeft.current - dx;
                      }}
                      onMouseUp={() => { isDraggingKanban.current = false; }}
                      onMouseLeave={() => { isDraggingKanban.current = false; }}
                      className="flex gap-3 overflow-x-auto pb-3 items-start cursor-grab active:cursor-grabbing select-none"
                    >
                      {activeStages.map(stageKey => {
                        const stageApps = filteredTrackerCases.filter(a => a.status === stageKey);
                        const stageTotal = stageApps.reduce((s, a) => s + (Number(a.approvedAmount || a.requestedAmount) || 0), 0);
                        return (
                          <div
                            id={`kanban-col-${stageKey}`}
                            key={stageKey}
                            className="w-[270px] sm:w-[290px] shrink-0 bg-slate-100/90 border border-slate-200 rounded-2xl flex flex-col h-[calc(100vh-280px)] min-h-[440px]"
                          >
                          <div className="p-3.5 border-b border-slate-200 bg-white rounded-t-2xl flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="font-black text-xs text-slate-900 truncate">
                                {getStageLabel(stageKey)}
                              </h4>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                {stageTotal.toLocaleString()} ج.م
                              </p>
                            </div>
                            <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-black px-2.5 py-0.5 rounded-full shrink-0">
                              {stageApps.length}
                            </span>
                          </div>

                          <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                            {stageApps.map(app => {
                              const isUpdated = hasRecentUpdate(app);
                              const isFinal = isApplicationFinalized(app.status);
                              const cardColor = isUpdated
                                ? 'bg-emerald-50 border-emerald-400 border-r-4 border-r-emerald-600'
                                : !isFinal
                                ? 'bg-rose-50 border-rose-300 border-r-4 border-r-rose-500'
                                : 'bg-white border-slate-200';
                              const tb = getClientTypeBadge(app.profession);

                              return (
                                <div
                                  key={app.id}
                                  data-kanban-card="true"
                                  onClick={() => setSelectedCase(app)}
                                  className={`p-3 rounded-xl border transition-all cursor-pointer shadow-2xs hover:shadow-md space-y-2 ${cardColor}`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <h5 className="font-black text-xs text-slate-900 truncate">{app.clientName}</h5>
                                      <p className="text-[10px] text-slate-500 font-mono flex items-center gap-1 mt-0.5">
                                        <Phone className="h-2.5 w-2.5" /> {app.phoneNumber || 'بدون هاتف'}
                                      </p>
                                    </div>
                                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border shrink-0 ${tb.className}`}>
                                      {tb.label}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1 flex-wrap text-[10px] font-bold">
                                    {isUpdated ? (
                                      <span className="bg-emerald-600 text-white px-1.5 py-0.5 rounded">🟢 حديث</span>
                                    ) : !isFinal ? (
                                      <span className="bg-rose-600 text-white px-1.5 py-0.5 rounded">🔴 بدون تحديث</span>
                                    ) : null}
                                    {app.isDuplicateRequest && (
                                      <span className="bg-amber-200 text-amber-950 px-1.5 py-0.5 rounded">⚠️ متكرر</span>
                                    )}
                                    <span className="bg-white/90 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded">
                                      📎 {app.documents?.length || 0}
                                    </span>
                                  </div>

                                  <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-200/70">
                                    <span className="font-bold text-slate-700 truncate max-w-[160px]">
                                      {app.companyName || 'قيد التوجيه'}
                                      {app.salesmanName ? ` • ${app.salesmanName}` : ''}
                                    </span>
                                    <span className="font-black font-mono text-emerald-700 shrink-0">
                                      {(app.approvedAmount || app.requestedAmount).toLocaleString()} ج.م
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredTrackerCases.map(app => {
                  const isUpdated = hasRecentUpdate(app);
                  const isFinal = isApplicationFinalized(app.status);
                  const cardColor = isUpdated
                    ? 'bg-emerald-50/90 border-emerald-400 border-r-4 border-r-emerald-600'
                    : !isFinal
                    ? 'bg-rose-50/90 border-rose-400 border-r-4 border-r-rose-600'
                    : 'bg-white border-slate-200';

                  return (
                    <div
                      key={app.id}
                      onClick={() => setSelectedCase(app)}
                      className={`p-4 rounded-2xl border transition-all cursor-pointer shadow-2xs hover:shadow-md space-y-2.5 ${cardColor}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-black text-sm text-slate-900">{app.clientName}</h4>
                          <p className="text-[11px] text-slate-500 font-mono flex items-center gap-1 mt-0.5">
                            <Phone className="h-3 w-3" /> {app.phoneNumber || 'بدون هاتف'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                          {(() => {
                            const tb = getClientTypeBadge(app.profession);
                            return (
                              <span className={`px-2 py-1 rounded-lg text-[10px] font-black border ${tb.className}`}>
                                {tb.label}
                              </span>
                            );
                          })()}
                          <span className="px-2.5 py-1 rounded-lg text-[11px] font-black bg-white border border-slate-200 text-slate-800">
                            {getStageLabel(app.status)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-bold">
                        {isUpdated ? (
                          <span className="bg-emerald-600 text-white px-2 py-0.5 rounded-md">
                            🟢 وصل تحديث حديث
                          </span>
                        ) : !isFinal ? (
                          <span className="bg-rose-600 text-white px-2 py-0.5 rounded-md">
                            🔴 لا يوجد تحديث حديث
                          </span>
                        ) : null}

                        {app.isDuplicateRequest && (
                          <span className="bg-amber-200 text-amber-950 border border-amber-400 px-2 py-0.5 rounded-md">
                            ⚠️ حالة متكررة
                          </span>
                        )}
                        {app.needsUpdate && (
                          <span className="bg-orange-100 text-orange-900 border border-orange-300 px-2 py-0.5 rounded-md animate-pulse">
                            ⚠️ مطلوب أوراق / رد
                          </span>
                        )}
                        <span className="bg-white/80 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-md">
                          📎 {app.documents?.length || 0} مستند
                        </span>
                      </div>

                      {app.status === ApplicationStatus.REJECTED && app.rejectionReason && (
                        <div className="bg-white/90 border border-rose-200 rounded-xl p-2 text-[11px] text-rose-800 font-bold flex items-center gap-1.5">
                          <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
                          <span>سبب الرفض: {app.rejectionReason}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200/70">
                        <div className="flex items-center gap-2 truncate">
                          <span className="font-bold text-slate-700 flex items-center gap-1 truncate">
                            <Building2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                            <span className="truncate">{app.companyName || 'قيد التوجيه'}</span>
                          </span>
                          {app.salesmanName && (
                            <span className="text-[10px] text-blue-700 font-bold">• {app.salesmanName}</span>
                          )}
                        </div>
                        <span className="font-black font-mono text-emerald-700 shrink-0">
                          {(app.approvedAmount || app.requestedAmount).toLocaleString()} ج.م
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Case Details, Visual Timeline, Documents Preview & Merged PDF Modal */}
      {selectedCase && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5" dir="rtl">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white flex-wrap gap-2">
              <div>
                <h3 className="text-base font-black">{selectedCase.clientName}</h3>
                <p className="text-xs text-slate-300">
                  المرحلة الحالية: <strong className="text-emerald-300">{getStageLabel(selectedCase.status)}</strong> • المبلغ: {Number(selectedCase.requestedAmount).toLocaleString()} ج.م
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isGeneratingPdf}
                  onClick={() => handleDownloadFullPdf(selectedCase)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Download className="h-4 w-4" />
                  <span>{isGeneratingPdf ? 'جاري الدمج...' : 'تحميل ملف PDF كامل للعميل'}</span>
                </button>
                <button type="button" onClick={() => setSelectedCase(null)} className="p-1.5 hover:bg-white/10 rounded-full cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
              <div className="space-y-4">
                {selectedCase.status === ApplicationStatus.REJECTED && selectedCase.rejectionReason && (
                  <div className="bg-rose-50 border border-rose-300 rounded-xl p-3 text-rose-900 font-bold">
                    ❌ سبب الرفض: {selectedCase.rejectionReason}
                  </div>
                )}

                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <h4 className="font-black text-slate-900 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Paperclip className="h-4 w-4 text-sky-600" />
                      <span>مستندات وأوراق العميل ({selectedCase.documents?.length || 0})</span>
                    </span>
                  </h4>

                  {selectedCase.documents && selectedCase.documents.length > 0 ? (
                    <div className="space-y-2 max-h-44 overflow-y-auto">
                      {selectedCase.documents.map(doc => (
                        <div key={doc.id} className="bg-white border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
                          <div className="truncate">
                            <p className="font-bold text-slate-900 truncate">{doc.title || doc.fileName}</p>
                            <p className="text-[10px] text-slate-400">{new Date(doc.uploadedAt).toLocaleDateString('ar-EG')}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>معاينة</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-400 text-center py-3 bg-white rounded-xl border border-dashed border-slate-200">
                      لا توجد مستندات مرفوعة بعد
                    </p>
                  )}

                  <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={docTitle}
                      onChange={e => setDocTitle(e.target.value)}
                      placeholder="اسم المستند (اختياري)..."
                      className="flex-1 min-w-[140px] bg-white border border-slate-300 rounded-xl px-3 py-2 outline-none"
                    />
                    <label className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-3.5 py-2 rounded-xl cursor-pointer flex items-center gap-1.5">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{isUploadingDoc ? 'جاري الرفع...' : 'رفع أوراق'}</span>
                      <input type="file" multiple accept="image/*,.pdf" className="hidden" onChange={handleUploadCaseDocs} disabled={isUploadingDoc} />
                    </label>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                  <h4 className="font-black text-slate-800 flex items-center gap-1.5">
                    <MessageSquare className="h-4 w-4 text-sky-600" />
                    <span>التحديثات والاستفسارات ({selectedCase.comments?.length || 0})</span>
                  </h4>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {selectedCase.comments && selectedCase.comments.length > 0 ? (
                      [...selectedCase.comments].reverse().map(c => (
                        <div key={c.id} className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                          <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                            <span className="font-bold text-slate-800">{c.senderName}</span>
                            <span dir="ltr">{new Date(c.createdAt).toLocaleString('ar-EG')}</span>
                          </div>
                          <p className="text-slate-700 whitespace-pre-wrap">{c.message}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-slate-400 text-center py-3 bg-slate-50 rounded-xl">لا توجد تعليقات حتى الآن</p>
                    )}
                  </div>
                  <form onSubmit={handleSendReply} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={e => setReplyText(e.target.value)}
                      placeholder="اكتب رداً أو استفساراً..."
                      className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={isSendingReply || !replyText.trim()}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 rounded-xl flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>إرسال</span>
                    </button>
                  </form>
                </div>
              </div>

              {/* Visual Timeline */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
                <h4 className="font-black text-slate-900 flex items-center gap-1.5 border-b border-slate-200 pb-2.5">
                  <History className="h-4 w-4 text-emerald-600" />
                  <span>مخطط رحلة العميل (كل ما حدث في الحالة)</span>
                </h4>

                <div className="relative pr-6 space-y-4 max-h-[55vh] overflow-y-auto">
                  <div className="absolute right-2.5 top-2 bottom-2 w-0.5 bg-emerald-200" />
                  {(selectedCase.history || []).length > 0 ? (
                    (selectedCase.history || []).map((item, idx) => (
                      <div key={idx} className="relative">
                        <div className="absolute -right-6 top-1 w-5 h-5 rounded-full bg-emerald-600 border-2 border-white shadow-xs flex items-center justify-center">
                          <Clock className="w-2.5 h-2.5 text-white" />
                        </div>
                        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-black text-emerald-800">{getStageLabel(item.action)}</span>
                            <span className="text-[10px] text-slate-400 font-mono" dir="ltr">
                              {new Date(item.timestamp).toLocaleString('ar-EG')}
                            </span>
                          </div>
                          {item.performedByName && (
                            <p className="text-[10px] text-slate-500 mb-1">بواسطة: {item.performedByName}</p>
                          )}
                          {item.details && (
                            <p className="text-[11px] text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100">
                              {item.details}
                            </p>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-slate-400 text-center py-6">لا يوجد سجل زمني مسجل بعد</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Document Preview Modal */}
      {previewDoc && (() => {
        const previewSrc = previewDoc.dataUrl || previewDoc.fileUrl || (previewDoc as any).url || '';
        const isPdfPreview = (previewDoc.fileType || '').includes('pdf') || previewSrc.startsWith('data:application/pdf') || (previewDoc.fileName || '').toLowerCase().endsWith('.pdf');
        return (
          <div className="fixed inset-0 z-[60] bg-slate-900/75 flex items-center justify-center p-4" dir="rtl">
            <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
              <div className="p-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <h4 className="font-black text-sm text-slate-900 truncate">{previewDoc.title || previewDoc.fileName}</h4>
                <div className="flex items-center gap-2 shrink-0">
                  {previewSrc && (
                    <a
                      href={previewSrc}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-lg hover:bg-sky-100"
                    >
                      فتح / تحميل
                    </a>
                  )}
                  <button type="button" onClick={() => setPreviewDoc(null)} className="p-1.5 hover:bg-slate-100 rounded-full cursor-pointer">
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-auto p-4 bg-slate-100 flex items-center justify-center">
                {isPdfPreview ? (
                  <iframe src={previewSrc} title={previewDoc.fileName} className="w-full h-[70vh] rounded-xl bg-white" />
                ) : (
                  <img src={previewSrc} alt={previewDoc.fileName} className="max-w-full max-h-[70vh] rounded-xl shadow-md object-contain" />
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
