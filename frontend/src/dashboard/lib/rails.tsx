// "Show the rails" — the signature global toggle. Flips the whole cockpit between
// the HUMAN view (fiat $, exporter names) and the MACHINE view (RLUSD/MXNB on-chain
// transactions + hashes). Our invisible-crypto thesis, made tangible.

import { createContext, useContext, useState, type ReactNode } from "react";

interface RailsCtx {
  rails: boolean;
  toggle: () => void;
  set: (v: boolean) => void;
}

const Ctx = createContext<RailsCtx>({ rails: false, toggle: () => {}, set: () => {} });

export function RailsProvider({ children }: { children: ReactNode }) {
  const [rails, setRails] = useState(false);
  return (
    <Ctx.Provider value={{ rails, toggle: () => setRails((v) => !v), set: setRails }}>
      {children}
    </Ctx.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRails() {
  return useContext(Ctx);
}
