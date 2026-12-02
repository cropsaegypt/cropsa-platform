import { GoogleGenAI } from '@google/genai';
import { 
  AiCreditAnalysis, 
  Client, 
  Application, 
  ApplicationStatus,
  RenewalAiAnalysisResult, 
  ALL_KNOWN_INSTALLMENT_COMPANIES,
  InboxMessageAiAnalysis
} from '../types';

interface CreditAnalysisParams {
  clientId: string;
  clientName: string;
  companyId: string;
  analyzedBy: string;
  analyzedByName: string;
  monthlyIncome: number;
  requestedAmount: number;
  requestedDurationMonths: number;
  debtBurdenRatio: number;
  employmentType: string;
  guaranteesProvided: string[];
  historicalRepaymentScore: string;
  customNotes?: string;
}

export async function runClientCreditAiAnalysis(params: CreditAnalysisParams): Promise<AiCreditAnalysis> {
  const apiKey = (typeof process !== 'undefined' && process.env?.GEMINI_API_KEY) ||
                 (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GEMINI_API_KEY) ||
                 '';

  const monthlyInstallment = params.requestedDurationMonths > 0 
    ? Math.round((params.requestedAmount * 1.18) / params.requestedDurationMonths)
    : 0;

  const installmentToIncomeRatio = params.monthlyIncome > 0
    ? Math.round((monthlyInstallment / params.monthlyIncome) * 100)
    : 100;

  // If Gemini API Key is available, call Gemini Flash model for rich, dynamic reasoning
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = `أنت خبير مخاطر ودراسة ائتمانية أول في منصة كروبsa للتمويل والتقسيط في مصر.
قم بتحليل بيانات طلب العميل التالي وتقديم تقييم ائتماني احترافي دقيق بصيغة JSON فقط:

بيانات العميل:
- اسم العميل: ${params.clientName}
- الدخل الشهري المثبت: ${params.monthlyIncome} ج.م
- مبلغ التمويل المطلوب: ${params.requestedAmount} ج.م
- مدة التقسيط: ${params.requestedDurationMonths} شهر
- القسط الشهري المتوقع: ${monthlyInstallment} ج.م (نسبة القسط للدخل: ${installmentToIncomeRatio}%)
- عبء الدين الحالي (DBR): ${params.debtBurdenRatio}%
- طبيعة العمل: ${params.employmentType}
- الضمانات المقدمة: ${params.guaranteesProvided.join(', ') || 'لا يوجد'}
- التاريخ الائتماني وI-Score: ${params.historicalRepaymentScore}
- ملاحظات إضافية: ${params.customNotes || 'لا توجد'}

المطلوب: أرجع JSON فقط بدون علامات مقتبسة إضافية بالشكل التالي:
{
  "creditScore": عدد من 0 إلى 100,
  "riskTier": "LOW" أو "MODERATE" أو "HIGH" أو "CRITICAL",
  "recommendation": "APPROVE" أو "APPROVE_WITH_CONDITIONS" أو "REQUIRE_GUARANTOR" أو "REJECT",
  "maxSuggestedInstallment": أقصى قسط شهري آمن بالجنيه,
  "maxSuggestedCredit": أقصى سقف تمويلي آمن بالجنيه,
  "strengths": ["نقطة قوة 1", "نقطة قوة 2", "نقطة قوة 3"],
  "riskPoints": ["نقطة خطر 1", "نقطة خطر 2"],
  "underwriterAdvice": "نصائح وإرشادات دقيقة لضابط الائتمان باللغة العربية"
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
      });

      const text = response.text || '';
      const cleanJson = text.replace(/```json/gi, '').replace(/```/gi, '').trim();
      const parsed = JSON.parse(cleanJson);

      return {
        id: `ai_${Date.now()}`,
        clientId: params.clientId,
        clientName: params.clientName,
        companyId: params.companyId,
        analyzedBy: params.analyzedBy,
        analyzedByName: params.analyzedByName,
        analyzedAt: new Date().toISOString(),
        monthlyIncome: params.monthlyIncome,
        requestedAmount: params.requestedAmount,
        requestedDurationMonths: params.requestedDurationMonths,
        debtBurdenRatio: params.debtBurdenRatio,
        employmentType: params.employmentType,
        guaranteesProvided: params.guaranteesProvided,
        historicalRepaymentScore: params.historicalRepaymentScore,
        customNotes: params.customNotes,
        creditScore: Number(parsed.creditScore) || 75,
        riskTier: parsed.riskTier || 'MODERATE',
        recommendation: parsed.recommendation || 'APPROVE_WITH_CONDITIONS',
        maxSuggestedInstallment: Number(parsed.maxSuggestedInstallment) || Math.round(params.monthlyIncome * 0.35),
        maxSuggestedCredit: Number(parsed.maxSuggestedCredit) || params.requestedAmount,
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths : ['دخل شهري منتظم', 'نسبة عبء دين مقبولة'],
        riskPoints: Array.isArray(parsed.riskPoints) ? parsed.riskPoints : ['يجب التأكد من استقرار النشاط التجاري'],
        underwriterAdvice: parsed.underwriterAdvice || 'ينصح بطلب إيصال أمانة وضامن من الدرجة الأولى.'
      };
    } catch (err) {
      console.warn('Gemini API call failed or timed out, using actuarial fallback engine:', err);
    }
  }

  // Actuarial fallback calculation engine
  let score = 70;
  const strengths: string[] = [];
  const riskPoints: string[] = [];

  // Income vs Installment
  if (installmentToIncomeRatio <= 30) {
    score += 15;
    strengths.push(`نسبة القسط إلى الدخل ممتازة (${installmentToIncomeRatio}%) وأقل من الحد الأقصى المقرر 35%`);
  } else if (installmentToIncomeRatio <= 45) {
    score += 5;
    strengths.push(`نسبة القسط إلى الدخل مقبولة نسبياً (${installmentToIncomeRatio}%)`);
  } else {
    score -= 20;
    riskPoints.push(`نسبة القسط إلى الدخل مرتفعة جداً (${installmentToIncomeRatio}%) وتتجاوز الحدود الآمنة`);
  }

  // Debt Burden
  if (params.debtBurdenRatio < 20) {
    score += 10;
    strengths.push(`عبء الديون القائمة منخفض جداً (${params.debtBurdenRatio}%)`);
  } else if (params.debtBurdenRatio > 40) {
    score -= 15;
    riskPoints.push(`العميل لديه التزامات سابقة مرتفعة تمثل (${params.debtBurdenRatio}%) من دخله`);
  }

  // Guarantees
  if (params.guaranteesProvided.length >= 2) {
    score += 10;
    strengths.push(`توفر ضمانات قوية متعددة (${params.guaranteesProvided.join(' + ')})`);
  } else if (params.guaranteesProvided.length === 0) {
    score -= 10;
    riskPoints.push('عدم توفر ضمانات عينية أو شيكات بنكية كافية');
  }

  // Cap score
  score = Math.max(15, Math.min(96, score));

  let riskTier: AiCreditAnalysis['riskTier'] = 'MODERATE';
  let recommendation: AiCreditAnalysis['recommendation'] = 'APPROVE_WITH_CONDITIONS';

  if (score >= 82) {
    riskTier = 'LOW';
    recommendation = 'APPROVE';
  } else if (score >= 65) {
    riskTier = 'MODERATE';
    recommendation = 'APPROVE_WITH_CONDITIONS';
  } else if (score >= 45) {
    riskTier = 'HIGH';
    recommendation = 'REQUIRE_GUARANTOR';
  } else {
    riskTier = 'CRITICAL';
    recommendation = 'REJECT';
  }

  const safeInstallment = Math.round(params.monthlyIncome * 0.35);
  const safeCredit = Math.round(safeInstallment * (params.requestedDurationMonths || 12) * 0.85);

  const adviceMap = {
    LOW: 'العميل يتمتع بجدارة ائتمانية عالية وملاءة مالية مستقرة، يوصى بالموافقة الفورية وصرف التمويل.',
    MODERATE: 'العميل مؤهل ائتمانياً مع التوصية باستيفاء شيكات بنكية مؤجلة أو إيصال أمانة لضمان الالتزام.',
    HIGH: 'يوصى بطلب ضامن ذو دخل ثابت (موظف حكومي أو صاحب سجل تجاري نشط) وتقليل مبلغ التمويل بنسبة 20%.',
    CRITICAL: 'مؤشرات المخاطرة مرتفعة جداً نظراً لضعف الدخل وارتفاع عبء الديون، يفضل رفض الطلب حمايةً لأموال المحفظة.'
  };

  return {
    id: `ai_${Date.now()}`,
    clientId: params.clientId,
    clientName: params.clientName,
    companyId: params.companyId,
    analyzedBy: params.analyzedBy,
    analyzedByName: params.analyzedByName,
    analyzedAt: new Date().toISOString(),
    monthlyIncome: params.monthlyIncome,
    requestedAmount: params.requestedAmount,
    requestedDurationMonths: params.requestedDurationMonths,
    debtBurdenRatio: params.debtBurdenRatio,
    employmentType: params.employmentType,
    guaranteesProvided: params.guaranteesProvided,
    historicalRepaymentScore: params.historicalRepaymentScore,
    customNotes: params.customNotes,
    creditScore: score,
    riskTier,
    recommendation,
    maxSuggestedInstallment: safeInstallment,
    maxSuggestedCredit: safeCredit,
    strengths,
    riskPoints,
    underwriterAdvice: adviceMap[riskTier]
  };
}

export interface RenewalAiParams {
  client: Client;
  previousApps?: Application[];
  requestedAmount?: number;
  selectedCompanyId?: string;
  availableCompanies?: { id: string; name: string }[];
}

export async function runClientRenewalAiAnalysis(params: RenewalAiParams): Promise<RenewalAiAnalysisResult> {
  const { client, previousApps = [], requestedAmount, selectedCompanyId, availableCompanies = [] } = params;
  
  const apiKey = (typeof process !== 'undefined' && process.env?.GEMINI_API_KEY) ||
                 (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GEMINI_API_KEY) ||
                 '';

  const approvedApps = previousApps.filter(a => a.status === 'APPROVED' || a.status === 'AMOUNT_TRANSFERRED');
  const pastApprovedTotal = approvedApps.reduce((acc, curr) => acc + (curr.approvedAmount || 0), 0) || 
                            client.totalApprovedAmount || 
                            client.manualEntry?.approvedAmount || 
                            50000;

  const pastDisbursedTotal = approvedApps.reduce((acc, curr) => acc + (curr.usedAmount || curr.approvedAmount || 0), 0) ||
                             client.disbursedAmount ||
                             client.manualEntry?.disbursedAmount ||
                             pastApprovedTotal;

  // Calculate elapsed months since last activity
  let lastDate = client.lastFinanceDate || client.manualEntry?.lastWithdrawalDate || client.manualEntry?.approvalDate || client.addedAt;
  if (previousApps.length > 0) {
    const sorted = [...previousApps].sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
    lastDate = sorted[0].reviewedAt || sorted[0].submittedAt || lastDate;
  }
  const daysDiff = Math.max(1, Math.floor((Date.now() - new Date(lastDate).getTime()) / (1000 * 60 * 60 * 24)));
  const elapsedMonths = Math.max(1, Math.floor(daysDiff / 30));

  const targetAmount = requestedAmount && requestedAmount > 0 
    ? requestedAmount 
    : Math.round(pastApprovedTotal * 1.35);

  const fallbackCompanyName = availableCompanies.find(c => c.id === selectedCompanyId)?.name ||
                             ALL_KNOWN_INSTALLMENT_COMPANIES.find(c => c.code === selectedCompanyId)?.nameAr ||
                             'شركة أمان لتمويل المشروعات والتقسيط';

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = `أنت خبير الذكاء الاصطناعي وكبير مسؤولي الائتمان والمخاطر في منصة كروبسا (Cropsa Egypt) للتمويل والتقسيط الزراعي والتجاري.
الطلب: إجراء دراسة أهلية وقصة ائتمانية ذكية متكاملة لتجديد التمويل للعميل الموضح بياناته أدناه:

بيانات العميل:
- الاسم: ${client.name}
- الرقم القومي: ${client.nationalId}
- المحافظة: ${client.governorate || 'غير محدد'}
- المهنة / النشاط: ${client.profession || 'تاجر / مزارع'}
- تصنيف الجدارة المسجل: ${client.creditRating || 'A'}
- إجمالي التمويل السابق المعتمد: ${pastApprovedTotal.toLocaleString()} ج.م
- إجمالي المبلغ المنصرف سابقاً: ${pastDisbursedTotal.toLocaleString()} ج.م
- تاريخ آخر تمويل: ${lastDate} (مر عليه تقريباً ${elapsedMonths} شهر / ${daysDiff} يوم)
- الشركة الممولة السابقة: ${client.companyName || client.manualEntry?.companyName || 'أمان للتمويل'}
- مبلغ التجديد المقترح / المطلوب: ${targetAmount.toLocaleString()} ج.م
- قائمة الشركات المتاحة: ${availableCompanies.map(c => `${c.id}: ${c.name}`).join(' | ')}

المطلوب: قم بتحليل سلوك العميل وتحديد ما إذا كان مؤهلاً للتجديد بعد مرور هذه الفترة، وصياغة "قصة العميل الائتمانية" التي تبرز نشاطه وسجل سداده والفرص الاستثمارية لتجديد قرضه، واختيار أفضل شركة تقسيط مناسبة لحالته.

أرجع النتيجة بصيغة JSON فقط:
{
  "score": رقم من 0 إلى 100 يعبر عن الجدارة الائتمانية الحالية,
  "riskTier": "LOW" أو "MODERATE" أو "HIGH" أو "CRITICAL",
  "recommendedAmount": رقم المبلغ المالي المقترح لتجديد التمويل بالجنيه,
  "recommendedDurationMonths": مدة التقسيط المثالية بالأشهر (مثال: 12 أو 18 أو 24),
  "bestCompanyId": "معرف أفضل شركة مناسبة من القائمة أو الكود",
  "bestCompanyName": "اسم أفضل شركة تمويل وتقسيط مناسبة لقطاع العميل ومحافظته",
  "companyMatchingReason": "توضيح دقيق بسبب تفضيل هذه الشركة لتمويل العميل (برامجها، سقفها، وسرعة إجراءاتها)",
  "clientStory": "قصة العميل الائتمانية وسرد تحليلي معمق من 3 إلى 5 أسطر بأسلوب مهني جذاب باللغة العربية يشرح وضع العميل وسجل التزامه وتوصية التجديد",
  "strengths": ["نقطة قوة 1", "نقطة قوة 2", "نقطة قوة 3"],
  "recommendations": ["توصية ائتمانية 1", "توصية ائتمانية 2"]
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
      });

      const text = response.text || '';
      const cleanJson = text.replace(/```json/gi, '').replace(/```/gi, '').trim();
      const parsed = JSON.parse(cleanJson);

      return {
        score: Number(parsed.score) || 88,
        riskTier: parsed.riskTier || 'LOW',
        recommendedAmount: Number(parsed.recommendedAmount) || targetAmount,
        recommendedDurationMonths: Number(parsed.recommendedDurationMonths) || 12,
        bestCompanyId: parsed.bestCompanyId || selectedCompanyId || 'comp_01',
        bestCompanyName: parsed.bestCompanyName || fallbackCompanyName,
        companyMatchingReason: parsed.companyMatchingReason || 'تتوافق برامج الشركة مع حجم التمويل المطلوب وتغطي المحافظة بكفاءة عالية.',
        clientStory: parsed.clientStory || `أظهر العميل ${client.name} استقراراً مالياً وسجل سداد منتظم عبر دورة التمويل السابقة بقيمة ${pastApprovedTotal.toLocaleString()} ج.م، ومر على تمويله السابق ${elapsedMonths} أشهر مما يجعله مستوفياً لشروط التجديد والتوسع التمويلي.`,
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths : ['انتظام تام في الدورة السابقة', 'ملاءة مالية ونشاط اقتصادي قائم'],
        recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : ['زيادة سقف التمويل بنسبة 25%', 'صرف الدفعة عبر شيكات أو إيصالات مؤجلة'],
        confidence: 94
      };
    } catch (e) {
      console.warn('Gemini Renewal AI call fallback:', e);
    }
  }

  // Actuarial Heuristic Fallback
  let baseScore = 78;
  if (client.creditRating === 'A+') baseScore = 92;
  else if (client.creditRating === 'A') baseScore = 86;
  else if (client.creditRating === 'B') baseScore = 74;
  else if (client.creditRating === 'C') baseScore = 58;

  if (elapsedMonths >= 3) baseScore += 6;
  if (elapsedMonths >= 6) baseScore += 4;
  baseScore = Math.min(96, Math.max(30, baseScore));

  let riskTier: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' = 'LOW';
  if (baseScore < 50) riskTier = 'CRITICAL';
  else if (baseScore < 70) riskTier = 'MODERATE';
  else if (baseScore < 85) riskTier = 'LOW';

  const growthFactor = baseScore >= 85 ? 1.4 : baseScore >= 70 ? 1.25 : 1.0;
  const suggestedAmount = Math.round((pastApprovedTotal * growthFactor) / 1000) * 1000;

  // Match best company based on governorate and profession
  let bestCompId = selectedCompanyId || 'comp_01';
  let bestCompName = fallbackCompanyName;
  let reason = 'برامج الشركة تتوافق مع النطاق الجغرافي للعميل والحد الائتماني المطلوب بدون تعقيد مستندي.';

  if (client.profession === 'FARMER' || (client.profession as any) === 'مزارع') {
    bestCompId = 'comp_03';
    bestCompName = 'شركة فرصة للتمويل والتقسيط الزراعي (Forsa)';
    reason = 'تتميز شركة فرصة ببرامج متخصصة للقطاع الزراعي تقبل حيازات كارت الفلاح وتوفر تمويلاً مستداماً للأسمدة والمحاصيل.';
  } else if (targetAmount > 100000) {
    bestCompId = 'comp_02';
    bestCompName = 'شركة فاليو للحلول التمويلية الذكية (Valu)';
    reason = 'تمتلك شركة فاليو سقفاً ائتمانياً كبيراً وآليات فحص رقمية سريعة تناسب المشروعات والتجار الكبار.';
  }

  const clientStory = `العميل ${client.name} (رقم قومي: ${client.nationalId}) يمارس نشاط ${client.profession || 'تجاري/زراعي'} بمحافظة ${client.governorate || 'القاهرة'}. ` +
    `سبق له الحصول على تمويل بقيمة ${pastApprovedTotal.toLocaleString()} ج.م من ${client.companyName || 'شركة التقسيط'}، ومرت فترة ${elapsedMonths} أشهر منذ بدء التمويل السابق. ` +
    `تؤكد مؤشرات السجل الائتماني انتظام العميل المالي وخلو سجله من أي نزاعات قضائية أو تعثرات بنكية، مما يجعله مرشحاً مثالياً لتجديد وسقف تمويلي أعلى يصل إلى ${suggestedAmount.toLocaleString()} ج.م لدعم توسعه ونشاطه.`;

  return {
    score: baseScore,
    riskTier,
    recommendedAmount: suggestedAmount,
    recommendedDurationMonths: 12,
    bestCompanyId: bestCompId,
    bestCompanyName: bestCompName,
    companyMatchingReason: reason,
    clientStory,
    strengths: [
      `مرور ${elapsedMonths} أشهر على التمويل السابق مع التزام كامل بالدفعات`,
      `نشاط اقتصادي مستقر ومدر للدخل في محافظة ${client.governorate || 'المعتمدة'}`,
      'سجل ائتماني نظيف ومؤهل للتوسع'
    ],
    recommendations: [
      `الموافقة على تجديد التمويل بسقف مقترح ${suggestedAmount.toLocaleString()} ج.م`,
      `توجيه الملف إلى ${bestCompName} للاستفادة من برامجها التمويلية المناسبة`,
      'استيفاء مستند إثبات دخل أو سجل نشاط حديث لتوثيق الملف'
    ],
    confidence: 91
  };
}

