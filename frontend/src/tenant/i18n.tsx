import { createContext, useContext, useState, type ReactNode } from "react";

export type Lang = "en" | "es";

const en = {
  nav: { home: "Home", invoices: "My Invoices", financing: "Get paid early", payments: "Payments", statements: "Statements", connections: "Connected apps" },
  common: { logout: "Log out", viewAll: "View all", back: "Back", confirm: "Confirm", cancel: "Cancel", continue: "Continue", language: "Language", help: "Help" },
  home: {
    greeting: "Good morning", available: "Available balance", inTransit: "Money in transit", inTransitSub: "Buyer payments on the way",
    cta: "Get paid early", ctaSub: "Turn an approved invoice into cash in minutes", recent: "Recent activity", eligible: "ready to finance",
    payEarly: "Finance an invoice", accounts: "Your accounts",
  },
  invoices: {
    title: "My invoices", sub: "Your receivables and their status", request: "Request early payment", eligibleTag: "Eligible",
    buyer: "Buyer", amount: "Amount", due: "Due", status: "Status", advance: "Advance", reservePending: "Reserve pending", none: "No invoices yet — connect your accounting tool to import them.",
    statuses: { submitted: "Submitted", verifying: "Verifying", buyer_confirmed: "Buyer confirmed", approved: "Approved", advanced: "Advanced", maturing: "Awaiting buyer", repaid: "Repaid", disputed: "On hold" },
  },
  fin: {
    title: "Get paid early", pick: "Choose an invoice to finance", offer: "Your offer", invoice: "Invoice", faceValue: "Invoice value",
    advanceRate: "Advance rate", fee: "Fee (3%)", net: "You receive", arrives: "Funds arrive", arrivesVal: "in minutes, to your USD account",
    nowLabel: "Now", youGetNow: "You receive today", reserveReleased: "Reserve released",
    reserveSub: "Released the moment {buyer} pays the invoice", totalReceive: "Total you receive",
    reserveExplainer: "We hold the rest back as a reserve and release it the moment your buyer pays. Your only cost is the 3% fee.",
    confirm: "Confirm & get paid", confirmed: "Done — your money is on the way", confirmedSub: "Funds will land in your account in a few minutes.",
    confirmedReserve: "Plus {amount} reserve, released when {buyer} pays.",
    none: "No invoices are eligible for early payment right now.", noFee: "Your only cost is the 3% fee · the reserve comes back when your buyer pays",
  },
  det: {
    back: "All invoices", received: "You received", underwriting: "Underwriting…",
    timeline: { created: "Created", financed: "Financed", settled: "Settled" },
  },
  rails: {
    show: "Show the rails", hide: "Hide the rails", caption: "See what just happened under the hood",
    title: "On-chain · XRPL Devnet", pending: "On-chain settlement in progress…",
    mintTitle: "Invoice tokenized", mintSub: "Your receivable became an on-chain asset (MPToken)",
    advanceTitle: "Advance funded", advanceSub: "Paid from the lender vault in RLUSD (XLS-65 / XLS-66)",
    fxTitle: "Converted to pesos", fxSub: "Swapped on-chain on the AMM @ {rate}",
    settleTitle: "Buyer settled", settleSub: "The loan repaid the pool with yield",
  },
  pay: {
    title: "Payments & accounts", accounts: "Your accounts", iban: "Virtual IBAN", incoming: "Incoming & payouts", txns: "Transactions",
    in: "In", out: "Out", pending: "Pending", completed: "Completed", export: "Export statement", railsNote: "Settled instantly over regulated rails. Account & IBAN provided by AMINA Bank.",
    reservePending: "Reserve · released when buyer pays", reserveReleased: "Reserve released",
    empty: "No payments yet — finance an invoice and it'll show up here.",
  },
  conn: {
    title: "Connected apps", sub: "Connect your accounting tool so we import your CFDIs automatically.",
    connect: "Connect", connected: "Connected", configure: "Configure", available: "Available", onboard: "Recommended next step",
  },
  status: { active: "Active", onboarding: "Onboarding", review: "In review" },
  create: {
    newInvoice: "New invoice", title: "Create an invoice", recipient: "Recipient (US buyer)", recipientHint: "Who owes you on this invoice",
    amount: "Amount", currency: "Currency", dueDate: "Due date", reference: "Reference (optional)", submit: "Create invoice",
    creating: "Creating…", pickRecipient: "Select a buyer", required: "Please complete the required fields.",
  },
  states: { loading: "Loading…", error: "Couldn't reach the server. Try again.", retry: "Retry", emptyInvoices: "No invoices yet. Create your first one to get paid early." },
};

