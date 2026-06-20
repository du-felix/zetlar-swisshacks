# Integration Marketplace — origination via embedded distribution

> **Thesis in one line:** the XRPL rail is a commodity; our moat is **origination +
> local underwriting**. Integrations are how we originate *cheaply* — we meet the
> exporter inside the tool where their invoices already live, pull verified CFDI
> data with consent, and offer "get paid today" inline. Every integration is a
> **distribution channel** *and* a **pre-verified data feed** at once. The lower
> our cost to reach a verified invoice, the more of the thin-file segment we can
> profitably serve.

This Django app is the **origination funnel** that sits *upstream* of the existing
underwriting stack:

```
 external tool ──Connector──► CanonicalInvoice ──► apps.verification.verify_invoice
  (Facturama,                  (this app's              (real / live / unpledged / open)
   Alegra, Bind…)               canonical model)                  │
                                                                  ▼
                                                         apps.risk.assess_invoice
                                                         (underwrite + price advance)
                                                                  │
                                                                  ▼
                                              FinancingEligibleEvent → "get paid today"
                                                                  │
                                                                  ▼
                                                  apps.xrpl_gateway (XLS-66 advance)
```

We deliberately **reuse** the canonical CFDI value objects already defined in
`apps.verification.adapters` (`CfdiRef`, `PaymentMethod`) instead of minting
parallel ones. A connector's only job is to *produce* a `CanonicalInvoice`;
everything downstream depends on that schema and never on a vendor's payload.

---

## 1. The connector framework

Adding an integration = implement one interface (`base.Connector`), **not** rebuild
the core. The five methods map 1:1 to the brief:

| Brief name            | Method (`base.Connector`)     | Purpose |
| --------------------- | ----------------------------- | ------- |
| `auth`                | `authenticate()`              | establish/refresh tenant access (stub → no network) |
| `pullInvoices`        | `pull_invoices(since, limit)` | fetch CFDIs → `CanonicalInvoice[]` |
| `pullInvoiceStatus`   | `pull_invoice_status(id)`     | cheap freshness poll (cancelled? settled?) |
| `pushFinancingOffer`  | `push_financing_offer(offer)` | render the inline "get paid today" offer in-tool |
| `webhookOnNewInvoice` | `handle_webhook(payload)`     | inbound new-/stamped-invoice push |

Every connector ships **STUBBED** (the `live` flag on `ConnectorConfig`), exactly
like `apps.verification`'s SAT adapter, so dev/CI never touch a partner API and the
demo runs offline. Live paths are sketched behind `NotImplementedError` + `TODO`
— we never ship fake credentials or pretend to hit a live API.

### Files

| File | What |
| ---- | ---- |
| `canonical.py` | the canonical `CanonicalInvoice` schema (typed; maps to `CfdiRef`) |
| `base.py` | `Connector` interface + `ConnectorDescriptor`, `FinancingOffer`, auth/freshness enums |
| `events.py` | `FinancingEligibleEvent` + in-process subscriber bus |
| `pipeline.py` | the bridge: `ingest_invoice()` → Invoice row → verify → underwrite → emit |
| `registry.py` | the marketplace catalog (registered + roadmap connectors) |
| `connectors/facturama.py` | **reference connector** (PAC / CFDI-at-source), stubbed |
| `views.py` / `urls.py` | REST surface (`/api/integrations/…`) |
| `management/commands/integrations_demo.py` | end-to-end offline demo |

### Canonical invoice (the contract)

`CanonicalInvoice` carries the SAT primary key (UUID, issuer/recipient RFC),
money as `Decimal`, terms (`PPD`/`PUE`, due date), CFDI metadata (type, serie,
sello, complemento flags), the **export marker** (`complemento de comercio
exterior` → a true US-buyer receivable), and — critically — **provenance**:
which connector produced it, when, and at what `DataQuality` tier
(`CFDI_AT_SOURCE` > `ACCOUNTING_SYSTEM` > `USER_DECLARED`). Provenance *is*
underwriting signal: a CFDI pulled from a PAC is the certified document itself,
not a user's typing.

