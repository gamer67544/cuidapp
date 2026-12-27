import type {
  AiTrainingExample,
  CarritoItem,
  Categoria,
  Compra,
  GastoGeneral,
  ListaTiendaItem,
  Moneda,
  OrvenAction,
  Producto,
  Unidad,
  Urgencia,
} from '../types';
import { fmtMoney } from './format';

export interface OfflineSnapshot {
  updatedAt: number;
  moneda: Moneda;
  presupuesto: number;
  deuda: number;
  semanas: [number, number, number, number];
  semanaActiva: number;
  displayName: string;
  productos: Array<Pick<Producto, 'nombre' | 'categoria' | 'unidad' | 'precio'>>;
  compras: Array<Pick<Compra, 'producto' | 'total' | 'categoria' | 'fecha'>>;
  gastosGenerales: Array<Pick<GastoGeneral, 'detalle' | 'total' | 'urgencia'>>;
  listaTienda: Array<Pick<ListaTiendaItem, 'nombre' | 'tengo'>>;
  carrito: Array<Pick<CarritoItem, 'producto' | 'cantidad' | 'unidad' | 'total'>>;
  aiExamples: Array<Pick<AiTrainingExample, 'categoria' | 'pregunta' | 'respuesta' | 'enabled'>>;
}

export interface OfflinePendingAction {
  id: string;
  createdAt: number;
  action: OrvenAction;
}

const SNAPSHOT_PREFIX = 'cuidapp_offline_snapshot_';
const QUEUE_PREFIX = 'cuidapp_offline_queue_';

export function saveOfflineSnapshot(uid: string, snapshot: OfflineSnapshot): void {
  if (!uid) return;
  try {
    localStorage.setItem(SNAPSHOT_PREFIX + uid, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota errors
  }
}

export function loadOfflineSnapshot(uid: string): OfflineSnapshot | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(SNAPSHOT_PREFIX + uid);
    if (!raw) return null;
    return JSON.parse(raw) as OfflineSnapshot;
  } catch {
    return null;
  }
}

