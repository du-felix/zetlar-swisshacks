// Single source of truth for all marketing copy.
// Two locales, identical shape. Edit text here — components read from `t`.
// ES is written to read natively (Mexican business Spanish), not translated.

export type Lang = 'en' | 'es';

export interface StatusBadge {
  label: string;
  tone: 'live' | 'build' | 'pilot';
}

export interface Content {
  meta: { title: string; description: string };
  nav: {
    links: { href: string; label: string }[];
    cta: string;
    login: string; // label for the "log in" link → app.zetlar.com
    langLabel: string;
    langTo: string; // label of the *other* language
    langHref: string; // path to the other language
  };
  hero: {
    badge: string;
    kicker: string;
    title: string;
    titleAccent: string;
    subhead: string;
    formLabel: string;
    formPlaceholder: string;
    formCta: string;
    formMicro: string;
    formSuccess: string; // {email} is replaced
    formError: string;
    formInvalid: string;
    formLoading: string;
    proof: string[];
  };
  problem: {
    eyebrow: string;
    title: string;
    body: string;
    cards: { title: string; body: string }[];
  };
  how: {
    eyebrow: string;
    title: string;
    sub: string;
    steps: { n: string; title: string; body: string }[];
  };
  ledger: {
    eyebrow: string;
    title: string;
    lead: string;
    items: { title: string; body: string }[];
  };
  trust: {
    eyebrow: string;
    title: string;
    sub: string;
    body: string;
    items: { title: string; body: string; status: StatusBadge }[];
    note: string;
  };
  partners: {
    eyebrow: string;
    title: string;
    body: string;
    cta: string;
    ctaHref: string;
  };
  faq: {
    eyebrow: string;
    title: string;
    items: { q: string; a: string }[];
  };
  footer: {
    tagline: string;
    contactTitle: string;
    contacts: { label: string; href: string }[];
    langPrompt: string;
    legal: string;
  };
}

const live = (label: string): StatusBadge => ({ label, tone: 'live' });
const build = (label: string): StatusBadge => ({ label, tone: 'build' });
const pilot = (label: string): StatusBadge => ({ label, tone: 'pilot' });

