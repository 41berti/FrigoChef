import { createContext, useContext, useState, type ReactNode } from "react";

type Kerkim = {
  id: string;
  burimi: "manual" | "inventory";
  perberesit: readonly string[];
};

const KerkimiContext = createContext<{
  aktiv: Kerkim | null;
  nis: (burimi: Kerkim["burimi"], perberesit: readonly string[]) => string;
} | null>(null);
let rendi = 0;

export function KerkimiProvider({ children }: { children: ReactNode }) {
  const [aktiv, setAktiv] = useState<Kerkim | null>(null);

  function nis(burimi: Kerkim["burimi"], perberesit: readonly string[]) {
    // Routes carry only an opaque reference. The ingredients stay in the Fridge stack.
    const id = `${Date.now().toString(36)}-${++rendi}`;
    setAktiv({ id, burimi, perberesit: [...perberesit] });
    return id;
  }

  return (
    <KerkimiContext.Provider value={{ aktiv, nis }}>
      {children}
    </KerkimiContext.Provider>
  );
}

export function useNisKerkimin() {
  const kerkimi = useContext(KerkimiContext);
  if (!kerkimi) throw new Error("useNisKerkimin requires KerkimiProvider.");
  return kerkimi.nis;
}

export function useKerkimin(id: string | string[] | undefined) {
  const kerkimi = useContext(KerkimiContext)?.aktiv;
  return kerkimi && kerkimi.id === id ? kerkimi : null;
}
