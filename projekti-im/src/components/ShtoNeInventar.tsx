import { useMemo, useState } from "react";
import { Keyboard, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";

import Butoni from "@/components/Butoni";
import Chip from "@/components/Chip";
import Fusha from "@/components/Fusha";
import KartelaPerberesi from "@/components/KartelaPerberesi";
import Teksti from "@/components/Teksti";
import { gjatesiaEmrit, perberesNgaTeksti, type PerberesInventari } from "@/data/inventari";
import { kategoriteEPerberesve, kerkoPerberesit, type KategoriaPerberesit } from "@/data/perberesit";
import { usePreferencat } from "@/gjendja/preferencat";
import { hapesira, permasat } from "@/tema/tema";

const kategorite = ["all", ...kategoriteEPerberesve] as const;

type Props = {
  ids: ReadonlySet<string>;
  saving: boolean;
  reducedMotion: boolean;
  onAdd: (perberesi: PerberesInventari) => void;
};

export default function ShtoNeInventar({ ids, saving, reducedMotion, onAdd }: Props) {
  const { t, gjuha } = usePreferencat();
  const { width, fontScale } = useWindowDimensions();
  const [kerkimi, setKerkimi] = useState("");
  const [kategoria, setKategoria] = useState<KategoriaPerberesit | "all">("all");
  const [manual, setManual] = useState<string | null>(null);
  const rezultatet = useMemo(
    () => kerkoPerberesit(kerkimi, kategoria === "all" ? undefined : kategoria),
    [kerkimi, kategoria],
  );
  const perberesi = manual === null ? undefined : perberesNgaTeksti(manual);
  const duplikat = !!perberesi && ids.has(perberesi.id);
  const brenda = Math.min(width, permasat.gjeresiaMaksimale) - hapesira.xl * 2;
  const kolona = Math.max(1, Math.min(5, Math.floor((brenda + hapesira.s) / (94 * fontScale + hapesira.s))));
  const gjeresia = Math.floor((brenda - (kolona - 1) * hapesira.s) / kolona);

  function shtoManualisht() {
    if (!perberesi || duplikat || saving) return;
    onAdd(perberesi);
    setManual(null);
    Keyboard.dismiss();
  }

  return (
    <View style={styles.seksioni}>
      <Fusha etiketa={t("fridge.search")} placeholder={t("fridge.search")} value={kerkimi}
        onChangeText={setKerkimi} autoCapitalize="none" maxLength={60} editable={!saving} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.kategorite}>
        {kategorite.map((id) => (
          <Chip key={id} lloji="filter" titulli={t(`ingredientCategory.${id}`)}
            iZgjedhur={kategoria === id} onPress={() => setKategoria(id)} />
        ))}
      </ScrollView>
      {manual === null ? (
        <Butoni lloji="tekst" titulli={t("fridge.more")}
          onPress={() => setManual(kerkimi.trim().slice(0, gjatesiaEmrit))} iCaktivizuar={saving} />
      ) : (
        <View style={styles.seksioni}>
          <Fusha etiketa={t("fridge.custom")} value={manual} onChangeText={setManual}
            onSubmitEditing={shtoManualisht} autoFocus maxLength={gjatesiaEmrit} editable={!saving} />
          {duplikat && <Teksti accessibilityLiveRegion="polite">{t("inventory.already")}</Teksti>}
          {!perberesi && manual.trim() && <Teksti ngjyra="gabimi">{t("inventory.invalid")}</Teksti>}
          <View style={styles.kategorite}>
            <Butoni lloji="tekst" titulli={t("common.cancel")} onPress={() => setManual(null)} />
            <Butoni titulli={t("fridge.add")} onPress={shtoManualisht}
              iCaktivizuar={!perberesi || duplikat || saving} />
          </View>
        </View>
      )}
      {rezultatet.length === 0 && <Teksti ngjyra="tekstiDytesor">{t("fridge.noResults")}</Teksti>}
      <View style={styles.rrjeta}>
        {rezultatet.map((p) => (
          <KartelaPerberesi key={p.id} id={p.id} emri={p.names[gjuha]} emoji={p.emoji}
            ilustrimi={p.illustration} gjeresia={gjeresia} zgjedhur={ids.has(p.id)}
            disabled={saving || ids.has(p.id)} reduktuar={reducedMotion} onToggle={() => onAdd({ id: p.id })} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  seksioni: { gap: hapesira.s },
  kategorite: { flexDirection: "row", flexWrap: "wrap", gap: hapesira.s },
  rrjeta: { flexDirection: "row", flexWrap: "wrap", gap: hapesira.s },
});
