// Direct (read-only) access to the XRP Ledger from the browser using xrpl.js.
//
// Most writes (signing payments) go through the backend in this scaffold, but
// reading ledger state client-side is cheap and great for live UIs. For
// non-custodial signing, integrate Xaman (see docs/06-xrpl-recipes.md).

import { Client, dropsToXrp } from "xrpl";

const WS_URL = import.meta.env.VITE_XRPL_WS_URL ?? "wss://s.altnet.rippletest.net:51233";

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
  } catch {
    return "0"; // unfunded / not found
  } finally {
    await client.disconnect();
  }
}

/** Testnet explorer link for a transaction hash. */
export function explorerTxUrl(hash: string): string {
  return `https://testnet.xrpl.org/transactions/${hash}`;
}
