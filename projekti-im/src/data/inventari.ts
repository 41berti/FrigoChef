import { gjejPerberesin, normalizoEmrin, perberesiMeId } from "@/data/perberesit";

export const vendetEInventarit = ["refrigerator", "freezer", "pantry"] as const;
export type VendInventari = (typeof vendetEInventarit)[number];
export type PerberesInventari = { id: string; emri?: string };
export type RreshtInventari = PerberesInventari & { vendi: VendInventari };
export const gjatesiaEmrit = 40;

function celesiManual(teksti: string) {
  const emri = teksti.trim();
  const normal = normalizoEmrin(emri);
  const iPalejuar = Array.from(emri).some((shkronja) => {
    const kodi = shkronja.charCodeAt(0);
    return kodi < 32 || kodi === 127 || (kodi >= 0x202a && kodi <= 0x202e)
      || (kodi >= 0x2066 && kodi <= 0x2069);
  });
  if (!normal || emri.length > gjatesiaEmrit || iPalejuar) {
    return undefined;
  }
  return { id: `custom:${normal}`, emri };
}

export function perberesNgaTeksti(teksti: string): PerberesInventari | undefined {
  const manual = celesiManual(teksti);
  if (!manual) return undefined;
  const iNjohur = gjejPerberesin(manual.emri);
  return iNjohur ? { id: iNjohur.id } : manual;
}

export function shtoNeInventar(rreshtat: readonly RreshtInventari[], rreshti: RreshtInventari) {
  return rreshtat.some(({ id, vendi }) => id === rreshti.id && vendi === rreshti.vendi)
    ? rreshtat : [...rreshtat, rreshti];
}

export function hiqNgaInventari(rreshtat: readonly RreshtInventari[], rreshti: RreshtInventari) {
  return rreshtat.filter(({ id, vendi }) => id !== rreshti.id || vendi !== rreshti.vendi);
}

export function zhvendosNeInventar(
  rreshtat: readonly RreshtInventari[], rreshti: RreshtInventari, destinacioni: VendInventari,
) {
  const burimi = rreshtat.find(({ id, vendi }) => id === rreshti.id && vendi === rreshti.vendi);
  if (!burimi || rreshti.vendi === destinacioni) return rreshtat;
  return shtoNeInventar(hiqNgaInventari(rreshtat, burimi), { ...burimi, vendi: destinacioni });
}

export function perberesitPerReceta(rreshtat: readonly RreshtInventari[]): PerberesInventari[] {
  const unike = new Map<string, PerberesInventari>();
  for (const { id, emri } of rreshtat) {
    const iNjohur = emri ? gjejPerberesin(emri) : undefined;
    const perberesi = iNjohur ? { id: iNjohur.id } : { id, emri };
    if (!unike.has(perberesi.id)) unike.set(perberesi.id, perberesi);
  }
  return [...unike.values()];
}

export function lexoInventarin(teksti: string | null) {
  if (teksti === null) return { rreshtat: [], rikuperuar: false };
  const vlera: unknown = JSON.parse(teksti);
  if (typeof vlera !== "object" || vlera === null || !("version" in vlera)
    || vlera.version !== 1 || !("entries" in vlera) || !Array.isArray(vlera.entries)) {
    throw new Error("Unsupported inventory record");
  }

  const rreshtat: RreshtInventari[] = [];
  const celesat = new Set<string>();
  for (const rreshti of vlera.entries) {
    if (!rreshti || typeof rreshti.id !== "string" || !vendetEInventarit.includes(rreshti.vendi)) continue;
    const manual = typeof rreshti.emri === "string" ? celesiManual(rreshti.emri) : undefined;
    const perberesi = perberesiMeId(rreshti.id) ? { id: rreshti.id }
      : manual?.id === rreshti.id ? manual : undefined;
    const celesi = `${rreshti.vendi}:${rreshti.id}`;
    if (!perberesi || celesat.has(celesi)) continue;
    rreshtat.push({ ...perberesi, vendi: rreshti.vendi });
    celesat.add(celesi);
  }
  if (vlera.entries.length && !rreshtat.length) throw new Error("Inventory contains no readable entries");
  return { rreshtat, rikuperuar: rreshtat.length !== vlera.entries.length };
}