export const content: Record<Lang, Content> = {
  en: {
    meta: {
      title: 'Zetlar — The MX→US receivables ledger. Get paid today on your US invoices.',
      description:
        'Zetlar advances up to ~97% of your buyer-confirmed, SAT-verified US invoices in minutes — so Mexican exporters stop waiting 60–90 days. The shared receivables ledger for the Mexico–US corridor, settled on regulated dollar and peso rails.',
    },
    nav: {
      links: [
        { href: '#problem', label: 'The problem' },
        { href: '#how', label: 'How it works' },
        { href: '#ledger', label: 'The ledger' },
        { href: '#settlement', label: 'Settlement' },
        { href: '#partners', label: 'Partners' },
        { href: '#faq', label: 'FAQ' },
      ],
      cta: 'Request early access',
      login: 'Log in',
      langLabel: 'Language',
      langTo: 'ES',
      langHref: '/es/',
    },
    hero: {
      badge: 'Pre-launch · The MX → US receivables ledger',
      kicker: 'Why wait 90 days to settle?',
      title: 'Get paid today on your',
      titleAccent: 'US invoices',
      subhead:
        'Zetlar advances up to ~97% of your buyer-confirmed US invoices in minutes — verified against Mexico’s SAT and settled on regulated dollar and peso rails. Stop waiting 60 to 90 days to get paid.',
      formLabel: 'Work email',
      formPlaceholder: 'you@company.mx',
      formCta: 'Request access',
      formMicro:
        'For Mexican exporters shipping to US buyers. No commitment — we onboard partners as we open access.',
      formSuccess:
        "You're on the list. We'll reach out at {email} as we open access.",
      formError:
        'Something went wrong. Email hello@zetlar.com and we’ll add you by hand.',
      formInvalid: 'Please enter a valid work email.',
      formLoading: 'Sending…',
      proof: ['SAT-verified', 'Buyer-confirmed', 'Mexico → US corridor'],
    },
    problem: {
      eyebrow: 'The problem',
      title: 'Your cash is stuck in transit',
      body: 'You shipped weeks ago. The goods cleared customs. But payment terms mean the money won’t land for 60, 75, sometimes 90 days — and when it finally crosses the border, correspondent banks skim it with FX spreads and wire fees you never agreed to.',
      cards: [
        {
          title: '60–90 day terms',
          body: 'US buyers dictate net terms. Your working capital sits frozen while you cover payroll, materials, and the next shipment.',
        },
        {
          title: 'Expensive cross-border USD',
          body: 'Correspondent banking adds days and hidden FX spread. You receive less than your invoice says, later than you planned.',
        },
        {
          title: 'The bank says no',
          body: 'Development banks and legacy factors want three years of export history and a pre-cleared buyer. New and growing exporters get turned away — or wait weeks for a maybe.',
        },
      ],
    },
    how: {
      eyebrow: 'How it works',
      title: 'From shipped to paid — in minutes',
      sub: 'Three steps. No new bank account, no crypto wallet to manage.',
      steps: [
        {
          n: '01',
          title: 'Your buyer confirms the invoice',
          body: 'Once your US buyer approves the invoice for payment, it becomes eligible. That confirmation is what makes the advance fast and low-risk — reverse factoring, underwritten on the buyer’s commitment, not just your balance sheet.',
        },
        {
          n: '02',
          title: '~97% advanced to you in minutes',
          body: 'We check your CFDI directly against Mexico’s SAT — valid, not cancelled, clean issuer — and advance up to ~97% of its value. Funds arrive in minutes: dollars or pesos, your choice, in your existing bank account.',
        },
        {
          n: '03',
          title: 'Auto-repaid at maturity',
          body: 'When your buyer pays on the original due date, the advance is settled automatically. No collections calls, no surprises — you already got paid.',
        },
      ],
    },
    ledger: {
      eyebrow: 'The ledger',
      title: 'One ledger for the whole corridor',
      lead: 'Zetlar is more than an advance. Every invoice we finance is verified against Mexico’s SAT, confirmed by your buyer, and written to one shared ledger for the Mexico–US corridor. That’s what lets us fund in minutes — and what makes the same invoice impossible to finance twice.',
      items: [
        {
          title: 'Verified against SAT, in real time',
          body: 'Every CFDI is checked directly against Mexico’s tax authority: valid or cancelled, cancellation in flight, blacklisted (EFOS) issuers, and the Complemento de Pago that proves your buyer actually paid. Fraud control built into the invoice itself — not paperwork.',
        },
        {
          title: 'No invoice financed twice',
          body: 'Double-financing the same receivable is the oldest fraud in factoring. Because every advance is recorded on one shared ledger, an invoice that’s already funded can’t be pledged again. We close the gap that private bank databases never could.',
        },
        {
          title: 'Built for the exporters banks skip',
          body: 'Development banks want three years of export history and a pre-cleared buyer. We underwrite on your CFDI and your buyer’s confirmation — so younger, thin-file exporters get funded too.',
        },
        {
          title: 'One corridor, in depth',
          body: 'We don’t finance 60 countries. We do Mexico to the United States — the US’s largest trading partner, roughly $840B in goods trade in 2024 — and we go deep: CFDI underwriting, dollar and peso settlement, and the auto-parts and electronics clusters that drive it.',
        },
      ],
    },
    trust: {
      eyebrow: 'The settlement layer',
      title: 'Regulated rails, in plain terms',
      sub: 'Zetlar runs on regulated money rails. Here’s exactly what powers it — and what’s live today versus on our roadmap.',
      body: 'Under the hood, advances are built to settle on the XRP Ledger’s Permissioned DEX using regulated stable assets — Ripple’s RLUSD for dollars and Bitso’s MXNB for pesos — with Bitso providing ramps to local bank accounts and a FINMA-licensed bank partner holding the regulated layer. You never touch any of it; you’re always paid in normal money.',
      items: [
        {
          title: 'RLUSD — regulated dollars',
          body: 'The dollar leg uses RLUSD, Ripple’s regulated USD stablecoin — live today.',
          status: live('Live'),
        },
        {
          title: 'MXNB — Bitso’s peso stablecoin',
          body: 'The peso leg uses Bitso’s MXNB. Live on other networks today; XRPL issuance announced by Ripple and Bitso.',
          status: build('Live · XRPL announced'),
        },
        {
          title: 'XRPL Permissioned DEX',
          body: 'A compliant, permissioned venue — KYC’d participants, every settlement auditable. Our settlement path here is in build.',
          status: pilot('Roadmap'),
        },
        {
          title: 'FINMA-licensed bank partner',
          body: 'Regulated custody and the licensed layer sit with a FINMA-supervised partner.',
          status: build('In onboarding'),
        },
      ],
      note: 'Zetlar is pre-launch. RLUSD is live today; Bitso’s MXNB is live on other networks with XRPL issuance announced by Ripple and Bitso; the XRPL settlement path and our bank-partner integration are in build. Whatever settles underneath, your payout is always standard dollars or pesos.',
    },
    partners: {
      eyebrow: 'For partners & capital',
      title: 'For capital partners & Ripple',
      body: 'Zetlar is building the receivables ledger for the United States’ largest trading corridor: short-duration, buyer-confirmed, CFDI-underwritten receivables from Mexican exporters to creditworthy US buyers — recorded on a shared ledger and settled on Ripple-aligned regulated rails. We’re talking with warehouse lenders, capital partners, and the Ripple ecosystem about funding the paper and scaling the corridor.',
      cta: 'Talk to us',
      ctaHref: 'mailto:partners@zetlar.com?subject=Zetlar%20%E2%80%94%20capital%20partnership',
    },
    faq: {
      eyebrow: 'FAQ',
      title: 'Questions, answered',
      items: [
        {
          q: 'What does it cost?',
          a: 'You receive an advance of up to ~97% of your confirmed invoice; the difference is our fee for fronting the cash and carrying the risk. Pricing depends on your buyer, invoice size, and term — you’ll always see the exact amount before you accept. No hidden FX spread, no wire fees.',
        },
        {
          q: 'Can I qualify if I’m a young or thin-file exporter?',
          a: 'Likely yes. We underwrite on your CFDI invoices and your buyer’s confirmation — not years of audited financials. If a development bank turned you away for lack of export history, you’re exactly who Zetlar is built for. Early access is how you get in line.',
        },
        {
          q: 'How do you stop an invoice being financed twice?',
          a: 'Every receivable we finance is verified against Mexico’s SAT and written to a shared ledger, so an invoice that’s already funded can’t be pledged again. SAT’s cancellation status and the Complemento de Pago also tell us if an invoice is cancelled or your buyer has paid. Fraud control lives in the invoice, not a slow credit committee.',
        },
        {
          q: 'What are the terms?',
          a: 'Advances are short-duration and repaid automatically when your buyer pays on the invoice’s original due date. There’s no separate loan to service and nothing to refinance.',
        },
        {
          q: 'Is my money safe?',
          a: 'You receive value as standard dollars or pesos in your existing bank account, and you never hold or manage any crypto. Settlement runs over regulated infrastructure with a FINMA-licensed bank partner — whatever moves underneath, your payout is in normal money.',
        },
        {
          q: 'What’s live today?',
          a: 'Zetlar is pre-launch. RLUSD is live; Bitso’s MXNB is live on other networks with XRPL issuance announced by Ripple and Bitso; the XRPL settlement path and our bank-partner integration are in build. Request early access and we’ll bring you in as we go live — your payout is always in standard dollars or pesos.',
        },
      ],
    },
    footer: {
      tagline: 'Instant working capital for Mexican exporters — on one MX–US corridor ledger.',
      contactTitle: 'Contact',
      contacts: [
        { label: 'hello@zetlar.com', href: 'mailto:hello@zetlar.com' },
        { label: 'partners@zetlar.com', href: 'mailto:partners@zetlar.com' },
      ],
      langPrompt: 'Ver en español',
      legal:
        '© 2026 Zetlar. Pre-launch. Nothing on this page is an offer of financing, a solicitation, or financial advice. The settlement partners and regulatory status described reflect current build and roadmap status.',
    },
  },

  es: {
    meta: {
      title: 'Zetlar — El ledger de cobranza MX→EE. UU. Cobra hoy tus facturas de EE. UU.',
      description:
        'Zetlar adelanta hasta ~97% de tus facturas de EE. UU. confirmadas por el comprador y verificadas contra el SAT, en minutos — para que los exportadores mexicanos dejen de esperar de 60 a 90 días. El ledger compartido de cuentas por cobrar del corredor México–EE. UU., liquidado sobre rieles regulados en dólares y pesos.',
    },
    nav: {
      links: [
        { href: '#problem', label: 'El problema' },
        { href: '#how', label: 'Cómo funciona' },
        { href: '#ledger', label: 'El ledger' },
        { href: '#settlement', label: 'Liquidación' },
        { href: '#partners', label: 'Socios' },
        { href: '#faq', label: 'Preguntas' },
      ],
      cta: 'Solicita acceso',
      login: 'Iniciar sesión',
      langLabel: 'Idioma',
      langTo: 'EN',
      langHref: '/',
    },
    hero: {
      badge: 'Pre-lanzamiento · El ledger de cobranza MX → EE. UU.',
      kicker: '¿Por qué esperar 90 días para cobrar?',
      title: 'Cobra hoy tus facturas de',
      titleAccent: 'EE. UU.',
      subhead:
        'Zetlar te adelanta hasta ~97% de tus facturas de clientes en EE. UU. confirmadas por el comprador, en minutos — verificadas contra el SAT y liquidadas sobre rieles regulados de dólares y pesos. Deja de esperar de 60 a 90 días para cobrar.',
      formLabel: 'Correo de trabajo',
      formPlaceholder: 'tu@empresa.mx',
      formCta: 'Solicitar acceso',
      formMicro:
        'Para exportadores mexicanos que venden a compradores en EE. UU. Sin compromiso — incorporamos socios conforme abrimos el acceso.',
      formSuccess:
        'Estás en la lista. Te contactaremos en {email} conforme abramos acceso.',
      formError:
        'Algo salió mal. Escríbenos a hello@zetlar.com y te agregamos a mano.',
      formInvalid: 'Ingresa un correo de trabajo válido.',
      formLoading: 'Enviando…',
      proof: ['Verificado contra el SAT', 'Confirmado por el comprador', 'Corredor México → EE. UU.'],
    },
    problem: {
      eyebrow: 'El problema',
      title: 'Tu efectivo está atrapado en tránsito',
      body: 'Embarcaste hace semanas. La mercancía pasó aduana. Pero los plazos de pago hacen que el dinero no llegue en 60, 75, a veces 90 días — y cuando por fin cruza la frontera, los bancos corresponsales se quedan con diferenciales de tipo de cambio y comisiones que nunca aceptaste.',
      cards: [
        {
          title: 'Plazos de 60 a 90 días',
          body: 'El comprador en EE. UU. impone los plazos. Tu capital de trabajo queda congelado mientras cubres nómina, materiales y el siguiente embarque.',
        },
        {
          title: 'Dólares transfronterizos caros',
          body: 'La banca corresponsal suma días y diferenciales ocultos de tipo de cambio. Recibes menos de lo que dice tu factura, y más tarde de lo planeado.',
        },
        {
          title: 'El banco te dice que no',
          body: 'La banca de desarrollo y los factores tradicionales piden tres años de historial de exportación y un comprador preautorizado. Los exportadores nuevos y en crecimiento se quedan fuera — o esperan semanas por un quizás.',
        },
      ],
    },
    how: {
      eyebrow: 'Cómo funciona',
      title: 'De embarcado a pagado — en minutos',
      sub: 'Tres pasos. Sin abrir una cuenta nueva y sin manejar una billetera cripto.',
      steps: [
        {
          n: '01',
          title: 'Tu comprador confirma la factura',
          body: 'Cuando tu comprador en EE. UU. aprueba la factura para pago, se vuelve elegible. Esa confirmación es lo que hace el adelanto rápido y de bajo riesgo — factoraje inverso, respaldado en el compromiso del comprador, no solo en tu balance.',
        },
        {
          n: '02',
          title: 'Hasta ~97% adelantado en minutos',
          body: 'Validamos tu CFDI directo contra el SAT — vigente, no cancelada, emisor limpio — y te adelantamos hasta ~97% de su valor. Los fondos llegan en minutos: dólares o pesos, tú decides, en tu cuenta bancaria actual.',
        },
        {
          n: '03',
          title: 'Liquidación automática al vencimiento',
          body: 'Cuando tu comprador paga en la fecha original, el adelanto se liquida automáticamente. Sin llamadas de cobranza, sin sorpresas — tú ya cobraste.',
        },
      ],
    },
    ledger: {
      eyebrow: 'El ledger',
      title: 'Un solo ledger para todo el corredor',
      lead: 'Zetlar es más que un adelanto. Cada factura que financiamos se verifica contra el SAT, la confirma tu comprador y queda registrada en un solo ledger compartido del corredor México–EE. UU. Eso es lo que nos deja financiar en minutos — y lo que hace imposible financiar la misma factura dos veces.',
      items: [
        {
          title: 'Verificada contra el SAT, en tiempo real',
          body: 'Cada CFDI se valida directo con la autoridad fiscal de México: vigente o cancelada, cancelación en proceso, emisores en lista negra (EFOS) y el Complemento de Pago que comprueba que tu comprador realmente pagó. Control de fraude dentro de la propia factura — no en papeleo.',
        },
        {
          title: 'Ninguna factura se financia dos veces',
          body: 'Financiar dos veces la misma cuenta por cobrar es el fraude más viejo del factoraje. Como cada adelanto queda registrado en un solo ledger compartido, una factura ya financiada no se puede volver a pignorar. Cerramos la brecha que las bases de datos privadas de los bancos nunca pudieron.',
        },
        {
          title: 'Hecho para los exportadores que los bancos ignoran',
          body: 'La banca de desarrollo pide tres años de historial de exportación y un comprador preautorizado. Nosotros evaluamos con tu CFDI y la confirmación de tu comprador — para que también se financien los exportadores jóvenes y de expediente delgado.',
        },
        {
          title: 'Un corredor, a profundidad',
          body: 'No financiamos 60 países. Hacemos México hacia Estados Unidos — el mayor socio comercial de EE. UU., cerca de $840 mil millones en comercio de bienes en 2024 — y vamos a fondo: evaluación por CFDI, liquidación en dólares y pesos, y los clústeres de autopartes y electrónica que lo mueven.',
        },
      ],
    },
    trust: {
      eyebrow: 'La capa de liquidación',
      title: 'Rieles regulados, en términos claros',
      sub: 'Zetlar opera sobre rieles de dinero regulados. Esto es exactamente lo que la impulsa — y qué está en vivo hoy frente a lo que está en el roadmap.',
      body: 'Por debajo, los adelantos están diseñados para liquidarse en el DEX con permisos del XRP Ledger usando activos estables regulados — RLUSD de Ripple para dólares y MXNB de Bitso para pesos — con Bitso proveyendo las rampas hacia cuentas bancarias locales y un banco socio con licencia FINMA sosteniendo la capa regulada. Tú nunca lo tocas; siempre cobras en dinero normal.',
      items: [
        {
          title: 'RLUSD — dólares regulados',
          body: 'La parte en dólares usa RLUSD, la stablecoin de dólar regulada de Ripple — en vivo hoy.',
          status: live('En vivo'),
        },
        {
          title: 'MXNB — la stablecoin de peso de Bitso',
          body: 'La parte en pesos usa MXNB de Bitso. Hoy en vivo en otras redes; su emisión en XRPL fue anunciada por Ripple y Bitso.',
          status: build('En vivo · XRPL anunciado'),
        },
        {
          title: 'DEX con permisos de XRPL',
          body: 'Un mercado regulado y con permisos — participantes con KYC, cada liquidación auditable. Nuestra ruta de liquidación aquí está en desarrollo.',
          status: pilot('Roadmap'),
        },
        {
          title: 'Banco socio con licencia FINMA',
          body: 'La custodia regulada y la capa con licencia residen en un socio supervisado por FINMA.',
          status: build('En onboarding'),
        },
      ],
      note: 'Zetlar está en pre-lanzamiento. RLUSD ya está en vivo; el MXNB de Bitso está en vivo en otras redes y su emisión en XRPL fue anunciada por Ripple y Bitso; la ruta de liquidación en XRPL y la integración con nuestro banco socio están en desarrollo. Sea lo que sea que liquide por debajo, siempre cobras en dólares o pesos estándar.',
    },
    partners: {
      eyebrow: 'Para socios y capital',
      title: 'Para socios de capital y Ripple',
      body: 'Zetlar está construyendo el ledger de cuentas por cobrar del mayor corredor comercial de Estados Unidos: cuentas por cobrar de corto plazo, confirmadas por el comprador y evaluadas por CFDI, de exportadores mexicanos hacia compradores estadounidenses solventes — registradas en un ledger compartido y liquidadas sobre rieles regulados alineados con Ripple. Estamos en conversación con prestamistas de warehouse, socios de capital y el ecosistema de Ripple para fondear el papel y escalar el corredor.',
      cta: 'Hablemos',
      ctaHref: 'mailto:partners@zetlar.com?subject=Zetlar%20%E2%80%94%20socio%20de%20capital',
    },
    faq: {
      eyebrow: 'Preguntas',
      title: 'Preguntas, respondidas',
      items: [
        {
          q: '¿Cuánto cuesta?',
          a: 'Recibes un adelanto de hasta ~97% de tu factura confirmada; la diferencia es nuestra comisión por adelantar el efectivo y asumir el riesgo. El precio depende de tu comprador, el monto de la factura y el plazo — siempre verás la cantidad exacta antes de aceptar. Sin diferencial de tipo de cambio oculto, sin comisiones por transferencia.',
        },
        {
          q: '¿Califico si soy un exportador joven o de expediente delgado?',
          a: 'Probablemente sí. Evaluamos con tus facturas CFDI y la confirmación de tu comprador — no con años de estados financieros auditados. Si un banco de desarrollo te rechazó por falta de historial de exportación, eres exactamente para quien se hizo Zetlar. El acceso anticipado es cómo te formas en la fila.',
        },
        {
          q: '¿Cómo evitan que una factura se financie dos veces?',
          a: 'Cada cuenta por cobrar que financiamos se verifica contra el SAT y queda registrada en un ledger compartido, así una factura ya financiada no se puede volver a pignorar. El estatus de cancelación del SAT y el Complemento de Pago también nos dicen si una factura se cancela o si tu comprador ya pagó. El control de fraude vive en la factura, no en un comité de crédito lento.',
        },
        {
          q: '¿Cuáles son los plazos?',
          a: 'Los adelantos son de corto plazo y se liquidan automáticamente cuando tu comprador paga en la fecha de vencimiento original de la factura. No hay un préstamo aparte que administrar ni nada que refinanciar.',
        },
        {
          q: '¿Está seguro mi dinero?',
          a: 'Recibes el valor como dólares o pesos estándar en tu cuenta bancaria actual, y nunca tienes ni manejas cripto. La liquidación corre sobre infraestructura regulada con un banco socio con licencia FINMA — sea lo que sea que se mueva por debajo, tu pago llega en dinero normal.',
        },
        {
          q: '¿Qué está disponible hoy?',
          a: 'Zetlar está en pre-lanzamiento. RLUSD ya está en vivo; el MXNB de Bitso está en vivo en otras redes y su emisión en XRPL fue anunciada por Ripple y Bitso; la ruta de liquidación en XRPL y la integración con nuestro banco socio están en desarrollo. Solicita acceso anticipado y te incorporamos conforme salgamos a producción — tu pago siempre es en dólares o pesos estándar.',
        },
      ],
    },
    footer: {
      tagline: 'Capital de trabajo instantáneo para exportadores mexicanos — en un solo ledger del corredor MX–EE. UU.',
      contactTitle: 'Contacto',
      contacts: [
        { label: 'hello@zetlar.com', href: 'mailto:hello@zetlar.com' },
        { label: 'partners@zetlar.com', href: 'mailto:partners@zetlar.com' },
      ],
      langPrompt: 'View in English',
      legal:
        '© 2026 Zetlar. Pre-lanzamiento. Nada en esta página constituye una oferta de financiamiento, una solicitud ni asesoría financiera. Los socios de liquidación y el estatus regulatorio descritos reflejan el estado actual de desarrollo y roadmap.',
    },
  },
};
