import { useEffect, useState, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  doc,
  where,
} from 'firebase/firestore';
import { CheckCircle2, ClipboardList, Send } from 'lucide-react';
import { FAMILY_ID } from '../lib/assets';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { CustomModule, Member, ModuleResponse } from '../types/gweily';

interface ModulesPageProps {
  currentMember: Member;
  onNotify: (msg: string) => void;
}

export function ModulesPage({ currentMember, onNotify }: ModulesPageProps) {
  const [modules, setModules] = useState<CustomModule[]>([]);
  const [loading, setLoading] = useState(true);
  const [answersMap, setAnswersMap] = useState<Record<string, Record<string, string>>>({});
  const [submittedIds, setSubmittedIds] = useState<Record<string, boolean>>({});
  const [responsesByModule, setResponsesByModule] = useState<Record<string, ModuleResponse[]>>({});

  async function loadModules() {
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'custom_modules'), where('familyId', '==', FAMILY_ID), limit(30))
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CustomModule, 'id'>) }))
        .filter((m) => m.active);
      setModules(list);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'custom_modules');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadModules();
  }, []);

  async function handleViewResults(moduleId: string) {
    try {
      const snap = await getDocs(
        query(collection(db, 'custom_modules', moduleId, 'responses'), limit(50))
      );
      setResponsesByModule((prev) => ({
        ...prev,
        [moduleId]: snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ModuleResponse, 'id'>),
        })),
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `custom_modules/${moduleId}/responses`);
    }
  }

  async function handleSubmit(e: FormEvent, mod: CustomModule) {
    e.preventDefault();
    const answers = answersMap[mod.id] || {};
    try {
      await addDoc(collection(db, 'custom_modules', mod.id, 'responses'), {
        moduleId: mod.id,
        respondentId: currentMember.id,
        respondentName: currentMember.fullName,
        answers,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'custom_modules', mod.id), {
        responseCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      setSubmittedIds((prev) => ({ ...prev, [mod.id]: true }));
      onNotify(`تم إرسال مشاركتك في "${mod.title}".`);
      await loadModules();
      await handleViewResults(mod.id);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `custom_modules/${mod.id}/responses`);
    }
  }

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5">
        <h1 className="text-xl font-bold text-[#1B2D45] dark:text-white flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-[#0F5C6E] dark:text-[#DEB05B]" />
          <span>الاستطلاعات والنماذج العائلية</span>
        </h1>
        <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-1">
          استطلاعات الرأي والوحدات المخصصة التي يطلقها مشرفو عائلة جويلي مباشرة بدون تحديث التطبيق.
        </p>
      </section>

      {loading ? (
        <p className="text-xs text-center text-[#5A6778] py-8">جاري تحميل الاستطلاعات...</p>
      ) : modules.length === 0 ? (
        <div className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-10 text-center text-xs text-[#5A6778] dark:text-[#9AA8BC]">
          لا توجد استطلاعات نشطة حالياً. يمكن للمدير إضافة استطلاع جديد من مركز التحكم.
        </div>
      ) : (
        <div className="space-y-4">
          {modules.map((mod) => {
            const modAnswers = answersMap[mod.id] || {};
            const results = responsesByModule[mod.id];
            return (
              <section
                key={mod.id}
                className="bg-white dark:bg-[#151E2B] border border-[#E4E7EC] dark:border-[#243245] rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium text-[#0F5C6E] dark:text-[#DEB05B]">
                      {mod.moduleType === 'poll'
                        ? 'تصويت عائلي'
                        : mod.moduleType === 'survey'
                          ? 'استبيان'
                          : 'قسم إضافي'}{' '}
                      · {mod.responseCount} مشاركة
                    </p>
                    <h2 className="text-base font-bold text-[#1B2D45] dark:text-white mt-0.5">
                      {mod.title}
                    </h2>
                    {mod.description && (
                      <p className="text-xs text-[#5A6778] dark:text-[#9AA8BC] mt-1">
                        {mod.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleViewResults(mod.id)}
                    className="text-xs font-medium text-[#0F5C6E] dark:text-[#DEB05B] hover:underline cursor-pointer"
                  >
                    عرض المشاركات
                  </button>
                </div>

                {submittedIds[mod.id] ? (
                  <div className="p-3.5 rounded-xl bg-[#EDF7F3] dark:bg-[#162C24] text-xs text-[#1E634B] dark:text-[#86DAB8] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>شكراً لمشاركتك! تم حفظ إجابتك بنجاح.</span>
                  </div>
                ) : (
                  <form onSubmit={(e) => handleSubmit(e, mod)} className="space-y-3">
                    {mod.fields.map((field) => (
                      <div key={field.id}>
                        <label className="block text-xs font-semibold text-[#2C3A4B] dark:text-[#E2E8F0] mb-1">
                          {field.label}
                        </label>
                        {field.type === 'select' && field.options && field.options.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {field.options.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setAnswersMap((prev) => ({
                                    ...prev,
                                    [mod.id]: { ...modAnswers, [field.id]: opt },
                                  }))
                                }
                                className={`px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer border transition-colors ${
                                  modAnswers[field.id] === opt
                                    ? 'bg-[#1B2D45] dark:bg-[#C8963E] text-white dark:text-[#0D131C] border-transparent'
                                    : 'bg-[#F8F9FB] dark:bg-[#0D131C] border-[#DCE1E8] dark:border-[#243245]'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        ) : field.type === 'textarea' ? (
                          <textarea
                            rows={2}
                            required
                            value={modAnswers[field.id] || ''}
                            onChange={(e) =>
                              setAnswersMap((prev) => ({
                                ...prev,
                                [mod.id]: { ...modAnswers, [field.id]: e.target.value },
                              }))
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
                          />
                        ) : (
                          <input
                            type={field.type === 'number' ? 'number' : 'text'}
                            required
                            value={modAnswers[field.id] || ''}
                            onChange={(e) =>
                              setAnswersMap((prev) => ({
                                ...prev,
                                [mod.id]: { ...modAnswers, [field.id]: e.target.value },
                              }))
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-[#DCE1E8] dark:border-[#243245] bg-[#F8F9FB] dark:bg-[#0D131C] text-xs"
                          />
                        )}
                      </div>
                    ))}
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#0F5C6E] dark:bg-[#C8963E] text-white dark:text-[#0D131C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5 rotate-180" />
                      <span>إرسال الإجابة</span>
                    </button>
                  </form>
                )}

                {results && results.length > 0 && (
                  <div className="pt-3 border-t border-[#F0F2F5] dark:border-[#223042] space-y-2">
                    <p className="text-xs font-semibold text-[#5A6778] dark:text-[#9AA8BC]">
                      أحدث المشاركات ({results.length})
                    </p>
                    {results.slice(0, 6).map((res) => (
                      <div key={res.id} className="text-xs text-[#3C4A5B] dark:text-[#CBD5E1] bg-[#F8F9FB] dark:bg-[#0D131C] rounded-xl p-3">
                        <span className="font-bold">{res.respondentName}: </span>
                        <span>{Object.values(res.answers).join(' · ')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
