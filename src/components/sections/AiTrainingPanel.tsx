import { useCallback, useEffect, useState } from 'react';
import {
  Brain,
  Save,
  Plus,
  Trash2,
  Send,
  Sparkles,
  Power,
  Loader2,
  CheckCircle2,
  MessageSquarePlus,
  RefreshCw,
} from 'lucide-react';
import type {
  AiTrainingCategory,
  AiTrainingExample,
  AiTrainingVoiceStyle,
} from '../../types';
import {
  addAiTrainingExample,
  buildTrainingPromptText,
  DEFAULT_AI_TRAINING,
  deleteAiTrainingExample,
  getAiTrainingConfig,
  listAiTrainingExamples,
  saveAiTrainingConfig,
  updateAiTrainingExample,
} from '../../services/cuidappDb';
import { OrvenOrb } from '../OrvenOrb';

interface AiTrainingPanelProps {
  onToast: (msg: string) => void;
}

const VOICE_STYLES: Array<{ id: AiTrainingVoiceStyle; label: string; desc: string }> = [
  { id: 'amigable', label: 'Amigable', desc: 'Cercana y natural' },
  { id: 'profesional', label: 'Profesional', desc: 'Asesor financiero' },
  { id: 'directa', label: 'Directa', desc: 'Ultra corta' },
  { id: 'motivadora', label: 'Motivadora', desc: 'Impulsa el ahorro' },
];

const CATEGORIES: Array<{ id: AiTrainingCategory; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'precios', label: 'Precios / Planes' },
  { id: 'reglas', label: 'Reglas' },
  { id: 'soporte', label: 'Soporte' },
  { id: 'comandos', label: 'Comandos' },
];

const QUICK_TEMPLATES: Array<{
  categoria: AiTrainingCategory;
  pregunta: string;
  respuesta: string;
}> = [
  {
    categoria: 'precios',
    pregunta: '¿Qué diferencia hay entre Pro, Plus y Ultra?',
    respuesta:
      'La versión Pro permite registrar todas tus compras y gastos sin actualizaciones, soporte ni IA. Plus añade actualizaciones, soporte directo y Orven IA. Ultra incluye soporte prioritario, actualizaciones y Orven IA siempre incluida.',
  },
  {
    categoria: 'soporte',
    pregunta: '¿Cómo contacto a soporte?',
    respuesta:
      'Si tienes versión Plus o Ultra, ve a la sección Mapa GPS y Servicios y baja hasta la tarjeta Soporte Directo para escribir por WhatsApp o correo.',
  },
  {
    categoria: 'comandos',
    pregunta: '¿Cómo registro una compra por voz?',
    respuesta:
      'Solo dime algo como: "compré 2 libras de arroz por 1.50" o "agrega un pan al carrito" y lo anoto al instante.',
  },
];