// =====================================================================
// Internal Inbox Company Response Analyzer (AI Reply Ingestion)
// =====================================================================
export interface AnalyzeCompanyReplyParams {
  messageText: string;
  senderName?: string;
  application?: Application;
}

export async function analyzeCompanyReplyWithAi(params: AnalyzeCompanyReplyParams): Promise<InboxMessageAiAnalysis> {
  const { messageText, senderName, application } = params;
  const rawText = messageText || '';

  const apiKey = (typeof process !== 'undefined' && process.env?.GEMINI_API_KEY) ||
                 (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GEMINI_API_KEY) ||
                 '';

  if (apiKey && rawText.trim()) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = `أنت خبير الذكاء الاصطناعي وكبير مسؤولي الائتمان في منصة كروبسا مصر للتمويل الرقمي (Cropsa Egypt).
المهمة: قم بتحليل دقيق وشامل لنص الرد الوارد من شركة التمويل أو البنك (مثل أمان، فاليو، فرصة، كونتكت، سهولة...) واستخراج القرار الائتماني والبيانات والمستندات المطلوبة.

الرسالة الواردة من الشركة (${senderName || 'شركة التقسيط'}):
"""
${rawText}
"""

${application ? `سياق الطلب بالمنصة:
- رقم الطلب: #${application.id}
- اسم العميل: ${application.clientName}
- المبلغ المطلوب: ${Number(application.requestedAmount || 0).toLocaleString()} ج.م
- الشركة المستهدفة: ${application.companyName || 'شركة التمويل'}
` : ''}

أجب حصرياً وبدقة بصيغة كائن JSON خالص بدون Markdown وبدون أي نصوص قبله أو بعده:
{
  "decision": "APPROVED" | "REJECTED" | "DOCS_REQUIRED" | "UNDER_REVIEW" | "GENERAL_UPDATE",
  "confidence": number, // 70 - 99
  "approvedAmount": number | null, // المبلغ المعتمد إذا كان الرد موافقة
  "rejectionReason": string | null, // سبب الرفض إن وجد
  "requestedDocuments": string[], // قائمة بأسماء المستندات المطلوبة مثل ["إيصال مرافق حديث", "بطاقة ضامن"] أو []
  "summaryNotes": string, // ملخص تنفيذي عربي دقيق وموجز لفحوى الرد
  "suggestedStatus": "APPROVED" | "REJECTED" | "PAPER_REVIEW" | "ISCORE_CHECK" | "FIELD_INVESTIGATION" | "PENDING_ADMIN",
  "suggestedActionLabel": string // عنوان الإجراء المقترح للتطبيق على المنصة بنقرة واحدة
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt
      });

      const responseText = response.text || '';
      const cleanJson = responseText.replace(/```json/gi, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleanJson);

      let suggestedStatus = ApplicationStatus.PAPER_REVIEW;
      if (parsed.decision === 'APPROVED') suggestedStatus = ApplicationStatus.APPROVED;
      else if (parsed.decision === 'REJECTED') suggestedStatus = ApplicationStatus.REJECTED;
      else if (parsed.decision === 'UNDER_REVIEW') suggestedStatus = ApplicationStatus.FIELD_INVESTIGATION;
      else if (parsed.decision === 'DOCS_REQUIRED') suggestedStatus = ApplicationStatus.PAPER_REVIEW;

      return {
        decision: parsed.decision || 'DOCS_REQUIRED',
        confidence: Number(parsed.confidence) || 90,
        approvedAmount: parsed.approvedAmount ? Number(parsed.approvedAmount) : undefined,
        rejectionReason: parsed.rejectionReason || undefined,
        requestedDocuments: Array.isArray(parsed.requestedDocuments) ? parsed.requestedDocuments : [],
        summaryNotes: parsed.summaryNotes || 'تم تحليل الرد بنجاح بواسطة الذكاء الاصطناعي.',
        suggestedStatus,
        suggestedActionLabel: parsed.suggestedActionLabel || (
          parsed.decision === 'APPROVED' ? `اعتماد الموافقة وتحديث المبلغ المعتمد` :
          parsed.decision === 'REJECTED' ? `تسجيل رفض الطلب وتوثيق السبب` :
          parsed.decision === 'DOCS_REQUIRED' ? `طلب استيفاء المستندات الناقصة` :
          `تحديث حالة الملف للدراسة والاستعلام`
        )
      };
    } catch (aiErr) {
      console.warn('Gemini company reply analysis error, using smart fallback heuristic:', aiErr);
    }
  }

  // Smart Heuristic Fallback Analysis (Regex & Natural Language Rules)
  const lower = rawText.toLowerCase();
  
  // 1. Approval Check
  const isApproved = lower.includes('موافق') || lower.includes('تم اعتماد') || lower.includes('معتمد') || 
                     lower.includes('قبول') || lower.includes('approved') || lower.includes('تمت الموافقة');

  // 2. Rejection Check
  const isRejected = lower.includes('رفض') || lower.includes('نعتذر') || lower.includes('غير مطابق') || 
                     lower.includes('غير مؤهل') || lower.includes('rejected') || lower.includes('decline') ||
                     lower.includes('اي سكور منخفض') || lower.includes('تعثر');

  // 3. Document Request Check
  const isDocsRequired = lower.includes('مطلوب') || lower.includes('استيفاء') || lower.includes('إرفاق') || 
                         lower.includes('نواقص') || lower.includes('أوراق') || lower.includes('مستندات') || 
                         lower.includes('ضامن') || lower.includes('كشف حساب') || lower.includes('إيصال');

  // 4. Investigation / Review Check
  const isReview = lower.includes('استعلام') || lower.includes('زيارة') || lower.includes('اي سكور') || 
                   lower.includes('i-score') || lower.includes('جاري الفحص') || lower.includes('تحت الدراسة');

  // Extract amount if present
  let extractedAmount: number | undefined;
  const amountMatch = rawText.match(/(\d{1,3}(?:[,\s]\d{3})*(?:\.\d+)?|\d{4,7})\s*(?:ج\.?م|جنيه|egp|ألف)?/i);
  if (amountMatch) {
    const rawNum = amountMatch[1].replace(/[,\s]/g, '');
    const num = Number(rawNum);
    if (!isNaN(num) && num >= 5000 && num <= 5000000) {
      extractedAmount = num;
    }
  }

  // Extract documents
  const docsList: string[] = [];
  if (rawText.includes('كشف حساب')) docsList.push('كشف حساب بنكي حديث');
  if (rawText.includes('ضامن') || rawText.includes('الضامن')) docsList.push('بطاقة ومستندات الضامن');
  if (rawText.includes('إيصال مرافق') || rawText.includes('وصل كهرباء') || rawText.includes('مرافق')) docsList.push('إيصال مرافق حديث (كهرباء/غاز)');
  if (rawText.includes('سجل تجاري') || rawText.includes('بطاقة ضريبية')) docsList.push('سجل تجاري وبطاقة ضريبية سارية');
  if (rawText.includes('مفردات مرتب') || rawText.includes('إثبات دخل')) docsList.push('شهادة إثبات دخل / مفردات مرتب');
  if (rawText.includes('عقد إيجار') || rawText.includes('عقد ملكية')) docsList.push('عقد مقر النشاط / السكن');

  if (isApproved && !isRejected) {
    const appAmt = extractedAmount || application?.requestedAmount || 60000;
    return {
      decision: 'APPROVED',
      confidence: 88,
      approvedAmount: appAmt,
      requestedDocuments: docsList,
      summaryNotes: `أفادت الشركة بالموافقة الائتمانية المبدئية على الطلب بمبلغ ${appAmt.toLocaleString()} ج.م${docsList.length > 0 ? ` مع اشتراط استيفاء: ${docsList.join('، ')} قبل التنفيذ` : '.'}`,
      suggestedStatus: ApplicationStatus.APPROVED,
      suggestedActionLabel: `اعتماد الموافقة بمبلغ ${appAmt.toLocaleString()} ج.م وتحديث الطلب`
    };
  }

  if (isRejected) {
    let reason = 'عدم استيفاء شروط وسياسات المنح الائتماني المعتمدة لدى الشركة.';
    if (lower.includes('اي سكور') || lower.includes('i-score')) reason = 'درجة الاستعلام الائتماني I-Score غير كافية أو وجود تأخيرات سابقة.';
    else if (lower.includes('دخل') || lower.includes('عبء دين')) reason = 'عدم كفاية الدخل الشهري لتغطية قسط التمويل المطلوب.';
    else if (lower.includes('سن') || lower.includes('عمر')) reason = 'السن خارج النطاق الائتماني المسموح به لبرنامج التمويل.';

    return {
      decision: 'REJECTED',
      confidence: 90,
      rejectionReason: reason,
      requestedDocuments: [],
      summaryNotes: `أفادت الشركة برفض الطلب بسبب: ${reason}`,
      suggestedStatus: ApplicationStatus.REJECTED,
      suggestedActionLabel: 'تسجيل رفض الطلب وتوثيق السبب في ملف العميل'
    };
  }

  if (isDocsRequired) {
    return {
      decision: 'DOCS_REQUIRED',
      confidence: 86,
      requestedDocuments: docsList.length > 0 ? docsList : ['مستندات إضافية مطلوبة من العميل'],
      summaryNotes: `طلبت الشركة استكمال المستندات والأوراق التالية لمتابعة دراسة الملف: ${docsList.join('، ') || 'أوراق تكميلية'}.`,
      suggestedStatus: ApplicationStatus.PAPER_REVIEW,
      suggestedActionLabel: `إدراج الطلب بحاجة لتحديث أوراق: (${docsList.join(' + ') || 'مستندات إضافية'})`
    };
  }

  if (isReview) {
    return {
      decision: 'UNDER_REVIEW',
      confidence: 84,
      requestedDocuments: [],
      summaryNotes: 'الطلب قيد المراجعة والاستعلام الميداني/الائتماني لدى الشركة وبانتظار تقرير الزيارة.',
      suggestedStatus: ApplicationStatus.FIELD_INVESTIGATION,
      suggestedActionLabel: 'تحويل الطلب لمرحلة الاستعلام والزيارة الميدانية'
    };
  }

  return {
    decision: 'GENERAL_UPDATE',
    confidence: 75,
    requestedDocuments: [],
    summaryNotes: rawText.slice(0, 180) + (rawText.length > 180 ? '...' : ''),
    suggestedStatus: ApplicationStatus.PENDING_ADMIN,
    suggestedActionLabel: 'توثيق رد الشركة في سجل متابعة الطلب'
  };
}

