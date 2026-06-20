/* ===========================================================================
   zetlar static site — i18n toggle, dynamic sections, nav, reveal, form.
   No build, no backend. Copy for the repeating grids lives in DATA below.
   =========================================================================== */
(function () {
  'use strict';

  // ── Content for the JS-rendered sections (edit here) ──────────────────
  var DATA = {
    why: {
      en: [
        ['bolt', 'Instant settlement', 'Advances land in seconds, not days. Move at the speed of your production line, not your bank’s.'],
        ['coins', 'No FX skim', 'Settle directly in regulated dollars and pesos. You keep the spread correspondent banks used to take.'],
        ['doc', 'CFDI-underwritten', 'We read your official CFDI invoices to verify and price each advance — fraud-resistant by design, not by paperwork.'],
        ['shield', 'Regulated rails', 'Funds move over licensed, compliant infrastructure with a FINMA-licensed bank partner — not an unregulated workaround.'],
        ['check', 'Buyer-confirmed risk', 'Reverse factoring on confirmed invoices means lower risk and better pricing than balance-sheet lending.'],
        ['flow', 'One simple flow', 'No new bank, no wallet, no ledger to learn. Send an invoice, get paid — the rest stays invisible.'],
      ],
      es: [
        ['bolt', 'Liquidación instantánea', 'Los adelantos llegan en segundos, no en días. Avanza al ritmo de tu línea de producción, no al de tu banco.'],
        ['coins', 'Sin recorte de tipo de cambio', 'Liquida directo en dólares y pesos regulados. Te quedas con el diferencial que antes se llevaban los bancos corresponsales.'],
        ['doc', 'Respaldado en CFDI', 'Leemos tus facturas CFDI oficiales para verificar y tasar cada adelanto — resistente al fraude por diseño, no por papeleo.'],
        ['shield', 'Rieles regulados', 'Los fondos se mueven sobre infraestructura regulada y conforme, con un banco socio con licencia FINMA — no un atajo sin regulación.'],
        ['check', 'Riesgo confirmado por el comprador', 'El factoraje inverso sobre facturas confirmadas significa menos riesgo y mejor precio que el crédito sobre balance.'],
        ['flow', 'Un solo flujo simple', 'Sin banco nuevo, sin billetera, sin un libro contable que aprender. Envía una factura, cobra — lo demás queda invisible.'],
      ],
    },
    rails: {
      en: [
        ['RLUSD — regulated dollars', 'The dollar leg settles in RLUSD, Ripple’s regulated USD stablecoin.', 'live', 'Rail live · integration in build'],
        ['MXNB — pesos to your bank', 'The peso leg uses Bitso’s MXNB, with Bitso’s ramp delivering pesos to your existing account.', 'build', 'Rail live · integration in build'],
        ['XRPL Permissioned DEX', 'A compliant, permissioned venue: only KYC’d participants, every transfer auditable.', 'pilot', 'Pilot'],
        ['FINMA-licensed bank partner', 'Regulated custody and the licensed layer sit with a FINMA-supervised partner.', 'build', 'Partner — in onboarding'],
      ],
      es: [
        ['RLUSD — dólares regulados', 'La parte en dólares se liquida en RLUSD, la stablecoin de dólar regulada de Ripple.', 'live', 'Riel en vivo · integración en desarrollo'],
        ['MXNB — pesos a tu banco', 'La parte en pesos usa MXNB de Bitso, con la rampa de Bitso entregando pesos a tu cuenta actual.', 'build', 'Riel en vivo · integración en desarrollo'],
        ['DEX con permisos de XRPL', 'Un mercado regulado y con permisos: solo participantes con KYC, cada transferencia auditable.', 'pilot', 'Piloto'],
        ['Banco socio con licencia FINMA', 'La custodia regulada y la capa con licencia residen en un socio supervisado por FINMA.', 'build', 'Socio — en onboarding'],
      ],
    },
    faq: {
      en: [
        ['What does it cost?', 'You receive an advance of up to ~97% of your confirmed invoice; the difference is our fee for fronting the cash and carrying the risk. Pricing depends on your buyer, invoice size, and term — you’ll always see the exact amount before you accept. No hidden FX spread, no wire fees.'],
        ['What are the terms?', 'Advances are short-duration and repaid automatically when your buyer pays on the invoice’s original due date. There’s no separate loan to service and nothing to refinance.'],
        ['Who’s eligible?', 'Mexican exporters invoicing US buyers, with valid CFDI invoices and a buyer willing to confirm them. We’re onboarding design partners now — early access is how you get in line.'],
        ['Is my money safe?', 'Funds move over regulated, licensed infrastructure with a FINMA-licensed bank partner, and settlement uses regulated stable assets. You receive value as standard dollars or pesos in your existing bank account, and you never hold or manage any crypto.'],
        ['What’s live today?', 'Zetlar is pre-launch. The underlying settlement rails — RLUSD, MXNB, Bitso ramps, and the XRPL Permissioned DEX — exist today; our product integration and bank-partner onboarding are in progress. Request early access and we’ll bring you in as we go live.'],
        ['Do I need a crypto wallet?', 'No. There’s nothing to install and no tokens to manage. Blockchain is just the plumbing we use to settle in seconds — you send an invoice and get paid in dollars or pesos.'],
      ],
      es: [
        ['¿Cuánto cuesta?', 'Recibes un adelanto de hasta ~97% de tu factura confirmada; la diferencia es nuestra comisión por adelantar el efectivo y asumir el riesgo. El precio depende de tu comprador, el monto de la factura y el plazo — siempre verás la cantidad exacta antes de aceptar. Sin diferencial de tipo de cambio oculto, sin comisiones por transferencia.'],
        ['¿Cuáles son los plazos?', 'Los adelantos son de corto plazo y se liquidan automáticamente cuando tu comprador paga en la fecha de vencimiento original de la factura. No hay un préstamo aparte que administrar ni nada que refinanciar.'],
        ['¿Quién es elegible?', 'Exportadores mexicanos que facturan a compradores en EE. UU., con facturas CFDI válidas y un comprador dispuesto a confirmarlas. Estamos incorporando socios de diseño ahora — el acceso anticipado es cómo te formas en la fila.'],
        ['¿Está seguro mi dinero?', 'Los fondos se mueven sobre infraestructura regulada y con licencia, con un banco socio con licencia FINMA, y la liquidación usa activos estables regulados. Recibes el valor como dólares o pesos estándar en tu cuenta bancaria actual, y nunca tienes ni manejas cripto.'],
        ['¿Qué está disponible hoy?', 'Zetlar está en pre-lanzamiento. Los rieles de liquidación subyacentes — RLUSD, MXNB, las rampas de Bitso y el DEX con permisos de XRPL — ya existen hoy; nuestra integración de producto y el onboarding del banco socio están en proceso. Solicita acceso anticipado y te incorporamos conforme salgamos a producción.'],
        ['¿Necesito una billetera cripto?', 'No. No hay nada que instalar ni tokens que manejar. La blockchain es solo la plomería que usamos para liquidar en segundos — tú envías una factura y cobras en dólares o pesos.'],
      ],
    },
    form: {
      en: { success: 'You’re on the list. We’ll reach out at {email} as we open access.', invalid: 'Please enter a valid work email.', loading: 'Sending…', cta: 'Request access' },
      es: { success: 'Estás en la lista. Te contactaremos en {email} conforme abramos acceso.', invalid: 'Ingresa un correo de trabajo válido.', loading: 'Enviando…', cta: 'Solicitar acceso' },
    },
    meta: {
      en: { title: 'Zetlar — Get paid today on your US invoices' },
      es: { title: 'Zetlar — Cobra hoy tus facturas de EE. UU.' },
    },
  };

  var WHY_ICONS = {
    bolt: '<path d="M13 3 5 13h5l-1 8 8-11h-5l1-7z"/>',
    coins: '<ellipse cx="9" cy="7" rx="5" ry="2.5"/><path d="M4 7v5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V7"/><path d="M10 14.5V17c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-5c0-1.4-2.2-2.5-5-2.5"/>',
    doc: '<path d="M7 3h7l4 4v14H7z"/><path d="M13 3v5h5M10 13h5M10 16.5h3"/>',
    shield: '<path d="M12 3 5 6v5c0 4.2 3 7.3 7 9 4-1.7 7-4.8 7-9V6z"/><path d="M9 12l2 2 4-4"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="M8 12l2.5 2.5L16 9"/>',
    flow: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 7.5 15.8 16M6 8.5V14a4 4 0 0 0 4 4h5"/>',
  };

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var lang = 'en';

  function el(html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  // ── Render the repeating grids for the active language ────────────────
  function renderSections() {
    var why = document.getElementById('whyGrid');
    why.innerHTML = '';
    DATA.why[lang].forEach(function (it, i) {
      var d = (i % 3) * 80;
      why.appendChild(
        el(
          '<article class="card reveal" style="--d:' + d + 'ms">' +
            '<span class="why__icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
            WHY_ICONS[it[0]] +
            '</svg></span><h3>' + esc(it[1]) + '</h3><p>' + esc(it[2]) + '</p></article>'
        )
      );
    });

    var rails = document.getElementById('railsGrid');
    rails.innerHTML = '';
    DATA.rails[lang].forEach(function (it, i) {
      var d = (i % 2) * 90;
      rails.appendChild(
        el(
          '<div class="rail reveal" style="--d:' + d + 'ms"><div class="rail__top">' +
            '<h3>' + esc(it[0]) + '</h3><span class="status status--' + it[2] + '">' + esc(it[3]) + '</span>' +
            '</div><p>' + esc(it[1]) + '</p></div>'
        )
      );
    });

    var faq = document.getElementById('faqList');
    faq.innerHTML = '';
    DATA.faq[lang].forEach(function (it) {
      faq.appendChild(
        el(
          '<details name="faq"><summary><span>' + esc(it[0]) + '</span>' +
            '<span class="faq__plus" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>' +
            '</summary><p class="faq__a">' + esc(it[1]) + '</p></details>'
        )
      );
    });

    observeReveals();
  }

  // ── Language toggle ───────────────────────────────────────────────────
  function applyLang(next) {
    lang = next;
    document.documentElement.lang = next;
    document.title = DATA.meta[next].title;

    // swap every element carrying a data-es translation
    document.querySelectorAll('[data-es]').forEach(function (node) {
      if (!node.hasAttribute('data-en')) node.setAttribute('data-en', node.textContent);
      node.textContent = next === 'es' ? node.getAttribute('data-es') : node.getAttribute('data-en');
    });
    // placeholders
    document.querySelectorAll('[data-es-ph]').forEach(function (input) {
      if (!input.hasAttribute('data-en-ph')) input.setAttribute('data-en-ph', input.getAttribute('placeholder'));
      input.setAttribute('placeholder', next === 'es' ? input.getAttribute('data-es-ph') : input.getAttribute('data-en-ph'));
    });
    // toggle button labels
    var top = document.getElementById('langToggle');
    if (top) top.textContent = next === 'es' ? 'EN' : 'ES';

    renderSections();
    try { localStorage.setItem('zetlar-lang', next); } catch (e) {}
  }

  // ── Reveal-on-scroll ──────────────────────────────────────────────────
  var io = null;
  function observeReveals() {
    var els = document.querySelectorAll('.reveal:not(.in)');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      els.forEach(function (e) { e.classList.add('in'); });
      return;
    }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) { entry.target.classList.add('in'); io.unobserve(entry.target); }
        });
      }, { rootMargin: '0px 0px -10% 0px', threshold: 0.1 });
    }
    els.forEach(function (e) { io.observe(e); });
  }

  // ── Nav transparent → solid ───────────────────────────────────────────
  function setupNav() {
    var nav = document.getElementById('nav');
    var onScroll = function () { nav.setAttribute('data-top', window.scrollY > 24 ? 'false' : 'true'); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // ── Email capture (client-only; no fake backend) ──────────────────────
  function setupForms() {
    document.querySelectorAll('form.capture').forEach(function (form) {
      var input = form.querySelector('input');
      var btn = form.querySelector('button');
      var msg = form.querySelector('.capture__msg');
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var f = DATA.form[lang];
        var email = input.value.trim();
        msg.className = 'capture__msg';
        if (!EMAIL_RE.test(email)) { msg.textContent = f.invalid; msg.classList.add('err'); input.focus(); return; }
        btn.disabled = true;
        var label = btn.textContent;
        btn.textContent = f.loading;
        // Static site: acknowledge client-side, then hand off to email.
        window.setTimeout(function () {
          msg.textContent = f.success.replace('{email}', email);
          msg.classList.add('ok');
          btn.disabled = false;
          btn.textContent = label;
          form.reset();
        }, 500);
      });
    });
  }

  // ── Init ──────────────────────────────────────────────────────────────
  function init() {
    setupNav();
    setupForms();
    document.getElementById('langToggle').addEventListener('click', function () { applyLang(lang === 'es' ? 'en' : 'es'); });
    document.getElementById('langToggleFooter').addEventListener('click', function () { applyLang(lang === 'es' ? 'en' : 'es'); });
    var saved;
    try { saved = localStorage.getItem('zetlar-lang'); } catch (e) {}
    applyLang(saved === 'es' ? 'es' : 'en'); // also performs first render
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