`looks_financeable` is a cheap pre-screen (deferred PPD income CFDI, not settled,
positive total) run **before** we spend a SAT/RUG round-trip — authoritative
liveness still comes from `apps.verification`.

---

## 2. Embedded-financing UX pattern

The whole point is that financing is a **button inside the partner tool**, not a
separate portal.

```
  ┌─ Partner tool (e.g. Alegra / Bind ERP invoice list) ──────────────┐
  │  Invoice EXP-1042   Midwest Auto Components   $118,000   PPD  ●due │
  │                                          ┌───────────────────────┐ │
  │                                          │  💸 Get paid today     │ │  ← pushFinancingOffer
  │                                          │  Advance 94.5% · today │ │     (inline widget / API)
  │                                          └───────────────────────┘ │
  └───────────────────────────────────────────────────────────────────┘
            │ exporter taps
            ▼
  ┌─ Consent sheet (SAT data pull) ───────────────────────────────────┐
  │  Allow zetlar to read this CFDI + your payment history from        │
  │  <tool> and validate it with SAT to fund you today.                │
  │  Scope: this invoice's UUID, RFCs, amount, MetodoPago, complementos│
  │  [ Authorize ]   (OAuth consent / API-key grant, per ConnectorAuth)│
  └───────────────────────────────────────────────────────────────────┘
            │ consent granted → connector.pull_invoices()
            ▼
  CanonicalInvoice → ingest_invoice() → verify (SAT) → underwrite → APPROVE
            │
            ▼
  Offer confirmed in-tool → exporter accepts → XLS-66 advance on XRPL → funds land
```

**Consent flow.** We never read a taxpayer's data without explicit, scoped
consent. Two grant shapes, captured by `ConnectorDescriptor.auth_type`:

- **OAuth2 / delegated** (QuickBooks-style, Siigo Nube): the exporter authorizes
  us inside the tool; we hold a refresh token scoped to *their* tenant.
- **API key / token** (Facturama, Alegra, Bind): a per-tenant key the exporter
  pastes once, stored in our secret store (never in code), passed via
  `ConnectorConfig.credentials`.

**Surfaces, in priority order:** (1) inline button/widget where the connector can
render UI (`can_push_offer`); (2) API hand-back to the partner to render natively;
(3) email/portal fallback when the tool is data-only (most PACs).

---

## 3. Connector registry (the marketplace catalog)

`registry.registry_view()` (exposed at `GET /api/integrations/connectors/`) is the
single source of truth for which integrations exist, their auth type, data
freshness, segment coverage, **build status** (`live` / `sandbox` / `planned`),
and — importantly — `api_verified`: **True only for tools whose public API we have
actually confirmed against docs.** Everything else is flagged unverified. We never
imply an integration is buildable today when we haven't checked.

Today: **Facturama** is registered with a working (stubbed) connector; the rest of
the ranked landscape is seeded as honest **roadmap** entries so the marketplace can
show the full picture.

---

## 4. The Mexican-tool landscape (researched, sourced, confidence-tagged)

Confidence: **HIGH** = official/primary docs fetched · **MEDIUM** = reputable
secondary · **LOW** = inference. No API asserted without a docs URL; unverifiable
ones marked **UNVERIFIED**.