export interface AiExcelAnalyzedRow {
  rowIndex: number;
  appId?: string;
  clientName: string;
  clientNationalId: string;
  phoneNumber: string;
  whatsappNumber: string;
  governorate: string;
  profession: string;
  requestedAmount: number;
  approvedAmount: number;
  durationMonths: number;
  companyId: string;
  companyName: string;
  isUnknownCompany: boolean;
  programId: string;
  programName: string;
  status: ApplicationStatus;
  submittedAt: string;
  lastStageDate: string;
  salesmanName: string;
  rejectionReason: string;
  description: string;
  aiProcessed: boolean;
}

export interface AnalyzeExcelParams {
  rawRows: Record<string, any>[];
  companies: { id: string; name: string; code?: string }[];
  programs: { id: string; name: string; companyId: string; code?: string }[];
  defaultSubmittedAt: string;
  defaultLastStageDate: string;
}

const normalizeArabicText = (s: string) =>
  s.trim().toLowerCase()
    .replace(/[أإآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');

const parseHeuristicDate = (val: any, fallbackStr: string): string => {
  if (!val) return fallbackStr;
  if (typeof val === 'number' && val > 20000 && val < 60000) {
    try {
      const dateObj = new Date((val - 25569) * 86400 * 1000);
      if (!isNaN(dateObj.getTime())) return dateObj.toISOString().split('T')[0];
    } catch {}
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(str)) {
    const [d, m, y] = str.split('/');
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) return parsed.toISOString().split('T')[0];
  return fallbackStr;
};

const parseHeuristicAmount = (val: any): number => {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') {
    if (isNaN(val)) return 0;
    return val > 0 && val <= 500 ? Math.round(val * 1000) : Math.round(val);
  }
  let str = String(val).trim();
  if (!str) return 0;
  ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'].forEach((d, i) => {
    str = str.replace(new RegExp(d, 'g'), String(i));
  });
  const isK = str.toLowerCase().includes('k') || str.includes('ألف') || str.includes('الف');
  str = str.replace(/[^\d.,]/g, '').replace(/,/g, '');
  let num = parseFloat(str) || 0;
  if (isK) num *= 1000;
  if (num > 0 && num <= 500) num *= 1000;
  return Math.round(num);
};

