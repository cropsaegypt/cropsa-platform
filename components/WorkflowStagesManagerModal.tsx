import React, { useState, useEffect } from 'react';
import { X, Plus, ArrowUp, ArrowDown, Trash2, Check, Layers, Edit2 } from 'lucide-react';
import { useStore } from '../context/Store';
import { WorkflowStageConfig } from '../types';

interface WorkflowStagesManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const COLOR_OPTIONS: Array<{ value: WorkflowStageConfig['color']; label: string; badge: string }> = [
  { value: 'sky', label: 'أزرق سماوي', badge: 'bg-sky-100 text-sky-800 border-sky-200' },
  { value: 'indigo', label: 'نيلي', badge: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  { value: 'purple', label: 'بنفسجي', badge: 'bg-purple-100 text-purple-800 border-purple-200' },
  { value: 'amber', label: 'أصفر / عنبري', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  { value: 'blue', label: 'أزرق داكن', badge: 'bg-blue-100 text-blue-800 border-blue-200' },
  { value: 'emerald', label: 'أخضر', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { value: 'rose', label: 'أحمر', badge: 'bg-rose-100 text-rose-800 border-rose-200' },
  { value: 'slate', label: 'رمادي', badge: 'bg-slate-100 text-slate-800 border-slate-200' }
];

export const WorkflowStagesManagerModal: React.FC<WorkflowStagesManagerModalProps> = ({ isOpen, onClose }) => {
  const { workflowStages, saveWorkflowStages } = useStore();
  const [localStages, setLocalStages] = useState<WorkflowStageConfig[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newColor, setNewColor] = useState<WorkflowStageConfig['color']>('sky');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setLocalStages([...workflowStages].sort((a, b) => a.order - b.order));
    }
  }, [isOpen, workflowStages]);

  if (!isOpen) return null;

  const handleAddStage = () => {
    const trimmed = newLabel.trim();
    if (!trimmed) return;
    const customKey = `CUSTOM_${Date.now()}`;
    const newItem: WorkflowStageConfig = {
      id: `stg_${Date.now()}`,
      key: customKey,
      label: trimmed,
      color: newColor,
      order: localStages.length + 1
    };
    setLocalStages(prev => [...prev, newItem]);
    setNewLabel('');
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= localStages.length) return;
    const copy = [...localStages];
    const [item] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, item);
    setLocalStages(copy.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  const handleDelete = (id: string) => {
    if (localStages.length <= 1) return;
    setLocalStages(prev => prev.filter(s => s.id !== id).map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      await saveWorkflowStages(localStages);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="p-5 border-b border-slate-100 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="p-2 bg-white/10 rounded-xl">
              <Layers className="h-5 w-5 text-emerald-400" />
            </span>
            <div>
              <h3 className="text-base font-black">إدارة وترتيب مراحل الائتمان</h3>
              <p className="text-xs text-slate-300">أضف، عدّل، احذف أو أعد ترتيب المراحل (المرحلة الأولى تبدأ تلقائياً للطلبات الجديدة)</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 hover:bg-white/10 rounded-full cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Add New Stage */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="اسم المرحلة الجديدة..."
            className="flex-1 min-w-[200px] bg-white border border-slate-300 rounded-xl px-3 py-2 font-bold outline-none focus:ring-2 focus:ring-crobsa-500"
          />
          <select
            value={newColor}
            onChange={(e) => setNewColor(e.target.value as WorkflowStageConfig['color'])}
            className="bg-white border border-slate-300 rounded-xl px-3 py-2 font-bold outline-none"
          >
            {COLOR_OPTIONS.map(c => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddStage}
            className="bg-crobsa-700 hover:bg-crobsa-800 text-white font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة مرحلة</span>
          </button>
        </div>

        {/* Stages List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {localStages.map((stage, idx) => {
            const colorMeta = COLOR_OPTIONS.find(c => c.value === stage.color) || COLOR_OPTIONS[0];
            const isEditingThis = editingId === stage.id;

            return (
              <div
                key={stage.id}
                className="flex items-center justify-between gap-2 p-3 bg-white border border-slate-200 rounded-xl hover:border-slate-300 transition-colors text-xs"
              >
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-black flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>

                  {isEditingThis ? (
                    <div className="flex items-center gap-2 flex-1 flex-wrap">
                      <input
                        type="text"
                        value={stage.label}
                        onChange={(e) => setLocalStages(prev => prev.map(s => s.id === stage.id ? { ...s, label: e.target.value } : s))}
                        className="flex-1 min-w-[160px] border border-sky-400 rounded-lg px-2.5 py-1.5 font-bold outline-none"
                        autoFocus
                      />
                      <select
                        value={stage.color}
                        onChange={(e) => setLocalStages(prev => prev.map(s => s.id === stage.id ? { ...s, color: e.target.value as any } : s))}
                        className="border border-slate-300 rounded-lg px-2 py-1.5 font-bold"
                      >
                        {COLOR_OPTIONS.map(c => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg font-bold cursor-pointer"
                      >
                        تم
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2.5 py-1 rounded-lg font-bold border ${colorMeta.badge}`}>
                        {stage.label}
                      </span>
                      {idx === 0 && (
                        <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-md font-bold">
                          المرحلة الافتراضية الأولى
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    title="تحريك لأعلى"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === localStages.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    title="تحريك لأسفل"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(isEditingThis ? null : stage.id)}
                    className="p-1.5 rounded-lg border border-sky-200 text-sky-700 bg-sky-50 hover:bg-sky-100 cursor-pointer"
                    title="تعديل الاسم واللون"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={localStages.length <= 1}
                    onClick={() => handleDelete(stage.id)}
                    className="p-1.5 rounded-lg border border-rose-200 text-rose-600 bg-rose-50 hover:bg-rose-100 disabled:opacity-30 cursor-pointer"
                    title="حذف المرحلة"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-white cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveAll}
            className="px-5 py-2 rounded-xl bg-crobsa-700 hover:bg-crobsa-800 text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
          >
            <Check className="h-4 w-4" />
            <span>{isSaving ? 'جاري الحفظ...' : 'حفظ المراحل والترتيب'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
