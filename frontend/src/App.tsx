import { useEffect, useState } from "react";
import { api, type Health, type XrplStatus, type Wallet, type Payment } from "./lib/api";
import { explorerTxUrl } from "./lib/xrpl";
import "./App.css";

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [status, setStatus] = useState<XrplStatus | null>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Payment form
  const [source, setSource] = useState("");
  const [destination, setDestination] = useState("");
  const [amount, setAmount] = useState("10");
  const [sending, setSending] = useState(false);
  const [lastPayment, setLastPayment] = useState<Payment | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch((e) => setError(String(e)));
    api.xrplStatus().then(setStatus).catch((e) => setError(String(e)));
    api.listWallets().then(setWallets).catch(() => {});
  }, []);

  async function createWallet() {
    setCreating(true);
    setError(null);
    try {
      const wallet = await api.createWallet("demo");
      setWallets((w) => [wallet, ...w]);
      if (!source) setSource(wallet.address);
    } catch (e) {
      setError(String(e));
    } finally {
      setCreating(false);
    }
  }

  async function send() {
    setSending(true);
    setError(null);
    setLastPayment(null);
    try {
      const payment = await api.sendPayment({
        source_address: source,
        destination,
        amount_xrp: amount,
      });
      setLastPayment(payment);
    } catch (e) {
      setError(String(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="app">
      <header className="hero">
        <h1>SwissHacks · XRPL Fintech</h1>
        <span className={`badge ${health ? "ok" : "down"}`}>
          {health ? `backend ✓ · ${health.xrpl_network}` : "connecting…"}
        </span>
      </header>

      {error && <div className="error">{error}</div>}

      <section className="grid">
        <div className="card">
          <h2>Ledger status</h2>
          {status ? (
            <ul className="kv">
              <li><span>Network</span><b>{status.network}</b></li>
              <li><span>rippled</span><b>{status.build_version}</b></li>
              <li><span>State</span><b>{status.server_state}</b></li>
              <li><span>Validated ledger</span><b>#{status.validated_ledger_index}</b></li>
              <li><span>Base fee</span><b>{status.base_fee_xrp} XRP</b></li>
            </ul>
          ) : (
            <p className="muted">Querying the XRP Ledger…</p>
          )}
        </div>

        <div className="card">
          <h2>Wallets</h2>
          <button onClick={createWallet} disabled={creating}>
            {creating ? "Funding from faucet…" : "+ Create funded Testnet wallet"}
          </button>
          <ul className="wallets">
            {wallets.length === 0 && <li className="muted">No wallets yet.</li>}
            {wallets.map((w) => (
              <li key={w.address}>
                <code>{w.address}</code>
                {w.balance_xrp && <span className="bal">{w.balance_xrp} XRP</span>}
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <h2>Send payment</h2>
          <label>
            From
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">select a wallet…</option>
              {wallets.map((w) => (
                <option key={w.address} value={w.address}>{w.address.slice(0, 16)}…</option>
              ))}
            </select>
          </label>
          <label>
            To
            <input
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="rDestinationAddress…"
            />
          </label>
          <label>
            Amount (XRP)
            <input value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <button onClick={send} disabled={sending || !source || !destination}>
            {sending ? "Submitting…" : "Send XRP"}
          </button>
          {lastPayment && (
            <p className="success">
              {lastPayment.status} · {lastPayment.engine_result} ·{" "}
              <a href={explorerTxUrl(lastPayment.tx_hash)} target="_blank" rel="noreferrer">
                view on explorer ↗
              </a>
            </p>
          )}
        </div>
      </section>

      <footer className="muted">
        Testnet only · see <code>docs/</code> for architecture &amp; recipes
      </footer>
    </main>
  );
}