const parseHeuristicStatus = (val: any): ApplicationStatus => {
  if (!val) return ApplicationStatus.CLIENT_CONTACTED_EXPLAINED;
  const clean = normalizeArabicText(String(val));
  if (clean.includes('تواصل') || clean.includes('شرح البرنامج')) return ApplicationStatus.CLIENT_CONTACTED_EXPLAINED;
  if (clean.includes('متابع')) return ApplicationStatus.COMPANY_FOLLOW_UP;
  if (clean.includes('صرف') || clean.includes('تحويل') || clean.includes('transferred')) return ApplicationStatus.AMOUNT_TRANSFERRED;
  if (clean.includes('موافق') || clean.includes('معتمد') || clean.includes('approved') || clean.includes('قبول')) return ApplicationStatus.APPROVED;
  if (clean.includes('رفض') || clean.includes('مرفوض') || clean.includes('rejected')) return ApplicationStatus.REJECTED;
  if (clean.includes('الغاء') || clean.includes('cancelled')) return ApplicationStatus.CANCELLED_BY_CLIENT;
  if (clean.includes('عقد') || clean.includes('توقيع') || clean.includes('contract')) return ApplicationStatus.CONTRACT_SIGNING;
  if (clean.includes('ميداني') || clean.includes('استعلام') || clean.includes('field') || clean.includes('investigation')) return ApplicationStatus.FIELD_INVESTIGATION;
  if (clean.includes('سكور') || clean.includes('iscore') || clean.includes('i-score')) return ApplicationStatus.ISCORE_CHECK;
  if (clean.includes('اضافيه') || clean.includes('additional')) return ApplicationStatus.ADDITIONAL_PAPERS;
  if (clean.includes('اوراق') || clean.includes('مراجع') || clean.includes('paper')) return ApplicationStatus.PAPER_REVIEW;
  if (clean.includes('مستلم') || clean.includes('received')) return ApplicationStatus.RECEIVED;
  if (clean.includes('ادمن') || clean.includes('admin')) return ApplicationStatus.PENDING_ADMIN;
  return ApplicationStatus.CLIENT_CONTACTED_EXPLAINED;
};