export function getOfflineQueue(uid: string): OfflinePendingAction[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(QUEUE_PREFIX + uid);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflinePendingAction[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineAction(uid: string, action: OrvenAction): OfflinePendingAction[] {
  const current = getOfflineQueue(uid);
  const next: OfflinePendingAction[] = [
    ...current,
    { id: `off_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, createdAt: Date.now(), action },
  ].slice(-60);
  try {
    localStorage.setItem(QUEUE_PREFIX + uid, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearOfflineQueue(uid: string): void {
  if (!uid) return;
  try {
    localStorage.removeItem(QUEUE_PREFIX + uid);
  } catch {
    // ignore
  }
}

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferCategory(name: string): Categoria {
  const n = normalizeText(name);
  if (/(jabon|detergente|papel|cloro|escoba|limpia|shampoo|pasta dental|esponja|toalla)/.test(n)) {
    return 'hogar';
  }
  if (/(cafe|dulce|chocolate|galleta|snack|helado|gaseosa|cola|caramelo|chicle|antojo|papas)/.test(n)) {
    return 'hormiga';
  }
  return 'comida';
}

function normalizeUnit(raw: string): Unidad {
  const u = normalizeText(raw);
  if (/^(kg|kilo|kilos|kilogramo|kilogramos)$/.test(u)) return 'kg';
  if (/^(lb|lbs|libra|libras)$/.test(u)) return 'lb';
  if (/^(g|gr|gramo|gramos)$/.test(u)) return 'g';
  if (/^(l|lt|lts|litro|litros)$/.test(u)) return 'lt';
  if (/^(ml|mililitro|mililitros)$/.test(u)) return 'ml';
  return 'und';
}

function matchTrainedExample(
  query: string,
  examples: OfflineSnapshot['aiExamples']
): string | null {
  const active = examples.filter((e) => e.enabled && e.pregunta.trim() && e.respuesta.trim());
  if (!active.length) return null;
  const qNorm = normalizeText(query);
  const qTokens = qNorm.split(' ').filter((w) => w.length >= 3);
  if (!qTokens.length) return null;

  let bestScore = 0;
  let bestAnswer: string | null = null;
  for (const ex of active) {
    const pNorm = normalizeText(ex.pregunta);
    if (pNorm === qNorm || (pNorm.length >= 5 && qNorm.includes(pNorm))) {
      return ex.respuesta.trim();
    }
    const pTokens = new Set(pNorm.split(' ').filter((w) => w.length >= 3));
    if (!pTokens.size) continue;
    let hits = 0;
    for (const tok of qTokens) {
      if (pTokens.has(tok)) hits++;
    }
    const score = hits / Math.max(1, Math.min(qTokens.length, pTokens.size));
    if (hits >= 2 && score >= 0.5 && score > bestScore) {
      bestScore = score;
      bestAnswer = ex.respuesta.trim();
    }
  }
  return bestAnswer;
}

export function runLocalOrvenEngine(
  message: string,
  snapshot: OfflineSnapshot | null
): { reply: string; actions: OrvenAction[] } {
  const cleanMsg = message.trim();
  const low = normalizeText(cleanMsg);
  const moneda: Moneda = snapshot?.moneda || '$';

  // 1) Check admin-trained Q&A cached locally first
  if (snapshot?.aiExamples?.length) {
    const trainedHit = matchTrainedExample(cleanMsg, snapshot.aiExamples);
    if (trainedHit) {
      return { reply: trainedHit, actions: [] };
    }
  }

  // 2) Greetings & Help
  if (/^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|oye orven|orven|como estas)$/.test(low)) {
    const name = snapshot?.displayName ? `, ${snapshot.displayName.split(' ')[0]}` : '';
    return {
      reply: `¡Hola${name}! Estoy en modo sin internet, pero igual puedo decirte tu saldo, lista, carrito y guardar tus compras para sincronizarlas después.`,
      actions: [],
    };
  }

  if (/(que puedes hacer|ayuda|comandos|sin internet|offline)/.test(low)) {
    return {
      reply:
        'Sin internet puedo decirte tu presupuesto, faltantes, carrito y precios del catálogo, además de guardar compras, gastos y productos para subirlos cuando vuelva la red.',
      actions: [],
    };
  }

  // 3) Checkout cart
  if (/\b(cobra|cobrar|finaliza|finalizar|pagar)\b.*\bcarrito\b|\bcobra todo\b/.test(low)) {
    const count = snapshot?.carrito.length || 0;
    if (count === 0) {
      return { reply: 'Tu carrito está vacío ahora mismo.', actions: [] };
    }
    return {
      reply: `Listo, dejé en cola el cobro de ${count} artículo(s) del carrito para sincronizar apenas vuelva el internet.`,
      actions: [{ type: 'finalizar_carrito' }],
    };
  }

  // 4) Budget / Summary / Debt queries
  if (/(presupuesto|saldo|disponible|gastado|gaste|cuanto tengo|resumen|deuda|semana)/.test(low)) {
    if (!snapshot) {
      return {
        reply: 'Aún no tengo una copia guardada de tu presupuesto en este dispositivo.',
        actions: [],
      };
    }
    const gastado = snapshot.compras.reduce((acc, c) => acc + Number(c.total || 0), 0);
    const gastosGen = snapshot.gastosGenerales.reduce((acc, g) => acc + Number(g.total || 0), 0);
    const disp = snapshot.presupuesto - gastado;
    const deudaTxt =
      snapshot.deuda > 0 ? ` Deuda registrada: ${fmtMoney(snapshot.deuda, moneda)}.` : '';
    return {
      reply: `Sin internet tu resumen guardado es: presupuesto ${fmtMoney(snapshot.presupuesto, moneda)}, gastado en compras ${fmtMoney(gastado, moneda)}, disponible ${fmtMoney(disp, moneda)} y gastos generales ${fmtMoney(gastosGen, moneda)}.${deudaTxt}`,
      actions: [],
    };
  }

  // 5) Missing shopping list items
  if (/(falta|faltante|faltantes|lista de tienda|pendiente|que compro|que comprar)/.test(low) && !/(pon|agrega|anota|mete)/.test(low)) {
    const faltantes = (snapshot?.listaTienda || []).filter((i) => !i.tengo).map((i) => i.nombre);
    if (!faltantes.length) {
      return { reply: 'Según tu copia local, no te falta nada en la lista de tienda.', actions: [] };
    }
    return {
      reply: `Te falta comprar: ${faltantes.slice(0, 12).join(', ')}.`,
      actions: [],
    };
  }

  // 6) Cart query
  if (/(carrito)/.test(low) && !/(agrega|mete|pon|anade|cobra|pagar|finaliza)/.test(low)) {
    const items = snapshot?.carrito || [];
    if (!items.length) {
      return { reply: 'Tu carrito está vacío.', actions: [] };
    }
    const sum = items.reduce((a, i) => a + Number(i.total || 0), 0);
    return {
      reply: `En el carrito tienes ${items.length} artículo(s) por ${fmtMoney(sum, moneda)}: ${items.map((i) => i.producto).slice(0, 8).join(', ')}.`,
      actions: [],
    };
  }

  // 7) Catalog price lookup ("cuanto cuesta el arroz", "precio de leche")
  const priceMatch = low.match(/(?:cuanto cuesta|cuanto vale|precio de|precio del|precio de la)\s+(.+)/);
  if (priceMatch && snapshot?.productos.length) {
    const term = priceMatch[1].trim();
    const hit = snapshot.productos.find((p) => {
      const pn = normalizeText(p.nombre);
      return pn.includes(term) || term.includes(pn);
    });
    if (hit) {
      return {
        reply: `${hit.nombre} está guardado en tu catálogo a ${fmtMoney(hit.precio, moneda)} por ${hit.unidad}.`,
        actions: [],
      };
    }
    return {
      reply: `No encontré "${term}" en tu catálogo guardado localmente.`,
      actions: [],
    };
  }

  // 8) General expenses ("pague 25 de internet", "gasto de luz 18")
  const expMatch = cleanMsg.match(
    /(?:pagu[eé]|gasto\s+(?:general\s+)?(?:de\s+)?|servicio\s+(?:de\s+)?)\s*(?:(\d+(?:[.,]\d+)?)\s+(?:de|en)\s+([a-zA-ZáéíóúÁÉÍÓÚñÑ\s]{2,35})|([a-zA-ZáéíóúÁÉÍÓÚñÑ\s]{2,35}?)\s+(?:por|de|en)?\s*\$?\s*(\d+(?:[.,]\d+)?))/i
  );
  if (expMatch && !/carrito|lista/.test(low)) {
    const amount = Number((expMatch[1] || expMatch[4] || '0').replace(',', '.')) || 0;
    const rawDetail = (expMatch[2] || expMatch[3] || '').trim();
    if (amount > 0 && rawDetail) {
      const detail = rawDetail.charAt(0).toUpperCase() + rawDetail.slice(1);
      const urgencia: Urgencia = /(luz|agua|internet|renta|alquiler|gas|colegio|medico)/.test(normalizeText(detail))
        ? 'alta'
        : 'baja';
      return {
        reply: `Guardé sin internet el gasto de ${detail} por ${fmtMoney(amount, moneda)}. Se sincronizará cuando vuelva tu conexión.`,
        actions: [{ type: 'add_gasto_general', nombre: detail, total: amount, urgencia }],
      };
    }
  }

  // 9) Add purchase, cart, or shopping list item
  const buyMatch = cleanMsg.match(
    /(?:compr[eé]|anota(?:\s+compra)?|registra|gast[eé]|agrega(?:\s+al\s+carrito)?|mete(?:\s+al\s+carrito)?|pon(?:\s+en\s+la\s+lista|\s+al\s+carrito)?|me\s+falta)\s+(?:(\d+(?:[.,]\d+)?)\s+)?(?:(kilos?|kg|libras?|lbs?|gramos?|gr?|litros?|lts?|l|ml|unidades?|und|paquetes?|fundas?)\s+(?:de\s+)?)?([a-zA-ZáéíóúÁÉÍÓÚñÑ\s]{2,40}?)(?:\s+(?:al\s+carrito|en\s+el\s+carrito|a\s+la\s+lista|en\s+la\s+lista))?(?:\s+(?:por|en|de|a)\s+\$?\s*(\d+(?:[.,]\d+)?))?(?:[.,!?\s]*)$/i
  );
  if (buyMatch) {
    const qty = Math.max(0.001, Number((buyMatch[1] || '1').replace(',', '.')) || 1);
    const rawUnit = buyMatch[2] || '';
    const rawName = (buyMatch[3] || '')
      .replace(/\b(al carrito|en el carrito|a la lista|en la lista)\b/gi, '')
      .trim();
    const rawAmt = Number((buyMatch[4] || '0').replace(',', '.')) || 0;

    if (rawName) {
      const cleanName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
      const isList = /(lista|me falta)/.test(low);
      const isCart = /carrito/.test(low);
      const unidad = rawUnit ? normalizeUnit(rawUnit) : 'und';
      const catalogHit = snapshot?.productos.find((p) => {
        const pn = normalizeText(p.nombre);
        const rn = normalizeText(cleanName);
        return pn === rn || pn.includes(rn) || rn.includes(pn);
      });

      if (isList) {
        return {
          reply: `Anoté "${cleanName}" en tu lista local. Se subirá apenas vuelva el internet.`,
          actions: [{ type: 'add_lista', nombre: cleanName }],
        };
      }

      const isTotal = /\b(por|en)\b/i.test(cleanMsg);
      const precio = isTotal ? 0 : rawAmt || catalogHit?.precio || 0;
      const total = isTotal ? rawAmt : Number((qty * precio).toFixed(2));
      const actType = isCart ? 'add_carrito' : 'add_compra';
      const moneyTxt = total > 0 ? ` por ${fmtMoney(total, moneda)}` : '';
      return {
        reply: isCart
          ? `Guardé ${qty} ${unidad} de ${cleanName}${moneyTxt} en el carrito (modo sin internet).`
          : `Registré ${qty} ${unidad} de ${cleanName}${moneyTxt} sin internet. Se sincronizará solo al reconectar.`,
        actions: [
          {
            type: actType,
            nombre: cleanName,
            cantidad: qty,
            unidad: catalogHit?.unidad && !rawUnit ? catalogHit.unidad : unidad,
            categoria: catalogHit?.categoria || inferCategory(cleanName),
            precio,
            total,
          },
        ],
      };
    }
  }

  return {
    reply:
      'Estoy en modo sin internet. Puedo decirte tu saldo, qué te falta, qué hay en el carrito, precios guardados, o anotar cosas como "compré 2 panes por 1" y sincronizarlas después.',
    actions: [],
  };
}
