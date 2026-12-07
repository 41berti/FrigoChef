import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

import { celesiIPerberesit, normalizoEmrin, perberesiMeId } from "@/data/perberesit";
import type { PerberesInventari } from "@/data/inventari";

type PerberesManual = { id: string; emri: string };

// Zgjedhja e përbërësve është gjendje e përbashkët: Ballina e ndryshon,
// ndërsa Lista dhe Detajet e lexojnë. Prandaj rri në një Context, jo brenda një ekrani.
// Ruhet vetëm në memorie, pra humbet kur aplikacioni mbyllet plotësisht.
type Zgjedhja = {
  // ID të katalogut ose çelësa custom: për përbërësit manualë.
  zgjedhur: string[];
  teShtuar: PerberesManual[];
  // E zgjedh përbërësin nëse s'është i zgjedhur, përndryshe e heq.
  nderroPerberesin: (perberesi: string) => void;
  // Shton një përbërës të ri te chip-at dhe e zgjedh menjëherë.
  shtoPerberesin: (perberesi: string) => void;
  shtoZgjedhje: (perberesit: readonly PerberesInventari[]) => void;
};

const ZgjedhjaContext = createContext<Zgjedhja | null>(null);

export function ZgjedhjaProvider({ children }: { children: ReactNode }) {
  const [zgjedhur, setZgjedhur] = useState<string[]>([]);
  const [teShtuar, setTeShtuar] = useState<PerberesManual[]>([]);

  const nderroPerberesin = useCallback((id: string) => {
    // Forma me funksion: `tani` është lista më e fundit, edhe pas disa prekjeve të shpejta.
    setZgjedhur((tani) => tani.includes(id) ? tani.filter((p) => p !== id) : [...tani, id]);
  }, []);

  function shtoZgjedhje(perberesit: readonly PerberesInventari[]) {
    setTeShtuar((tani) => {
      const manualet = new Map(tani.map((p) => [p.id, p]));
      for (const { id, emri } of perberesit) {
        if (emri && !manualet.has(id)) manualet.set(id, { id, emri });
      }
      return [...manualet.values()];
    });
    setZgjedhur((tani) => [...new Set([...tani, ...perberesit.map((p) => p.id)])]);
  }

  function shtoPerberesin(teksti: string) {
    const emri = teksti.trim();
    if (!normalizoEmrin(emri)) return;

    const id = celesiIPerberesit(emri);
    shtoZgjedhje([perberesiMeId(id) ? { id } : { id, emri }]);
  }

  return (
    <ZgjedhjaContext.Provider value={{ zgjedhur, teShtuar, nderroPerberesin, shtoPerberesin, shtoZgjedhje }}>
      {children}
    </ZgjedhjaContext.Provider>
  );
}

// Ekranet e lexojnë zgjedhjen me këtë hook.
export function useZgjedhja(): Zgjedhja {
  const zgjedhja = useContext(ZgjedhjaContext);

  if (!zgjedhja) {
    throw new Error("useZgjedhja duhet të përdoret brenda ZgjedhjaProvider.");
  }

  return zgjedhja;
}