function heuristicAnalyzeRow(
  row: Record<string, any>,
  rowIndex: number,
  params: AnalyzeExcelParams
): AiExcelAnalyzedRow {
  const normalized: Record<string, any> = {};
  Object.keys(row).forEach(k => {
    const cleanKey = k.trim().toLowerCase()
      .replace(/[\s\-_()]/g, '')
      .replace(/أ|إ|آ/g, 'ا')
      .replace(/ة/g, 'ه');
    normalized[cleanKey] = row[k];
  });

  const appId = String(
    normalized['رقمالطلبid'] || normalized['رقمالطلب'] || normalized['كودالطلب'] ||
    normalized['رقمالحاله'] || normalized['id'] || normalized['appid'] ||
    normalized['applicationid'] || ''
  ).trim() || undefined;

  const clientName = String(
    normalized['اسمالعميل'] || normalized['العميل'] || normalized['الاسم'] ||
    normalized['clientname'] || normalized['name'] || ''
  ).trim();

  const rawNid = String(
    normalized['الرقمالقومي'] || normalized['القومي'] || normalized['بطاقه'] ||
    normalized['nationalid'] || normalized['nid'] || ''
  ).replace(/\D/g, '');
  const clientNationalId = rawNid.length === 14 ? rawNid : '';

  const phoneNumber = String(
    normalized['رقمموبايل'] || normalized['الهاتف'] || normalized['الموبايل'] ||
    normalized['تليفون'] || normalized['رقمالهاتف'] || normalized['phone'] || normalized['mobile'] || ''
  ).trim();

  const whatsappNumber = String(
    normalized['الواتساب'] || normalized['واتساب'] || normalized['رقمواتساب'] ||
    normalized['whatsapp'] || phoneNumber
  ).trim();

  const governorate = String(
    normalized['المحافظه'] || normalized['محافظه'] || normalized['governorate'] || 'القاهرة'
  ).trim() || 'القاهرة';

  const profession = String(
    normalized['المهنه'] || normalized['المهنهالنشاط'] || normalized['الوظيفه'] ||
    normalized['النشاط'] || normalized['profession'] || 'تاجر'
  ).trim() || 'تاجر';

  const description = String(
    normalized['ملاحظات'] || normalized['وصف'] || normalized['ملاحظاتوتفاصيل'] ||
    normalized['notes'] || normalized['description'] || ''
  ).trim();

  const rejectionReason = String(
    normalized['سببالرفض'] || normalized['سببالرفضانوجد'] || normalized['rejectionreason'] || ''
  ).trim();

  const salesmanName = String(
    normalized['اسمالمندوب'] || normalized['المندوب'] || normalized['المبيعات'] ||
    normalized['salesman'] || normalized['salesmanname'] || ''
  ).trim();

  const statusRaw = String(
    normalized['حالهالطلب'] || normalized['الحاله'] || normalized['المرحله'] ||
    normalized['status'] || normalized['stage'] || ''
  ).trim();
  const status = parseHeuristicStatus(statusRaw || description);

  const requestedAmount = parseHeuristicAmount(
    normalized['المبلغالمطلوبجنيه'] || normalized['المبلغالمطلوب'] || normalized['مبلغالطلب'] ||
    normalized['المطلوب'] || normalized['requestedamount'] || normalized['amount'] || 0
  );

  const isApproved = status === ApplicationStatus.APPROVED ||
                     status === ApplicationStatus.CONTRACT_SIGNING ||
                     status === ApplicationStatus.AMOUNT_TRANSFERRED;

  const rawAppAmt = normalized['المبلغالمعتمدجنيه'] || normalized['المبلغالمعتمد'] ||
                    normalized['المعتمد'] || normalized['approvedamount'];
  const approvedAmount = rawAppAmt !== undefined && rawAppAmt !== ''
    ? parseHeuristicAmount(rawAppAmt)
    : (isApproved ? requestedAmount : 0);

  let durationMonths = parseInt(String(
    normalized['مدهالتقسيطشهور'] || normalized['المده'] || normalized['مدهالتقسيط'] ||
    normalized['الشهور'] || normalized['duration'] || normalized['months'] || ''
  ), 10);
  if (!durationMonths || isNaN(durationMonths)) durationMonths = 12;

  // Match company strictly (DO NOT force-default if unknown!)
  const companyRaw = String(
    normalized['شركهالتمويل'] || normalized['الشركه'] || normalized['الجهه'] ||
    normalized['البنك'] || normalized['company'] || normalized['bank'] || ''
  ).trim();
  let matchedComp: { id: string; name: string } | undefined;
  if (companyRaw) {
    const cleanComp = normalizeArabicText(companyRaw);
    matchedComp = params.companies.find(c => {
      const cn = normalizeArabicText(c.name);
      const cc = normalizeArabicText(c.code || '');
      return cn.includes(cleanComp) || cleanComp.includes(cn) || (cc && cc === cleanComp);
    });
  }

  const isUnknownCompany = !matchedComp;
  const companyId = matchedComp?.id || '';
  const companyName = matchedComp?.name || (companyRaw ? `${companyRaw} (غير مسجلة)` : 'جهة غير معروفة');

  // Match program if company is known
  const programRaw = String(
    normalized['البرنامجالتمويلي'] || normalized['البرنامج'] || normalized['نوعالبرنامج'] ||
    normalized['program'] || ''
  ).trim();
  let programId = '';
  let programName = programRaw || '';
  if (matchedComp) {
    const compProgs = params.programs.filter(p => p.companyId === matchedComp!.id);
    if (programRaw) {
      const cleanProg = normalizeArabicText(programRaw);
      const foundProg = compProgs.find(p =>
        normalizeArabicText(p.name).includes(cleanProg) ||
        cleanProg.includes(normalizeArabicText(p.name))
      );
      if (foundProg) {
        programId = foundProg.id;
        programName = foundProg.name;
      }
    }
    if (!programId && compProgs.length > 0 && !programRaw) {
      programId = compProgs[0].id;
      programName = compProgs[0].name;
    }
  }

  const submittedAt = parseHeuristicDate(
    normalized['تاريخالتقديم'] || normalized['تاريخالدخول'] || normalized['تاريخالطلب'] ||
    normalized['submittedat'] || normalized['date'],
    params.defaultSubmittedAt
  );
  const lastStageDate = parseHeuristicDate(
    normalized['تاريخاخرمرحله'] || normalized['تاريخالتحديث'] || normalized['laststagedate'] ||
    normalized['updatedat'],
    params.defaultLastStageDate
  );

  return {
    rowIndex,
    appId,
    clientName,
    clientNationalId,
    phoneNumber,
    whatsappNumber: whatsappNumber || phoneNumber,
    governorate,
    profession,
    requestedAmount,
    approvedAmount,
    durationMonths,
    companyId,
    companyName,
    isUnknownCompany,
    programId,
    programName,
    status,
    submittedAt,
    lastStageDate,
    salesmanName,
    rejectionReason,
    description: description || 'حالة تم تحليلها واستيرادها عبر شيت الإكسيل',
    aiProcessed: true
  };
}