const es: typeof en = {
  nav: { home: "Inicio", invoices: "Mis facturas", financing: "Cobra hoy", payments: "Pagos", statements: "Estados", connections: "Apps conectadas" },
  common: { logout: "Cerrar sesión", viewAll: "Ver todo", back: "Atrás", confirm: "Confirmar", cancel: "Cancelar", continue: "Continuar", language: "Idioma", help: "Ayuda" },
  home: {
    greeting: "Buenos días", available: "Saldo disponible", inTransit: "Dinero en tránsito", inTransitSub: "Pagos de clientes en camino",
    cta: "Cobra hoy tus facturas", ctaSub: "Convierte una factura aprobada en efectivo en minutos", recent: "Actividad reciente", eligible: "listas para financiar",
    payEarly: "Financiar una factura", accounts: "Tus cuentas",
  },
  invoices: {
    title: "Mis facturas", sub: "Tus cuentas por cobrar y su estatus", request: "Solicitar pago anticipado", eligibleTag: "Elegible",
    buyer: "Cliente", amount: "Monto", due: "Vence", status: "Estatus", advance: "Anticipo", reservePending: "Reserva pendiente", none: "Aún no hay facturas — conecta tu sistema contable para importarlas.",
    statuses: { submitted: "Enviada", verifying: "Verificando", buyer_confirmed: "Confirmada por cliente", approved: "Aprobada", advanced: "Anticipada", maturing: "Esperando al cliente", repaid: "Pagada", disputed: "En revisión" },
  },
  fin: {
    title: "Cobra hoy", pick: "Elige una factura para financiar", offer: "Tu oferta", invoice: "Factura", faceValue: "Valor de la factura",
    advanceRate: "Tasa de anticipo", fee: "Comisión (3%)", net: "Recibes", arrives: "Los fondos llegan", arrivesVal: "en minutos, a tu cuenta en USD",
    nowLabel: "Ahora", youGetNow: "Recibes hoy", reserveReleased: "Reserva liberada",
    reserveSub: "Se libera en cuanto {buyer} paga la factura", totalReceive: "Total que recibes",
    reserveExplainer: "Retenemos el resto como reserva y lo liberamos en cuanto tu cliente paga. Tu único costo es la comisión del 3%.",
    confirm: "Confirmar y cobrar", confirmed: "Listo — tu dinero está en camino", confirmedSub: "Los fondos llegarán a tu cuenta en unos minutos.",
    confirmedReserve: "Más {amount} de reserva, liberada cuando {buyer} pague.",
    none: "Por ahora no hay facturas elegibles para pago anticipado.", noFee: "Tu único costo es la comisión del 3% · la reserva regresa cuando tu cliente paga",
  },
  det: {
    back: "Todas las facturas", received: "Recibiste", underwriting: "Evaluando…",
    timeline: { created: "Creada", financed: "Financiada", settled: "Liquidada" },
  },
  rails: {
    show: "Ver los rieles", hide: "Ocultar los rieles", caption: "Mira lo que pasó por debajo",
    title: "On-chain · XRPL Devnet", pending: "Liquidación on-chain en progreso…",
    mintTitle: "Factura tokenizada", mintSub: "Tu cuenta por cobrar se volvió un activo on-chain (MPToken)",
    advanceTitle: "Anticipo fondeado", advanceSub: "Pagado desde el vault de prestamistas en RLUSD (XLS-65 / XLS-66)",
    fxTitle: "Convertido a pesos", fxSub: "Intercambiado on-chain en el AMM @ {rate}",
    settleTitle: "Cliente liquidó", settleSub: "El préstamo pagó al pool con rendimiento",
  },
  pay: {
    title: "Pagos y cuentas", accounts: "Tus cuentas", iban: "IBAN virtual", incoming: "Entradas y salidas", txns: "Movimientos",
    in: "Entrada", out: "Salida", pending: "Pendiente", completed: "Completado", export: "Exportar estado", railsNote: "Liquidado al instante sobre rieles regulados. Cuenta e IBAN provistos por AMINA Bank.",
    reservePending: "Reserva · se libera cuando el cliente paga", reserveReleased: "Reserva liberada",
    empty: "Aún no hay pagos — financia una factura y aparecerá aquí.",
  },
  conn: {
    title: "Apps conectadas", sub: "Conecta tu sistema contable para importar tus CFDIs automáticamente.",
    connect: "Conectar", connected: "Conectado", configure: "Configurar", available: "Disponible", onboard: "Siguiente paso recomendado",
  },
  status: { active: "Activa", onboarding: "Onboarding", review: "En revisión" },
  create: {
    newInvoice: "Nueva factura", title: "Crear una factura", recipient: "Cliente (comprador EE. UU.)", recipientHint: "Quién te debe en esta factura",
    amount: "Monto", currency: "Moneda", dueDate: "Fecha de vencimiento", reference: "Referencia (opcional)", submit: "Crear factura",
    creating: "Creando…", pickRecipient: "Selecciona un cliente", required: "Completa los campos requeridos.",
  },
  states: { loading: "Cargando…", error: "No pudimos conectar con el servidor. Inténtalo de nuevo.", retry: "Reintentar", emptyInvoices: "Aún no tienes facturas. Crea la primera para cobrar hoy." },
};

const DICT = { en, es };
export type Dict = typeof en;

interface LangCtx { lang: Lang; setLang: (l: Lang) => void; t: Dict }
const Ctx = createContext<LangCtx>({ lang: "en", setLang: () => {}, t: en });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>("es"); // the real user is Mexican — default ES
  return <Ctx.Provider value={{ lang, setLang, t: DICT[lang] }}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLang() {
  return useContext(Ctx);
}