### Two premise corrections found in research
- **Aspel is owned by Siigo** (Colombia), acquired Feb 2022 — *not* Konfío.
  [[PR Newswire]](https://www.prnewswire.com/news-releases/colombia-based-siigo-expands-latin-american-footprint-with-acquisition-of-aspel-in-mexico-301478363.html) — HIGH
- **QuickBooks Mexico is discontinued** (localized CFDI product withdrawn
  2023-04-30; couldn't keep up with CFDI 3.3→4.0). **Not a viable target.**
  [[taxid.mx]](https://taxid.mx/english/plataforma-quickbooks-anuncia-su-salida-de-mexico/) — HIGH

### Accounting / contabilidad SaaS

| Tool | Segment reach | Public API? | CFDI/payment data exposed | Effort / auth | Conf. |
| ---- | ------------- | ----------- | ------------------------- | ------------- | ----- |
| **Alegra** ★ | ~40k MX PyMEs mid-2024, targeting 80k [[Milenio]](https://www.milenio.com/negocios/alegra-plataforma-de-facturacion-impactar-a-pymes-en-mexico) | **YES** [[developer.alegra.com]](https://developer.alegra.com/docs) — REST `api.alegra.com/api/v1`, `POST /invoices/stamp` | invoices, payments, credit notes; native CFDI 4.0 + timbrado; auto type-"P" REP per payment; PPD/PUE | **Easy–Med** · HTTP Basic (email+token) | HIGH (API), MED (field names) |
| **Bind ERP** ★ | ~6k+ paying; "ERP #1 para PYMES" [[getlatka]](https://getlatka.com/companies/bind-erp); has manufactura vertical | **YES** [[developers.bind.com.mx]](https://developers.bind.com.mx/) + Python SDK | `GET /api/Invoices`, **`/Invoices/{id}/xml`** (raw stamped CFDI), `/Invoices/Payment`; CFDI 4.0 + complemento 2.0 | **Easy–Med** · API-key Bearer (per-customer) | HIGH |
| **CONTPAQi** | Market leader since 1984; vendor claims >1.2M users [[contpaqi]](https://contpaqi.another.co/contpaqir-cumple-39-anos-como-la-solucion-lider-de-software-empresarial-100-mexicana-que-revoluciono-los-procesos-contables-en-el-pais) | **Stamping only** [[dev portal]](https://developers.contpaqinube.com/); reading records needs **desktop SDK** | UUID/RFC/PPD-PUE via local install/SDK | **Hard** · on-prem agent; no cloud consent | MED (reach), HIGH (no read API) |
| **Aspel SAE/COI** (Siigo) | >1M SMEs over ~40y [[PR Newswire]](https://www.prnewswire.com/news-releases/colombia-based-siigo-expands-latin-american-footprint-with-acquisition-of-aspel-in-mexico-301478363.html) | **Cloud only** [[Siigo API]](https://developers.siigo.com/docs/siigoapimexico); native desktop **UNVERIFIED** | invoices, payments; stamps CFDI → UUID + XML; PPD/PUE not seen in docs | **Easy–Med (Nube, OAuth/JWT)** · **Hard (desktop)** | HIGH (cloud), MED (desktop) |
| **QuickBooks MX** | **Discontinued 2023** | global QBO API has no CFDI fields | — | **Not viable** | HIGH |
| **Konfío** | Lender/neobank, not an accounting source — and a **competitor**; ex-accounting product Gestionix shut down 2023 | Dev portal = Konfío **Pagos** only [[developer.konfio.mx]](https://developer.konfio.mx/) | no public CFDI API | n/a | MED/HIGH |

### CFDI PACs (the source of validated invoices)

SAT authorizes ~70+ PACs but publishes **no per-provider volume ranking**
[[SAT PAC list]](https://www.sat.gob.mx/consulta/76969/proveedores-autorizados-de-certificacion-(pac%C2%B4s)-) — HIGH. The only public ranking (a 2021 SW blog) puts the
**volume leaders as closed bank/enterprise rails** (Interfactura, BBVA, Reachcore,
CONTPAQi, EDICOM) [[sw.com.mx]](https://sw.com.mx/blog/administracion-fiscal/proveedor-autorizado-de-certificacion-cuales-son-los-mejores) — MEDIUM. Facturama/Finkok/Solución
Factible aren't volume leaders but win as **developer/API-first PACs for SMEs**.

| PAC | Public API + sandbox | Data exposed | Effort / auth | Conf. |
| --- | -------------------- | ------------ | ------------- | ----- |
| **Facturama** ★ | **YES — open sandbox** [[apisandbox.facturama.mx]](https://apisandbox.facturama.mx/Docs); REST, SDKs (incl. Python/Postman) | create + **query CFDIs**, **cancel** + cancellation status, **complemento de pago 2.0**, UUID/RFC | **Easy** · HTTP Basic | HIGH |
| **Finkok** | **YES** [[wiki.finkok.com]](https://wiki.finkok.com/) + maintained PHP client | `Stamp/Stamped/QueryPending`, cancel + `get_sat_status`, `get_xml`, payment complement | **Med** · SOAP, user/pass | HIGH |
| **Solución Factible** | **YES — test env + sample creds** [[docs]](https://solucionfactible.com/sfic/capitulos/timbrado/ws-timbrado.jsp) | `timbrar`, `cancelar` (by UUID), seal validation | **Med** · SOAP, user/pass | HIGH (stamp/cancel), LOW (REP) |
| **EDICOM** | PAC + iPaaS, **enterprise-gated**, no open sandbox [[edicomgroup]](https://edicomgroup.com/b2b-einvoicing-mexico) | full CFDI 4.0 + all complements, JSON/XML | **Hard** · sales-led | MED |

> Best brand fit for *big* exporters is EDICOM, but it's enterprise-gated — wrong
> shape for cheap self-serve origination. (Note: `edifact.com.mx` is a *different*
> PAC, EdiFactMx — don't conflate.)

### Maquila / Tier-1 ERPs (all HARD, per-customer)

CFDI XML is produced by a **bolted-on PAC**, not the ERP core — so UUID/RFC live in
a localization layer, not the standard invoice API. "Land the anchor customer, then
build bespoke," **not** cheap self-serve origination.

| ERP | MX footprint | API | CFDI reality | Effort | Conf. |
| --- | ------------ | --- | ------------ | ------ | ----- |
| **SAP** S/4·ECC | Dominant in enterprise/automotive; 2k+ installs [[erpresearch]](https://www.erpresearch.com/sap-partners/mexico) | OData [[api.sap.com]](https://api.sap.com) | via Document & Reporting Compliance → CPI → PAC; UUID in eDocument layer [[comweg]](https://comweg.com/sap-document-and-reporting-compliance-mexico/) | **Hard** | HIGH |
| **Oracle NetSuite** | SMB/lower-mid [[nextmsc]](https://www.nextmsc.com/blogs/how-global-and-local-erp-providers-are-driving-digital-transformation-in-the-mexico-erp-software-market) | SuiteTalk REST + SuiteQL, OAuth2 [[docs.oracle]](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_161488248489.html) | Mexico Localization SuiteApp → PAC; UUID as custom fields | **Med** (per-customer mapping) | HIGH |
| **MS Dynamics 365 BC** | SMB/lower-mid | REST/OData, OAuth2 via Entra [[learn.microsoft]](https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/api-reference/v2.0/) | CFDI UUID/RFC in 3rd-party AppSource add-ons; needs custom AL API page | **Med→Hard** | HIGH |

### Buyer-side AP / procurement (confirmed-payables — powerful but buyer-gated)

A buyer **approval** shifts credit risk from the thin MX exporter to the
investment-grade US buyer — the cheapest capital. But every API here is
**buyer-tenant-gated** (OAuth client lives in the *buyer's* instance, needs the
*buyer's* admin consent) → a different, slower, enterprise GTM, and incumbents
(Coupa Pay, SAP/Taulia) already finance inside these networks.

| System | Signal | API | Note | Conf. |
| ------ | ------ | --- | ---- | ----- |
| **SAP Ariba** | pending approvables + invoice approval status [[help.sap]](https://help.sap.com/docs/ariba-apis/document-approval-api/document-approval-api) | OAuth2, per-realm | **competes** (owns Taulia) | HIGH |
| **Coupa** | invoice status, approvals, payment date + Paid bool [[compass.coupa]](https://compass.coupa.com) | cleanest REST, OAuth2 | **Coupa Pay competes** | HIGH |
| **Basware** | `accountingDocuments/status` → In Approval / Ready For Payment / Paid [[developer.basware]](https://developer.basware.com/en/api/basware/manual) | REST, company-code gated | most direct confirmed-payables signal | HIGH |

### CFDI 4.0 + SAT validation (how we prove an invoice is real)

- **CFDI 4.0 mandatory since 2023-04-01** [[Deloitte]](https://www2.deloitte.com/mx/es/pages/tax/articles/prorroga-cfdi-4-y-complemento-cfdi-carta-porte.html). A **PAC** stamps the XML (timbrado),
  writing the **UUID** (folio fiscal, 36 chars) into `TimbreFiscalDigital`.
- **PPD vs PUE (`MetodoPago`) — our core financing signal:** **PPD** = deferred/
  credit terms, unpaid at issuance → **the open receivable we finance**; triggers a
  **complemento de pago (REP)** per payment. **PUE** = paid in one exhibition →
  **not financeable**; no REP. A PUE presented for financing is a red flag.
  [[sw.com.mx]](https://sw.com.mx/blog/gestion-de-cfdi/todo-lo-que-debes-saber-sobre-qu%C3%A9-es-ppd-en-una-factura)
- **Validate against SAT** (no auth, public): SOAP `ConsultaCFDIService.svc`
  `Consulta(re, rr, tt, id)` → `Estado` (Vigente/Cancelado), `EsCancelable`,
  `EstatusCancelacion`, `ValidacionEFOS`. Require **Vigente**; treat *Cancelable sin
  aceptación* as risk; reject issuers on the **Art. 69-B EFOS** definitive list.
  — already wired in `apps/risk/sat_cfdi.py` + `apps/verification`. [[cfdiutils]](https://cfdiutils.readthedocs.io/es/latest/componentes/estado-sat.html)

---

## 5. Prioritization matrix & recommendation

Score = **segment reach × data quality × partner-API availability ÷ integration
effort**, on a 1–5 scale (effort inverted: 5 = easiest). "Origination value" folds
in whether the feed is CFDI-at-source.

| Target | Reach | Data quality | API avail. | Ease (1=hard) | **Score** | Build status |
| ------ | :---: | :----------: | :--------: | :-----------: | :-------: | ------------ |
| **Facturama** (PAC) | 3 | **5** (CFDI-at-source) | **5** (open sandbox) | **5** | **18.3** | sandbox ✅ ref connector |
| **Alegra** (acct) | 4 | 4 | **5** | 4 | **17.0** | planned, API verified |
| **Bind ERP** (ERP) | 3 | 4 (raw XML) | 4 | 4 | **15.0** | planned, API verified |
| Solución Factible (PAC) | 3 | 5 | 4 | 3 | 14.0 | planned |
| Finkok (PAC) | 3 | 5 | 4 | 3 | 14.0 | planned |
| Siigo/Aspel Nube | 4 | 3 | 4 | 3 | 13.3 | planned |
| Coupa (buyer AP) | 4 | 4 (confirmed) | 4 | 2 | 12.0 | planned (diff. GTM) |
| CONTPAQi | **5** | 4 | 1 | 1 | 5.0 | planned (phase 2) |
| SAP / Oracle / Dynamics | 3 | 3 | 3 | 1 | n/a | anchor-customer only |

### → First two to build: **Facturama**, then **Alegra**

1. **Facturama (PAC) — build first.** The only target verified end-to-end against
   its own docs with every property we want: public **REST**, **open sandbox**, HTTP
   **Basic** auth, multi-language SDKs, and explicit **query CFDIs + cancellation +
   complemento de pago 2.0**. It is **CFDI-at-source** → the highest data-quality
   tier, and it's the cheapest, fastest connector to stand up. This is our
   **reference connector** (`connectors/facturama.py`). Pair it with SAT
   `ConsultaCFDIService.svc` (already in repo) for an independent reality check.

2. **Alegra (accounting) — build alongside.** ~40k MX PyMEs, confirmed public REST,
   Basic auth, native CFDI 4.0 + timbrado + auto-REP. This is the **distribution**
   half of the thesis: it reaches exporters where their *books* live, enabling
   consent-based pull and an inline offer. One sandbox `GET /invoices/{id}` call to
   confirm UUID/RFC/`metodoPago` field names before committing.

**Why these two:** both have real, fetched-and-confirmed public APIs with
sandboxes, low auth friction, and native CFDI 4.0 / PPD-PUE / complemento exposure
— cheap, high-quality origination prototypable this week. **Deliberately deferred:**
CONTPAQi (biggest reach but desktop-SDK / on-prem agent → phase 2 for coverage),
Tier-1 ERPs (per-customer, consultant-heavy → anchor-customer only), and buyer-side
AP (strongest underwriting signal but buyer-gated, slower enterprise GTM, incumbent
competition).

---

## 6. Go-to-market — who to approach first, what to ask for

**Facturama (week 1).** No partnership needed to start: the sandbox is open and
self-serve. **Ask for:** (a) a sandbox account + API user/password; (b) confirmation
of the **query-CFDI** response schema (exact JSON field names for UUID, RFCs,
`MetodoPago`, complemento) — the one thing our mapper marks `TODO/VERIFY`; (c) a
**webhook on stamp** so origination is real-time; (d) a referral/revenue-share or
"powered-by-zetlar financing" placement once volume is proven.

**Alegra (week 1–2, parallel).** Reach their **developer/partnerships** team.
**Ask for:** (a) a sandbox tenant + API token; (b) confirmation that
`GET /invoices` exposes UUID/RFC/`metodoPago`/complemento; (c) **marketplace /
app-listing** placement so the "Get paid today" button appears natively in their
invoice view; (d) joint go-to-market to their MX PyME base (the distribution prize).

**For both, the partner ask is the same shape:** *sandbox → confirm CFDI field
exposure → webhook → in-product placement → revenue share.* Lead with "we send your
users a reason to stay (instant liquidity) and we ask nothing of your roadmap — we
build the connector."

**Phase 2:** Solución Factible / Finkok (same PAC connector shape, SOAP), then
Siigo/Aspel Nube and Bind ERP for accounting-side reach; CONTPAQi via a local agent
once volume justifies it; buyer-side (Coupa/Basware) only when chasing a specific
anchor buyer whose confirmation de-risks a whole cluster of suppliers.

---

## 7. Run it

```bash
cd backend
python manage.py migrate
python manage.py integrations_demo                     # honest: fabricated UUIDs fail SAT → DECLINE
python manage.py integrations_demo --assume-validated  # sandbox-validated path → APPROVE + offers
python manage.py test apps.integrations                # 8 tests, no network

# REST
curl localhost:8000/api/integrations/connectors/                 # the marketplace catalog
curl -X POST localhost:8000/api/integrations/facturama/pull/     # pull → underwrite → events
```

> The default demo shows `DECLINE` because the fixtures carry **fabricated** UUIDs
> that SAT's real `ConsultaCFDIService` returns as *No Encontrado* — the anti-fraud
> gate biting exactly as designed. `--assume-validated` injects a labeled risk
> override (representing a genuinely sandbox-stamped CFDI) to show the offer path.
> We never fabricate a passing UUID.

## 8. Add a new connector

1. `class FooConnector(Connector)` in `connectors/foo.py`; set `descriptor` and
   implement `authenticate` / `pull_invoices` / `pull_invoice_status` (+ optional
   `push_financing_offer` / `handle_webhook`). Map the vendor payload to
   `CanonicalInvoice` **defensively** (`.get`, never trust field presence).
2. Ship it **stubbed**: gate every network call behind `config.live`; raise
   `NotImplementedError` with a `TODO(live)` until a sandbox credential is wired.
3. `registry.register(FOO_DESCRIPTOR, FooConnector)` in `registry._bootstrap()`.
   Set `api_verified=True` **only** if you confirmed the public API against docs.
4. Add fixtures + a contract test. Done — the demo, registry, and embedded-UX layer
   pick it up with zero core changes.

## 9. What's real vs stubbed · caveats

| Concern | Status | Note |
| ------- | ------ | ---- |
| Connector interface, canonical model, registry, pipeline, events | **REAL** | typed, tested (8 tests), offline |
| Facturama reference connector | **STUB** (interface + mapping real) | `_live_*` methods raise w/ TODO; **VERIFY exact JSON fields in sandbox** |
| SAT CFDI validation | **REAL** | reuses `apps/risk/sat_cfdi.py` + `apps/verification` (public SOAP) |
| Risk underwriting / XRPL advance | **REAL** (downstream apps) | this app just feeds them |

**Honesty caveats** (carried from research): PAC market-share rests on a single
2021 vendor ranking (SAT publishes no per-provider volumes — LOW). Field-level CFDI
response schemas for Alegra/Bind/Siigo weren't all readable from JS-rendered docs —
**one sandbox call each confirms before building** (MEDIUM). `api_verified` in the
registry means "a public API is documented," not "we've mapped every field."