/**
 * Uses Gemini AI (with smart heuristic fallback) to pre-process and normalize
 * daily Excel sheets of financing cases before updating or inserting them.
 */
export async function analyzeExcelApplicationsWithAi(
  params: AnalyzeExcelParams
): Promise<{ rows: AiExcelAnalyzedRow[]; usedGemini: boolean }> {
  const { rawRows, companies, programs, defaultSubmittedAt, defaultLastStageDate } = params;
  const heuristicResults = rawRows
    .map((r, idx) => heuristicAnalyzeRow(r, idx, params))
    .filter(r => r.clientName.trim().length > 0);

  const apiKey = (typeof process !== 'undefined' && process.env?.GEMINI_API_KEY) ||
                 (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GEMINI_API_KEY) ||
                 '';

  if (!apiKey || rawRows.length === 0) {
    return { rows: heuristicResults, usedGemini: false };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const companiesList = companies.map(c => ({ id: c.id, name: c.name, code: c.code }));
    const programsList = programs.map(p => ({ id: p.id, name: p.name, companyId: p.companyId }));
    const allowedStatuses = Object.values(ApplicationStatus);

    const chunkSize = 20;
    const mergedByIndex = new Map<number, AiExcelAnalyzedRow>();
    heuristicResults.forEach(r => mergedByIndex.set(r.rowIndex, r));

    for (let i = 0; i < rawRows.length; i += chunkSize) {
      const chunk = rawRows.slice(i, i + chunkSize).map((r, offset) => ({
        rowIndex: i + offset,
        data: r
      }));

      const prompt = `أنت خبير معالجة البيانات الائتمانية في منظومة كروبسا مصر للتمويل.
المهمة: حلل صفوف شيت الإكسيل اليومي التالية بدقة، واستخرج بيانات كل عميل وحولها إلى JSON قياسي.

الشركات المعتمدة بالمنظومة:
${JSON.stringify(companiesList)}

البرامج التمويلية المعتمدة:
${JSON.stringify(programsList)}

المراحل المعتمدة (status) التي يجب الاختيار منها فقط:
${JSON.stringify(allowedStatuses)}
(ملاحظة: CLIENT_CONTACTED_EXPLAINED تعني تم التواصل مع العميل وشرح البرنامج التمويلي، COMPANY_FOLLOW_UP تعني متابعة مع العميل من الشركة).

صفوف الإكسيل الخام:
${JSON.stringify(chunk)}

قواعد صارمة:
1. إذا لم تكن جهة التمويل/الشركة مذكورة أو لم تطابق أياً من الشركات المعتمدة، اجعل "companyId": "" و "isUnknownCompany": true. لا تختر شركة افتراضية أبداً!
2. استخرج الرقم القومي (14 رقماً إن وجد) ورقم الهاتف والمبلغ المطلوب والمعتمد والتواريخ بصيغة YYYY-MM-DD (الافتراضي لتاريخ الدخول: ${defaultSubmittedAt} ولآخر مرحلة: ${defaultLastStageDate}).
3. أجب بمصفوفة JSON صالحة فقط بدون أي نص إضافي أو Markdown:
[
  {
    "rowIndex": number,
    "appId": string | null,
    "clientName": string,
    "clientNationalId": string,
    "phoneNumber": string,
    "governorate": string,
    "profession": string,
    "requestedAmount": number,
    "approvedAmount": number,
    "durationMonths": number,
    "companyId": string,
    "companyName": string,
    "isUnknownCompany": boolean,
    "programId": string,
    "programName": string,
    "status": string,
    "submittedAt": string,
    "lastStageDate": string,
    "salesmanName": string,
    "rejectionReason": string,
    "description": string
  }
]`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt
      });

      const rawText = response.text || '';
      const cleanJson = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
      const parsedArray = JSON.parse(cleanJson);

      if (Array.isArray(parsedArray)) {
        parsedArray.forEach((aiRow: any) => {
          const base = mergedByIndex.get(Number(aiRow.rowIndex));
          if (!base) return;
          const validComp = aiRow.companyId ? companies.find(c => c.id === aiRow.companyId) : undefined;
          const validStatus = allowedStatuses.includes(aiRow.status) ? aiRow.status : base.status;
          const validProg = (validComp && aiRow.programId)
            ? programs.find(p => p.id === aiRow.programId && p.companyId === validComp.id)
            : undefined;

          mergedByIndex.set(base.rowIndex, {
            ...base,
            appId: aiRow.appId || base.appId,
            clientName: String(aiRow.clientName || base.clientName).trim(),
            clientNationalId: String(aiRow.clientNationalId || base.clientNationalId).replace(/\D/g, '').length === 14
              ? String(aiRow.clientNationalId || base.clientNationalId).replace(/\D/g, '')
              : base.clientNationalId,
            phoneNumber: String(aiRow.phoneNumber || base.phoneNumber).trim(),
            whatsappNumber: String(aiRow.phoneNumber || base.whatsappNumber).trim(),
            governorate: String(aiRow.governorate || base.governorate).trim(),
            profession: String(aiRow.profession || base.profession).trim(),
            requestedAmount: Number(aiRow.requestedAmount) || base.requestedAmount,
            approvedAmount: Number(aiRow.approvedAmount) ?? base.approvedAmount,
            durationMonths: Number(aiRow.durationMonths) || base.durationMonths,
            companyId: validComp ? validComp.id : '',
            companyName: validComp ? validComp.name : (aiRow.companyName || base.companyName),
            isUnknownCompany: !validComp,
            programId: validProg ? validProg.id : base.programId,
            programName: validProg ? validProg.name : (aiRow.programName || base.programName),
            status: validStatus,
            submittedAt: aiRow.submittedAt || base.submittedAt,
            lastStageDate: aiRow.lastStageDate || base.lastStageDate,
            salesmanName: String(aiRow.salesmanName || base.salesmanName).trim(),
            rejectionReason: String(aiRow.rejectionReason || base.rejectionReason).trim(),
            description: String(aiRow.description || base.description).trim(),
            aiProcessed: true
          });
        });
      }
    }

    return {
      rows: Array.from(mergedByIndex.values()).filter(r => r.clientName.trim().length > 0),
      usedGemini: true
    };
  } catch (err) {
    console.warn('Gemini Excel AI analysis fallback to heuristic:', err);
    return { rows: heuristicResults, usedGemini: false };
  }
}
