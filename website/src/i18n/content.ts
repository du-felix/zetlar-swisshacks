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
    langLabel: string;
    langTo: string; // label of the *other* language
    langHref: string; // path to the other language
  };
  hero: {
    badge: string;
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
  why: {
    eyebrow: string;
    title: string;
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
      title: 'Zetlar — Get paid today on your US invoices',
      description:
        'Zetlar advances up to ~97% of your buyer-confirmed US invoices in minutes, so Mexican exporters stop waiting 60–90 days. Settled in seconds on regulated USD and peso rails.',
    },
    nav: {
      links: [
        { href: '#problem', label: 'The problem' },
        { href: '#how', label: 'How it works' },
        { href: '#why', label: 'Why Zetlar' },
        { href: '#settlement', label: 'Settlement' },
        { href: '#partners', label: 'Partners' },
        { href: '#faq', label: 'FAQ' },
      ],
      cta: 'Request early access',
      langLabel: 'Language',
      langTo: 'ES',
      langHref: '/es/',
    },
    hero: {
      badge: 'Pre-launch · Early access',
      title: 'Get paid today on your',
      titleAccent: 'US invoices',
      subhead:
        'Zetlar advances up to ~97% of your buyer-confirmed US invoices in minutes — so you stop waiting 60 to 90 days to get paid. Settled in seconds on regulated dollar and peso rails.',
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
      proof: [
        'Buyer-confirmed',
        'CFDI-underwritten',
        'Regulated USD + peso rails',
      ],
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
          title: 'Financing that doesn’t fit',
          body: 'Traditional factoring is slow, paperwork-heavy, and priced for risk it can’t actually measure.',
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
          body: 'We verify the invoice against your CFDI and advance up to ~97% of its value. Funds settle in seconds — receive dollars or pesos, your choice, in your existing bank account.',
        },
        {
          n: '03',
          title: 'Auto-repaid at maturity',
          body: 'When your buyer pays on the original due date, the advance is settled automatically. No collections calls, no surprises — you already got paid.',
        },
      ],
    },
    why: {
      eyebrow: 'Why Zetlar',
      title: 'Built for exporters who can’t wait',
      items: [
        {
          title: 'Instant settlement',
          body: 'Advances land in seconds, not days. Move at the speed of your production line, not your bank’s.',
        },
        {
          title: 'No FX skim',
          body: 'Settle directly in regulated dollars and pesos. You keep the spread correspondent banks used to take.',
        },
        {
          title: 'CFDI-underwritten',
          body: 'We read your official CFDI invoices to verify and price each advance — fraud-resistant by design, not by paperwork.',
        },
        {
          title: 'Regulated rails',
          body: 'Funds move over licensed, compliant infrastructure with a FINMA-licensed bank partner — not an unregulated workaround.',
        },
        {
          title: 'Buyer-confirmed risk',
          body: 'Reverse factoring on confirmed invoices means lower risk and better pricing than balance-sheet lending.',
        },
        {
          title: 'One simple flow',
          body: 'No new bank, no wallet, no ledger to learn. Send an invoice, get paid — the rest stays invisible.',
        },
      ],
    },
    trust: {
      eyebrow: 'The settlement layer',
      title: 'Regulated rails, in plain terms',
      sub: 'Zetlar runs on regulated money rails. Here’s exactly what powers it — and what’s live today versus on our roadmap.',
      body: 'Under the hood, advances settle on the XRP Ledger’s Permissioned DEX using regulated stable assets — Ripple’s RLUSD for dollars and Bitso’s MXNB for pesos — with Bitso providing on- and off-ramps to local bank accounts, and a FINMA-licensed bank partner holding the regulated layer. You never touch any of it. You just get paid.',
      items: [
        {
          title: 'RLUSD — regulated dollars',
          body: 'The dollar leg settles in RLUSD, Ripple’s regulated USD stablecoin.',
          status: live('Rail live · integration in build'),
        },
        {
          title: 'MXNB — pesos to your bank',
          body: 'The peso leg uses Bitso’s MXNB, with Bitso’s ramp delivering pesos to your existing account.',
          status: build('Rail live · integration in build'),
        },
        {
          title: 'XRPL Permissioned DEX',
          body: 'A compliant, permissioned venue: only KYC’d participants, every transfer auditable.',
          status: pilot('Pilot'),
        },
        {
          title: 'FINMA-licensed bank partner',
          body: 'Regulated custody and the licensed layer sit with a FINMA-supervised partner.',
          status: build('Partner — in onboarding'),
        },
      ],
      note: 'Zetlar is pre-launch. The settlement rails above exist today; our product integration and bank-partner onboarding are in progress.',
    },
    partners: {
      eyebrow: 'For partners & capital',
      title: 'For capital partners & Ripple',
      body: 'Zetlar opens a collateral-light asset class: short-duration, buyer-confirmed receivables from Mexican exporters to creditworthy US buyers — originated digitally, underwritten on CFDI data, and settled instantly on regulated rails. We’re talking with capital partners, banks, and the Ripple ecosystem.',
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
          q: 'What are the terms?',
          a: 'Advances are short-duration and repaid automatically when your buyer pays on the invoice’s original due date. There’s no separate loan to service and nothing to refinance.',
        },
        {
          q: 'Who’s eligible?',
          a: 'Mexican exporters invoicing US buyers, with valid CFDI invoices and a buyer willing to confirm them. We’re onboarding design partners now — early access is how you get in line.',
        },
        {
          q: 'Is my money safe?',
          a: 'Funds move over regulated, licensed infrastructure with a FINMA-licensed bank partner, and settlement uses regulated stable assets. You receive value as standard dollars or pesos in your existing bank account, and you never hold or manage any crypto.',
        },
        {
          q: 'What’s live today?',
          a: 'Zetlar is pre-launch. The underlying settlement rails — RLUSD, MXNB, Bitso ramps, and the XRPL Permissioned DEX — exist today; our product integration and bank-partner onboarding are in progress. Request early access and we’ll bring you in as we go live.',
        },
        {
          q: 'Do I need a crypto wallet?',
          a: 'No. There’s nothing to install and no tokens to manage. Blockchain is just the plumbing we use to settle in seconds — you send an invoice and get paid in dollars or pesos.',
        },
      ],
    },
    footer: {
      tagline: 'Instant working capital for Mexican exporters.',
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
      title: 'Zetlar — Cobra hoy tus facturas de EE. UU.',
      description:
        'Zetlar adelanta hasta ~97% de tus facturas confirmadas por tu comprador en EE. UU. en minutos, para que los exportadores mexicanos dejen de esperar de 60 a 90 días. Liquidación en segundos sobre rieles regulados en dólares y pesos.',
    },
    nav: {
      links: [
        { href: '#problem', label: 'El problema' },
        { href: '#how', label: 'Cómo funciona' },
        { href: '#why', label: 'Por qué Zetlar' },
        { href: '#settlement', label: 'Liquidación' },
        { href: '#partners', label: 'Socios' },
        { href: '#faq', label: 'Preguntas' },
      ],
      cta: 'Solicita acceso',
      langLabel: 'Idioma',
      langTo: 'EN',
      langHref: '/',
    },
    hero: {
      badge: 'Pre-lanzamiento · Acceso anticipado',
      title: 'Cobra hoy tus facturas de',
      titleAccent: 'EE. UU.',
      subhead:
        'Zetlar te adelanta hasta ~97% de tus facturas confirmadas por tu comprador en EE. UU. en minutos — para que dejes de esperar de 60 a 90 días. Liquidación en segundos sobre rieles regulados en dólares y pesos.',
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
      proof: [
        'Confirmado por el comprador',
        'Respaldado en CFDI',
        'Rieles regulados en dólares y pesos',
      ],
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
          title: 'Financiamiento que no encaja',
          body: 'El factoraje tradicional es lento, lleno de papeleo y con precios por un riesgo que en realidad no sabe medir.',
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
          body: 'Verificamos la factura contra tu CFDI y te adelantamos hasta ~97% de su valor. Los fondos se liquidan en segundos — recibe dólares o pesos, tú decides, en tu cuenta bancaria actual.',
        },
        {
          n: '03',
          title: 'Liquidación automática al vencimiento',
          body: 'Cuando tu comprador paga en la fecha original, el adelanto se liquida automáticamente. Sin llamadas de cobranza, sin sorpresas — tú ya cobraste.',
        },
      ],
    },
    why: {
      eyebrow: 'Por qué Zetlar',
      title: 'Hecho para exportadores que no pueden esperar',
      items: [
        {
          title: 'Liquidación instantánea',
          body: 'Los adelantos llegan en segundos, no en días. Avanza al ritmo de tu línea de producción, no al de tu banco.',
        },
        {
          title: 'Sin recorte de tipo de cambio',
          body: 'Liquida directo en dólares y pesos regulados. Te quedas con el diferencial que antes se llevaban los bancos corresponsales.',
        },
        {
          title: 'Respaldado en CFDI',
          body: 'Leemos tus facturas CFDI oficiales para verificar y tasar cada adelanto — resistente al fraude por diseño, no por papeleo.',
        },
        {
          title: 'Rieles regulados',
          body: 'Los fondos se mueven sobre infraestructura regulada y conforme, con un banco socio con licencia FINMA — no un atajo sin regulación.',
        },
        {
          title: 'Riesgo confirmado por el comprador',
          body: 'El factoraje inverso sobre facturas confirmadas significa menos riesgo y mejor precio que el crédito sobre balance.',
        },
        {
          title: 'Un solo flujo simple',
          body: 'Sin banco nuevo, sin billetera, sin un libro contable que aprender. Envía una factura, cobra — lo demás queda invisible.',
        },
      ],
    },
    trust: {
      eyebrow: 'La capa de liquidación',
      title: 'Rieles regulados, en términos claros',
      sub: 'Zetlar opera sobre rieles de dinero regulados. Esto es exactamente lo que la impulsa — y qué está en vivo hoy frente a lo que está en el roadmap.',
      body: 'Por debajo, los adelantos se liquidan en el DEX con permisos del XRP Ledger usando activos estables regulados — RLUSD de Ripple para dólares y MXNB de Bitso para pesos — con Bitso proveyendo las rampas de entrada y salida hacia cuentas bancarias locales, y un banco socio con licencia FINMA sosteniendo la capa regulada. Tú nunca lo tocas. Solo cobras.',
      items: [
        {
          title: 'RLUSD — dólares regulados',
          body: 'La parte en dólares se liquida en RLUSD, la stablecoin de dólar regulada de Ripple.',
          status: live('Riel en vivo · integración en desarrollo'),
        },
        {
          title: 'MXNB — pesos a tu banco',
          body: 'La parte en pesos usa MXNB de Bitso, con la rampa de Bitso entregando pesos a tu cuenta actual.',
          status: build('Riel en vivo · integración en desarrollo'),
        },
        {
          title: 'DEX con permisos de XRPL',
          body: 'Un mercado regulado y con permisos: solo participantes con KYC, cada transferencia auditable.',
          status: pilot('Piloto'),
        },
        {
          title: 'Banco socio con licencia FINMA',
          body: 'La custodia regulada y la capa con licencia residen en un socio supervisado por FINMA.',
          status: build('Socio — en onboarding'),
        },
      ],
      note: 'Zetlar está en pre-lanzamiento. Los rieles de liquidación de arriba ya existen hoy; nuestra integración de producto y el onboarding del banco socio están en proceso.',
    },
    partners: {
      eyebrow: 'Para socios y capital',
      title: 'Para socios de capital y Ripple',
      body: 'Zetlar abre una clase de activo ligera en colateral: cuentas por cobrar de corto plazo, confirmadas por el comprador, de exportadores mexicanos hacia compradores estadounidenses solventes — originadas de forma digital, evaluadas con datos del CFDI y liquidadas al instante sobre rieles regulados. Estamos en conversación con socios de capital, bancos y el ecosistema de Ripple.',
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
          q: '¿Cuáles son los plazos?',
          a: 'Los adelantos son de corto plazo y se liquidan automáticamente cuando tu comprador paga en la fecha de vencimiento original de la factura. No hay un préstamo aparte que administrar ni nada que refinanciar.',
        },
        {
          q: '¿Quién es elegible?',
          a: 'Exportadores mexicanos que facturan a compradores en EE. UU., con facturas CFDI válidas y un comprador dispuesto a confirmarlas. Estamos incorporando socios de diseño ahora — el acceso anticipado es cómo te formas en la fila.',
        },
        {
          q: '¿Está seguro mi dinero?',
          a: 'Los fondos se mueven sobre infraestructura regulada y con licencia, con un banco socio con licencia FINMA, y la liquidación usa activos estables regulados. Recibes el valor como dólares o pesos estándar en tu cuenta bancaria actual, y nunca tienes ni manejas cripto.',
        },
        {
          q: '¿Qué está disponible hoy?',
          a: 'Zetlar está en pre-lanzamiento. Los rieles de liquidación subyacentes — RLUSD, MXNB, las rampas de Bitso y el DEX con permisos de XRPL — ya existen hoy; nuestra integración de producto y el onboarding del banco socio están en proceso. Solicita acceso anticipado y te incorporamos conforme salgamos a producción.',
        },
        {
          q: '¿Necesito una billetera cripto?',
          a: 'No. No hay nada que instalar ni tokens que manejar. La blockchain es solo la plomería que usamos para liquidar en segundos — tú envías una factura y cobras en dólares o pesos.',
        },
      ],
    },
    footer: {
      tagline: 'Capital de trabajo instantáneo para exportadores mexicanos.',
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
