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
  shell: {
    navVerification: "Verification", viewingAs: "Viewing as", impersonationSuffix: "(impersonation)", exitToAdmin: "Exit to admin", notificationsAria: "Pending items",
    footer: "· Invoice financing for exporters · CFDI/SAT verified · settlement via SPEI (MXN) and RLUSD (USD) · Your data is transmitted encrypted. Demo on XRPL Devnet.",
  },
  homex: {
    transferToBank: "Transfer to your bank", convertToMxn: "Convert to MXN", inMxn: "in MXN", pending: "To do", earlyPaymentPrefix: "Early payment · ",
    convertError: "Couldn't convert. Check the available amount.", convertTitle: "Convert USD → MXN", convertRateLine: "At {rate} MXN/USD via on-chain AMM (XRPL)", done: "Done", amountUsd: "Amount (USD)", available: "Available", all: "Max", youReceive: "You receive", exchangeRate: "Exchange rate", saveVsBank: "You save vs bank", convert: "Convert", convertFootnote: "On-chain FX (XLS-30 AMM) · ~0.5% vs ~3% at a bank.",
    withdrawError: "Couldn't transfer. Check the available amount.", sentBySpei: "Sent via SPEI to {institution}", toYourAccount: "To your account", transfer: "Transfer", withdrawFootnote: "Instant settlement via SPEI.",
  },
  vrf: {
    heading: "Verification", subtitle: "Know Your Customer (KYC) — required once before you can finance.",
    docs: {
      constancia: { name: "Proof of Tax Status", hint: "SAT document showing your RFC" },
      acta: { name: "Articles of Incorporation", hint: "Company deed" },
      rep_id: { name: "Legal Representative ID", hint: "Valid INE or passport" },
      address: { name: "Proof of Address", hint: "Bill from the last 3 months" },
      bank: { name: "Bank Cover Sheet (CLABE)", hint: "Account statement or cover sheet" },
    },
    address: "Address", country: "Country", mexico: "Mexico", status: "Status", complete: "All documents complete", docsCount: "{n}/{total} documents", documents: "Documents", loading: "Loading…", privacy: "Your documents are encrypted and shared only with zetlar's compliance team.", statusReview: "Under review", statusIncomplete: "Incomplete", statusPending: "Pending", uploadedFallback: "Document uploaded", remove: "Remove", upload: "Upload",
  },
  cnx: {
    title: "Connections", subtitle: "Connect your data: invoices flow in on their own and advances go out to your bank.",
    unlockCollectTitle: "Get paid", unlockCollectSub: "Link an account (CLABE) to receive advances via SPEI.", unlockImportTitle: "Import invoices", unlockImportSub: "Connect the SAT or your accounting tool to pull in your CFDIs.",
    sources: "Sources", loading: "Loading…", shieldLive: "Belvo connected · live sandbox environment.", shieldDemo: "Demo mode · connections are simulated (Belvo turns on once the sandbox keys are configured).",
    badgeReady: "Ready", badgePending: "Pending", statusConnected: "Connected", statusAvailable: "Available", btnDisconnect: "Disconnect", btnConnect: "Connect", btnSync: "Sync", importedCount: "{count} invoices imported", importReady: "Ready to import your CFDIs",
    stepBankConnecting: "Connecting to your bank…", stepBankVerifying: "Verifying the account (micro-deposit)…", stepSatAuthorizing: "Authorizing with the SAT…", stepSatImporting: "Importing your CFDIs…", stepProviderConnecting: "Connecting {provider}…", stepSyncing: "Syncing invoices…",
    modalTitle: "Connect · {name}", openingBelvo: "Opening Belvo…", labelBank: "Bank", labelClabe: "CLABE (18 digits)", labelRfc: "RFC", labelCiec: "CIEC password", ciecNotice: "Your credentials go straight to the SAT via Belvo — we don't store them.", labelProvider: "Provider",
  },
  wallet: {
    title: "Your XRPL wallet", subtitle: "Connect your own wallet to prove you control the payout address — non-custodial, no keys shared.",
    connect: "Connect wallet", blurb: "Receive advances to an address only you control.",
    scanTitle: "Scan with Xaman", scanSub: "Open the Xaman app and scan, or tap the link on your phone.", openApp: "Open in Xaman",
    waiting: "Waiting for approval…", demoNote: "Demo mode · resolves to your seeded address (goes live once Xaman keys are set).",
    connected: "Wallet connected", proven: "Address proof verified in your wallet — no seed ever left your device.",
    balance: "Balance", viewExplorer: "View on explorer", disconnect: "Disconnect", retry: "Try again", cancelled: "Sign-in cancelled. Try again.",
  },
  payx: {
    earlyPayment: "Early payment", financingFee: "Financing fee", bankTransfer: "Transfer to your bank", conversion: "Conversion USD → MXN · {mxn} MXN",
    csvDate: "Date", csvDescription: "Description", csvCounterparty: "Counterparty", csvAmount: "Amount", csvStatus: "Status", balance: "Balance {amount}",
    receiptHeader: "RECEIPT · zetlar", rConcept: "Concept:", rCounterparty: "Counterparty:", rValueDate: "Value date:", rAmount: "Amount:", rStatus: "Status:", rBalanceAfter: "Balance after:", rBeneficiary: "Beneficiary:", receiptFooter: "Settlement via SPEI (MXN) / RLUSD (USD) over XRPL.",
    statusPending: "Pending", statusCompleted: "Completed", modalTitle: "Receipt", mCounterparty: "Counterparty", mValueDate: "Value date", mStatus: "Status", mBalanceAfter: "Balance after", mBeneficiary: "Beneficiary", downloadReceipt: "Download receipt", copyIban: "Copy IBAN",
  },
  tsk: {
    connectTitle: "Connect the SAT", connectSub: "Import your invoices (CFDIs) automatically", kycTitle: "Complete your verification", kycSub: "{n}/{total} documents · required to finance",
    financeTitleOne: "{n} invoice ready for an advance", financeTitleMany: "{n} invoices ready for an advance", financeSub: "Request your early payment",
    withdrawTitle: "{amount} ready to transfer", withdrawSub: "Send them to your bank account (SPEI)", dueTitle: "Invoice {ref} due soon",
  },
  civ: { exporter: "Exporter", failed: "Failed", close: "Close" },
  detx: {
    confirmHeading: "Confirm this invoice to unlock financing", confirmBody: "Your buyer confirms the invoice is genuine. Adding their bank's co-signature is a little more legwork for them — and advances you more.", sending: "Sending…",
    buyerAndBank: "Buyer + bank — get {amount}", buyerOnly: "Buyer only — get {amount}", buyerAndBankConfirmation: "Buyer + bank confirmation", buyerOnlyConfirmation: "Buyer-only confirmation", buyer: "Buyer", bank: "Bank", pending: "pending",
    signingRequestsSent: "Signing requests sent", eachPartySigns: "Each party signs from their own link — you never see their codes.", refreshing: "Refreshing…", refreshStatus: "Refresh status",
    financingContract: "Financing contract", contractAccepted: "{debtor} accepted the contract on-chain — a trust-minimised agreement on a shared ledger.", contractOffered: "Offered to {debtor} as an on-chain credential, awaiting acceptance.", accepted: "Accepted", buyerAccepts: "Buyer accepts",
  },
  rls: {
    anchoredTitle: "Invoice anchored on-chain", anchoredSub: "Encrypted invoice committed to a shared ledger — public hash, private contents. Kills double-pledging.",
    contractAcceptedTitle: "Contract accepted by buyer", contractOfferedTitle: "Financing contract offered", contractAcceptedSub: "The US buyer accepted the contract on-chain (XLS-70) — a trust-minimised agreement.", contractOfferedSub: "Offered to the US buyer as an on-chain credential — awaiting their acceptance.",
  },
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
  shell: {
    navVerification: "Verificación", viewingAs: "Viendo como", impersonationSuffix: "(suplantación)", exitToAdmin: "Salir a admin", notificationsAria: "Pendientes",
    footer: "· Financiamiento de facturas para exportadores · CFDI/SAT verificado · liquidación por SPEI (MXN) y RLUSD (USD) · Tus datos se transmiten cifrados. Demo sobre XRPL Devnet.",
  },
  homex: {
    transferToBank: "Transferir a tu banco", convertToMxn: "Convertir a MXN", inMxn: "en MXN", pending: "Pendientes", earlyPaymentPrefix: "Pago anticipado · ",
    convertError: "No se pudo convertir. Revisa el monto disponible.", convertTitle: "Convertir USD → MXN", convertRateLine: "A {rate} MXN/USD vía AMM on-chain (XRPL)", done: "Listo", amountUsd: "Monto (USD)", available: "Disponible", all: "Todo", youReceive: "Recibes", exchangeRate: "Tipo de cambio", saveVsBank: "Ahorras vs banco", convert: "Convertir", convertFootnote: "FX on-chain (XLS-30 AMM) · ~0.5% vs ~3% del banco.",
    withdrawError: "No se pudo transferir. Revisa el monto disponible.", sentBySpei: "Enviado por SPEI a {institution}", toYourAccount: "A tu cuenta", transfer: "Transferir", withdrawFootnote: "Liquidación instantánea por SPEI.",
  },
  vrf: {
    heading: "Verificación", subtitle: "Conoce a tu cliente (KYC) — necesario una sola vez para financiar.",
    docs: {
      constancia: { name: "Constancia de Situación Fiscal", hint: "Documento del SAT con tu RFC" },
      acta: { name: "Acta Constitutiva", hint: "Escritura de la empresa" },
      rep_id: { name: "ID del Representante Legal", hint: "INE o pasaporte vigente" },
      address: { name: "Comprobante de Domicilio", hint: "Recibo ≤ 3 meses" },
      bank: { name: "Carátula Bancaria (CLABE)", hint: "Estado de cuenta o carátula" },
    },
    address: "Domicilio", country: "País", mexico: "México", status: "Estatus", complete: "Documentos completos", docsCount: "{n}/{total} documentos", documents: "Documentos", loading: "Cargando…", privacy: "Tus documentos se cifran y se comparten solo con el equipo de cumplimiento de zetlar.", statusReview: "En revisión", statusIncomplete: "Incompleto", statusPending: "Pendiente", uploadedFallback: "Documento cargado", remove: "Quitar", upload: "Subir",
  },
  cnx: {
    title: "Conexiones", subtitle: "Conecta tus datos: las facturas entran solas y los anticipos salen a tu banco.",
    unlockCollectTitle: "Cobrar", unlockCollectSub: "Vincula una cuenta (CLABE) para recibir anticipos por SPEI.", unlockImportTitle: "Importar facturas", unlockImportSub: "Conecta el SAT o tu contabilidad para traer tus CFDIs.",
    sources: "Fuentes", loading: "Cargando…", shieldLive: "Belvo conectado · entorno sandbox en vivo.", shieldDemo: "Modo demo · las conexiones se simulan (Belvo se activa al configurar las llaves sandbox).",
    badgeReady: "Listo", badgePending: "Pendiente", statusConnected: "Conectado", statusAvailable: "Disponible", btnDisconnect: "Desconectar", btnConnect: "Conectar", btnSync: "Sincronizar", importedCount: "{count} facturas importadas", importReady: "Listo para importar tus CFDIs",
    stepBankConnecting: "Conectando con tu banco…", stepBankVerifying: "Verificando la cuenta (micro-depósito)…", stepSatAuthorizing: "Autorizando con el SAT…", stepSatImporting: "Importando tus CFDIs…", stepProviderConnecting: "Conectando {provider}…", stepSyncing: "Sincronizando facturas…",
    modalTitle: "Conectar · {name}", openingBelvo: "Abriendo Belvo…", labelBank: "Banco", labelClabe: "CLABE (18 dígitos)", labelRfc: "RFC", labelCiec: "Contraseña CIEC", ciecNotice: "Tus credenciales van directo al SAT vía Belvo — no las guardamos.", labelProvider: "Proveedor",
  },
  wallet: {
    title: "Tu wallet XRPL", subtitle: "Conecta tu propia wallet para comprobar que controlas la dirección de cobro — sin custodia, sin compartir llaves.",
    connect: "Conectar wallet", blurb: "Recibe los anticipos en una dirección que solo tú controlas.",
    scanTitle: "Escanea con Xaman", scanSub: "Abre la app de Xaman y escanea, o toca el enlace en tu móvil.", openApp: "Abrir en Xaman",
    waiting: "Esperando aprobación…", demoNote: "Modo demo · se resuelve con tu dirección sembrada (en vivo al configurar las llaves de Xaman).",
    connected: "Wallet conectada", proven: "Prueba de dirección verificada en tu wallet — ninguna llave salió de tu dispositivo.",
    balance: "Saldo", viewExplorer: "Ver en el explorador", disconnect: "Desconectar", retry: "Reintentar", cancelled: "Inicio de sesión cancelado. Inténtalo de nuevo.",
  },
  payx: {
    earlyPayment: "Pago anticipado", financingFee: "Comisión de financiamiento", bankTransfer: "Transferencia a tu banco", conversion: "Conversión USD → MXN · {mxn} MXN",
    csvDate: "Fecha", csvDescription: "Concepto", csvCounterparty: "Contraparte", csvAmount: "Monto", csvStatus: "Estado", balance: "Saldo {amount}",
    receiptHeader: "COMPROBANTE · zetlar", rConcept: "Concepto:", rCounterparty: "Contraparte:", rValueDate: "Fecha valor:", rAmount: "Monto:", rStatus: "Estado:", rBalanceAfter: "Saldo despues:", rBeneficiary: "Beneficiario:", receiptFooter: "Liquidacion por SPEI (MXN) / RLUSD (USD) sobre XRPL.",
    statusPending: "Pendiente", statusCompleted: "Completado", modalTitle: "Comprobante", mCounterparty: "Contraparte", mValueDate: "Fecha valor", mStatus: "Estado", mBalanceAfter: "Saldo después", mBeneficiary: "Beneficiario", downloadReceipt: "Descargar comprobante", copyIban: "Copiar IBAN",
  },
  tsk: {
    connectTitle: "Conecta el SAT", connectSub: "Importa tus facturas (CFDIs) automáticamente", kycTitle: "Completa tu verificación", kycSub: "{n}/{total} documentos · necesaria para financiar",
    financeTitleOne: "{n} factura lista para anticipo", financeTitleMany: "{n} facturas listas para anticipo", financeSub: "Solicita tu pago anticipado",
    withdrawTitle: "{amount} listos para transferir", withdrawSub: "Envíalos a tu cuenta bancaria (SPEI)", dueTitle: "Factura {ref} vence pronto",
  },
  civ: { exporter: "Exportador", failed: "Falló", close: "Cerrar" },
  detx: {
    confirmHeading: "Confirma esta factura para habilitar el financiamiento", confirmBody: "Tu comprador confirma que la factura es genuina. Agregar la cofirma de su banco implica un poco más de trámite para ellos, y te adelanta más.", sending: "Enviando…",
    buyerAndBank: "Comprador + banco — recibe {amount}", buyerOnly: "Solo comprador — recibe {amount}", buyerAndBankConfirmation: "Confirmación de comprador + banco", buyerOnlyConfirmation: "Confirmación solo del comprador", buyer: "Comprador", bank: "Banco", pending: "pendiente",
    signingRequestsSent: "Solicitudes de firma enviadas", eachPartySigns: "Cada parte firma desde su propio enlace — nunca ves sus códigos.", refreshing: "Actualizando…", refreshStatus: "Actualizar estado",
    financingContract: "Contrato de financiamiento", contractAccepted: "{debtor} aceptó el contrato on-chain — un acuerdo de confianza minimizada sobre un libro mayor compartido.", contractOffered: "Ofrecido a {debtor} como credencial on-chain, en espera de aceptación.", accepted: "Aceptado", buyerAccepts: "El comprador acepta",
  },
  rls: {
    anchoredTitle: "Factura anclada on-chain", anchoredSub: "Factura cifrada registrada en un libro mayor compartido — hash público, contenido privado. Elimina el doble empeño.",
    contractAcceptedTitle: "Contrato aceptado por el comprador", contractOfferedTitle: "Contrato de financiamiento ofrecido", contractAcceptedSub: "El comprador en EE. UU. aceptó el contrato on-chain (XLS-70) — un acuerdo de confianza minimizada.", contractOfferedSub: "Ofrecido al comprador en EE. UU. como credencial on-chain — en espera de su aceptación.",
  },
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