export function AiTrainingPanel({ onToast }: AiTrainingPanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [enabled, setEnabled] = useState<boolean>(DEFAULT_AI_TRAINING.enabled);
  const [voiceStyle, setVoiceStyle] = useState<AiTrainingVoiceStyle>(DEFAULT_AI_TRAINING.voiceStyle);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [welcomeMessage, setWelcomeMessage] = useState('');

  const [examples, setExamples] = useState<AiTrainingExample[]>([]);
  const [newCat, setNewCat] = useState<AiTrainingCategory>('general');
  const [newQuestion, setNewQuestion] = useState('');
  const [newAnswer, setNewAnswer] = useState('');
  const [addingExample, setAddingExample] = useState(false);

  // Live simulator
  const [testInput, setTestInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [testHistory, setTestHistory] = useState<Array<{ role: 'user' | 'ai'; text: string }>>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfg, exs] = await Promise.all([
        getAiTrainingConfig(),
        listAiTrainingExamples(60),
      ]);
      if (cfg) {
        setEnabled(Boolean(cfg.enabled));
        setVoiceStyle(cfg.voiceStyle || 'amigable');
        setSystemPrompt(cfg.systemPrompt || '');
        setWelcomeMessage(cfg.welcomeMessage || '');
      }
      setExamples(exs);
    } catch {
      onToast('No se pudo cargar el entrenamiento de la IA.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveAiTrainingConfig({
        enabled,
        voiceStyle,
        systemPrompt: systemPrompt.trim(),
        welcomeMessage: welcomeMessage.trim(),
      });
      onToast(
        enabled
          ? 'Entrenamiento guardado y activo para Orven IA.'
          : 'Entrenamiento guardado (en pausa).'
      );
    } catch {
      onToast('No se pudo guardar el entrenamiento.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddExample = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim() || !newAnswer.trim()) {
      onToast('Escribe la pregunta y la respuesta esperada.');
      return;
    }
    setAddingExample(true);
    try {
      const id = await addAiTrainingExample({
        categoria: newCat,
        pregunta: newQuestion.trim(),
        respuesta: newAnswer.trim(),
        enabled: true,
      });
      if (id) {
        setNewQuestion('');
        setNewAnswer('');
        onToast('Ejemplo agregado al entrenamiento de Orven IA.');
        const exs = await listAiTrainingExamples(60);
        setExamples(exs);
      }
    } catch {
      onToast('No se pudo guardar el ejemplo.');
    } finally {
      setAddingExample(false);
    }
  };

  const handleAddTemplate = async (tpl: (typeof QUICK_TEMPLATES)[number]) => {
    setAddingExample(true);
    try {
      const id = await addAiTrainingExample({ ...tpl, enabled: true });
      if (id) {
        onToast('Plantilla añadida al conocimiento.');
        const exs = await listAiTrainingExamples(60);
        setExamples(exs);
      }
    } catch {
      onToast('No se pudo agregar la plantilla.');
    } finally {
      setAddingExample(false);
    }
  };

  const handleToggleExample = async (item: AiTrainingExample) => {
    const next = !item.enabled;
    setExamples((prev) => prev.map((x) => (x.id === item.id ? { ...x, enabled: next } : x)));
    try {
      await updateAiTrainingExample(item.id, { enabled: next });
    } catch {
      setExamples((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, enabled: item.enabled } : x))
      );
      onToast('No se pudo cambiar el estado.');
    }
  };

  const handleDeleteExample = async (id: string) => {
    try {
      await deleteAiTrainingExample(id);
      setExamples((prev) => prev.filter((x) => x.id !== id));
      onToast('Ejemplo eliminado.');
    } catch {
      onToast('No se pudo eliminar el ejemplo.');
    }
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = testInput.trim();
    if (!msg || testing) return;

    setTestInput('');
    setTestHistory((prev) => [...prev, { role: 'user', text: msg }]);
    setTesting(true);
    try {
      const draftTraining = buildTrainingPromptText(
        { enabled: true, voiceStyle, systemPrompt },
        examples
      );
      const resp = await fetch('/api/orven/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: msg,
          context: 'Prueba del Administrador (Presupuesto: $200.00 | Gastado: $45.00 | Disponible: $155.00)',
          training: draftTraining,
          history: testHistory.slice(-4),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        reply?: string;
        actions?: Array<{ type?: string; nombre?: string }>;
        error?: string;
      };
      const actionNote =
        Array.isArray(data.actions) && data.actions.length > 0
          ? `\n\n[Acciones detectadas: ${data.actions
              .map((a) => `${a.type}${a.nombre ? ` (${a.nombre})` : ''}`)
              .join(', ')}]`
          : '';
      const reply = (data.reply || data.error || 'Sin respuesta de prueba.') + actionNote;
      setTestHistory((prev) => [...prev, { role: 'ai', text: reply }]);
    } catch {
      setTestHistory((prev) => [
        ...prev,
        { role: 'ai', text: 'No se pudo conectar con March-0.01 para la prueba.' },
      ]);
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-[22px] border border-[#00c853]/25 bg-[#0b110d] p-8 text-center text-sm text-[#9eb0a6] flex flex-col items-center gap-3">
        <Loader2 className="w-6 h-6 text-[#00e676] animate-spin" />
        Cargando estudio de entrenamiento...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Main Training Configuration */}
      <form
        onSubmit={(e) => void handleSaveConfig(e)}
        className="rounded-[22px] border border-[#00c853]/30 bg-gradient-to-b from-[#0e1b13]/95 to-[#0a100c]/95 p-5 shadow-xl space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
              <Brain className="w-5 h-5 text-[#00e676]" />
              Entrenamiento de Orven IA (March-0.01)
            </h2>
            <p className="text-xs text-[#9eb0a6]">
              Define cómo habla, sus reglas y respuestas exactas. Se aplica en vivo a todos los
              usuarios con Orven IA.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              className="min-h-[36px] px-3 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-white/10 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Recargar
            </button>
            <button
              type="button"
              onClick={() => setEnabled((v) => !v)}
              className={`min-h-[36px] px-3 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition ${
                enabled
                  ? 'border-[#00e676] bg-[#00c853]/20 text-[#00e676]'
                  : 'border-amber-500/50 bg-amber-500/15 text-amber-200'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {enabled ? 'Entrenamiento ACTIVO' : 'En pausa'}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-300 mb-1.5">
            Personalidad y tono de respuesta
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {VOICE_STYLES.map((st) => {
              const active = voiceStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setVoiceStyle(st.id)}
                  className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                    active
                      ? 'border-[#00e676] bg-[#00c853]/20 text-white'
                      : 'border-[#1f3328] bg-white/[0.03] text-[#9eb0a6] hover:bg-white/[0.07]'
                  }`}
                >
                  <div className="text-xs font-extrabold">{st.label}</div>
                  <div className="text-[11px] opacity-80">{st.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-bold text-slate-300">
              Instrucciones maestras (cómo debe comportarse siempre)
            </label>
            <span className="text-[11px] text-[#9eb0a6]">{systemPrompt.length}/1500</span>
          </div>
          <textarea
            rows={4}
            maxLength={1500}
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            placeholder="Ej: Siempre llama al usuario con respeto. Cuando pregunten por precios recuerda los planes Pro, Plus y Ultra. Da consejos cortos para ahorrar en compras del hogar."
            className="w-full rounded-xl border border-[#263d30] bg-[#070c09] px-3 py-2.5 text-sm text-white resize-y"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-bold text-slate-300">
              Saludo personalizado (opcional)
            </label>
            <span className="text-[11px] text-[#9eb0a6]">{welcomeMessage.length}/400</span>
          </div>
          <input
            type="text"
            maxLength={400}
            value={welcomeMessage}
            onChange={(e) => setWelcomeMessage(e.target.value)}
            placeholder="Ej: ¡Hola! Soy Orven IA de Cuidapp. Dime qué compraste o pregúntame tu saldo."
            className="w-full min-h-[42px] rounded-xl border border-[#263d30] bg-[#070c09] px-3 text-sm text-white"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] px-5 rounded-xl bg-[#00c853] hover:bg-[#009624] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-lg"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Guardando...' : 'Guardar entrenamiento'}
          </button>
        </div>
      </form>

      {/* Knowledge Base / Q&A Examples */}
      <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <MessageSquarePlus className="w-5 h-5 text-[#00e676]" />
              Base de Conocimiento y Respuestas ({examples.filter((e) => e.enabled).length} activas)
            </h3>
            <p className="text-xs text-[#9eb0a6]">
              Enséñale preguntas y respuestas exactas que Orven IA debe recordar.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.pregunta}
                type="button"
                disabled={addingExample}
                onClick={() => void handleAddTemplate(tpl)}
                className="px-2.5 py-1 rounded-lg border border-[#263d30] bg-white/5 hover:bg-[#00c853]/15 text-[11px] font-bold text-slate-200 cursor-pointer"
              >
                + {tpl.categoria}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => void handleAddExample(e)}
          className="rounded-xl border border-[#1f3328] bg-[#070c09] p-3.5 space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <select
              value={newCat}
              onChange={(e) => setNewCat(e.target.value as AiTrainingCategory)}
              className="min-h-[40px] rounded-xl border border-[#263d30] bg-[#0a100c] px-2.5 text-xs font-bold text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              maxLength={240}
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              placeholder="Cuando el usuario pregunte o diga..."
              className="sm:col-span-3 min-h-[40px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
            />
          </div>
          <textarea
            rows={2}
            maxLength={600}
            value={newAnswer}
            onChange={(e) => setNewAnswer(e.target.value)}
            placeholder="Respuesta o dato exacto que debe dar Orven IA..."
            className="w-full rounded-xl border border-[#263d30] bg-[#0a100c] px-3 py-2 text-sm text-white resize-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={addingExample}
              className="min-h-[36px] px-4 rounded-xl bg-[#00c853] hover:bg-[#009624] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingExample ? 'Agregando...' : 'Agregar ejemplo'}
            </button>
          </div>
        </form>

        <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
          {examples.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#1f3328] py-6 text-center text-xs text-[#9eb0a6]">
              Aún no hay ejemplos guardados. Agrega uno arriba o usa una plantilla rápida.
            </div>
          ) : (
            examples.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl border p-3 transition ${
                  item.enabled
                    ? 'border-[#1f3328] bg-[#0a120d]'
                    : 'border-[#1f3328]/50 bg-[#070b08] opacity-60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="rounded px-1.5 py-0.5 text-[10px] font-black uppercase bg-[#00c853]/15 text-[#00e676] border border-[#00c853]/30">
                        {item.categoria}
                      </span>
                      <span className="text-xs font-extrabold text-white break-words">
                        {item.pregunta}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 whitespace-pre-line break-words">
                      {item.respuesta}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleExample(item)}
                      title={item.enabled ? 'Pausar ejemplo' : 'Activar ejemplo'}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                        item.enabled
                          ? 'border-[#00c853]/50 bg-[#00c853]/15 text-[#00e676]'
                          : 'border-[#263d30] bg-white/5 text-[#9eb0a6]'
                      }`}
                    >
                      {item.enabled ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        'Off'
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteExample(item.id)}
                      title="Eliminar ejemplo"
                      className="p-1.5 rounded-lg border border-[#1f3328] text-[#9eb0a6] hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Live Test Simulator */}
      <div className="rounded-[22px] border border-emerald-400/30 bg-gradient-to-b from-[#0b1811]/95 to-[#070c09]/95 p-5 shadow-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#00e676]" />
              Probar entrenamiento en vivo
            </h3>
            <p className="text-xs text-[#9eb0a6]">
              Prueba al instante cómo responderá Orven IA con tus instrucciones y ejemplos actuales.
            </p>
          </div>
          <OrvenOrb state={testing ? 'thinking' : 'idle'} compact />
        </div>

        <div className="rounded-xl border border-[#1f3328] bg-[#050906] p-3 max-h-[220px] overflow-y-auto flex flex-col gap-2">
          {testHistory.length === 0 ? (
            <div className="text-xs text-[#9eb0a6] text-center py-4">
              Escribe una pregunta de prueba (ej. «¿Qué versión me recomiendas?» o «¿Cuánto me queda?»).
            </div>
          ) : (
            testHistory.map((m, i) => (
              <div
                key={`${m.role}-${i}`}
                className={`orven-msg-in px-3 py-2 rounded-2xl text-xs sm:text-sm whitespace-pre-line ${
                  m.role === 'user'
                    ? 'bg-[#00c853] text-white self-end max-w-[85%]'
                    : 'bg-[#101c15] border border-[#1f3328] text-slate-100 self-start max-w-[92%]'
                }`}
              >
                {m.text}
              </div>
            ))
          )}
        </div>

        <form onSubmit={(e) => void handleRunTest(e)} className="flex items-center gap-2">
          <input
            type="text"
            maxLength={500}
            value={testInput}
            onChange={(e) => setTestInput(e.target.value)}
            placeholder="Escribe una prueba para Orven IA..."
            className="flex-1 min-h-[42px] rounded-xl border border-[#263d30] bg-[#0a100c] px-3 text-sm text-white"
          />
          <button
            type="submit"
            disabled={testing}
            className="min-h-[42px] px-4 rounded-xl bg-[#00c853] hover:bg-[#009624] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Probar
          </button>
        </form>
      </div>
    </div>
  );
}
