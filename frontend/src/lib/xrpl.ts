// Direct (read-only) access to the XRP Ledger from the browser using xrpl.js.
//
// Most writes (signing payments) go through the backend in this scaffold, but
// reading ledger state client-side is cheap and great for live UIs. For
// non-custodial signing, integrate Xaman (see docs/06-xrpl-recipes.md).

import { Client, dropsToXrp } from "xrpl";

const WS_URL = import.meta.env.VITE_XRPL_WS_URL ?? "wss://s.devnet.rippletest.net:51233";
const EXPLORER_BASE = import.meta.env.VITE_XRPL_EXPLORER ?? "https://devnet.xrpl.org";

/** Read an account's XRP balance straight from the ledger. */
export async function getXrpBalance(address: string): Promise<string> {
  const client = new Client(WS_URL);
  await client.connect();
  try {
    const res = await client.request({
      command: "account_info",
      account: address,
      ledger_index: "validated",
    });
    return String(dropsToXrp(res.result.account_data.Balance));
  } catch (err) {
    // An unfunded / non-existent account is a normal state → show "0".
    // Any other failure (transport, rate-limit, malformed) must surface so
    // callers don't silently render a fake zero balance on a network error.
    const code = (err as { data?: { error?: string }; message?: string } | undefined);
    const xrplError = code?.data?.error;
    if (xrplError === "actNotFound" || /actNotFound/i.test(code?.message ?? "")) {
      return "0"; // unfunded / not found
    }
    throw err;
  } finally {
    await client.disconnect();
  }
}

/** Devnet explorer link for a transaction hash (env-overridable). */
export function explorerTxUrl(hash: string): string {
  return `${EXPLORER_BASE}/transactions/${hash}`;
}
