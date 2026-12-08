import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Butoni from "@/components/Butoni";
import Ikona from "@/components/Ikona";
import ShtoNeInventar from "@/components/ShtoNeInventar";
import Teksti from "@/components/Teksti";
import {
  hiqNgaInventari, perberesitPerReceta, shtoNeInventar, vendetEInventarit, zhvendosNeInventar,
  type PerberesInventari, type RreshtInventari, type VendInventari,
} from "@/data/inventari";
import { perberesiMeId } from "@/data/perberesit";
import { merrInventarin, ruajInventarin } from "@/data/ruajtjaEInventarit";
import { useNisKerkimin } from "@/gjendja/kerkimi-i-recetave";
import { usePreferencat } from "@/gjendja/preferencat";
import { hapesira, permasat, rrezet, useNgjyrat } from "@/tema/tema";
import { dridhjeSuksesi, dridhjeZgjedhjeje } from "@/veglat/dridhja";
import { useLevizjeReduktuar } from "@/veglat/useLevizjeReduktuar";

export default function InventariIm() {
  const { gjuha, t } = usePreferencat();
  const nisKerkimin = useNisKerkimin();
  const router = useRouter();
  const n = useNgjyrat();
  const reduktuar = useLevizjeReduktuar();
  const { bottom } = useSafeAreaInsets();
  const [vendi, setVendi] = useState<VendInventari>("refrigerator");
  const [poShton, setPoShton] = useState(false);
  const [levizja, setLevizja] = useState<string | null>(null);
  const [prova, setProva] = useState(0);
  const [ngarkimi, setNgarkimi] = useState<"loading" | "error" | "ready">("loading");
  const [ruajtja, setRuajtja] = useState<"idle" | "saving" | "error" | "saved">("idle");
  const [rikuperuar, setRikuperuar] = useState(false);
  const [ruajtur, setRuajtur] = useState<readonly RreshtInventari[]>([]);
  const [drafti, setDrafti] = useState<readonly RreshtInventari[]>([]);
  const poRuhet = useRef(false);
  const numerimiIMeparshem = useRef<string | null>(null);

  useEffect(() => {
    let aktiv = true;
    void merrInventarin().then(({ rreshtat, rikuperuar }) => {
      if (!aktiv) return;
      setRuajtur(rreshtat);
      setDrafti(rreshtat);
      setRikuperuar(rikuperuar);
      setNgarkimi("ready");
    }, () => { if (aktiv) setNgarkimi("error"); });
    return () => { aktiv = false; };
  }, [prova]);

  const ketu = drafti.filter((p) => p.vendi === vendi);
  const ndryshuar = ruajtur !== drafti || rikuperuar;
  const dukeRuajtur = ruajtja === "saving";
  const numri = drafti.length;
  const numerimi = t("inventory.total", { count: numri });
  const statusi = t(ruajtja === "error" ? "inventory.writeError" : ruajtja === "saved"
    ? "inventory.saved" : ndryshuar ? "inventory.unsaved" : "inventory.savedHere");

  useEffect(() => {
    if (ngarkimi !== "ready" || Platform.OS !== "ios") return;
    if (numerimiIMeparshem.current !== null && numerimiIMeparshem.current !== numerimi) {
      AccessibilityInfo.announceForAccessibility(numerimi);
    }
    numerimiIMeparshem.current = numerimi;
  }, [ngarkimi, numerimi]);

  function ndrysho(veprimi: (rreshtat: readonly RreshtInventari[]) => readonly RreshtInventari[]) {
    if (poRuhet.current) return;
    setDrafti(veprimi);
    setRuajtja("idle");
    dridhjeZgjedhjeje();
  }

  function shto(p: PerberesInventari) {
    ndrysho((tani) => shtoNeInventar(tani, { ...p, vendi }));
  }

  async function ruaj() {
    if (poRuhet.current || !ndryshuar) return;
    poRuhet.current = true;
    setRuajtja("saving");
    try {
      await ruajInventarin(drafti);
      setRuajtur(drafti);
      setRikuperuar(false);
      setRuajtja("saved");
      dridhjeSuksesi();
      if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(t("inventory.saved"));
    } catch {
      setRuajtja("error");
      if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(t("inventory.writeError"));
    } finally {
      poRuhet.current = false;
    }
  }

  function konfirmoPastrimin() {
    const pastro = () => { ndrysho(() => []); setLevizja(null); };
    const titulli = t("inventory.clearTitle");
    const mesazhi = t("inventory.clearMessage");
    if (Platform.OS === "web") {
      if (window.confirm(`${titulli}\n${mesazhi}`)) pastro();
    } else {
      Alert.alert(titulli, mesazhi, [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("inventory.clear"), style: "destructive", onPress: pastro },
      ]);
    }
  }

  function kerkoReceta() {
    if (ndryshuar || poRuhet.current || ruajtur.length === 0) return;
    const ids = perberesitPerReceta(ruajtur).map(({ id }) => id);
    router.push({ pathname: "/lista", params: { search: nisKerkimin("inventory", ids) } });
  }

  return (
    <View style={styles.ekrani}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.permbajtja}>
        <View style={[styles.hyrja, { backgroundColor: n.primareEZbehte }]}>
          <Teksti lloji="titullIMadh" accessibilityRole="header">{t("inventory.title")}</Teksti>
          <Teksti ngjyra="tekstiDytesor">{t("inventory.hint")}</Teksti>
        </View>
        {ngarkimi === "loading" && <ActivityIndicator color={n.primare} accessibilityLabel={t("inventory.loading")} />}
        {ngarkimi === "error" && (
          <View style={styles.seksioni}>
            <Teksti ngjyra="gabimi" accessibilityRole="alert">{t("inventory.readError")}</Teksti>
            <Butoni titulli={t("common.retry")} onPress={() => {
              setNgarkimi("loading");
              setProva((tani) => tani + 1);
            }} />
          </View>
        )}
        {ngarkimi === "ready" && (
          <>
            {rikuperuar && <Teksti accessibilityRole="alert">{t("inventory.recovered")}</Teksti>}
            <View style={styles.vendet}>
              {vendetEInventarit.map((id) => {
                const aktiv = vendi === id;
                const count = drafti.filter((p) => p.vendi === id).length;
                return (
                  <Pressable key={id} accessibilityRole="button" aria-pressed={aktiv}
                    accessibilityState={{ selected: aktiv }}
                    accessibilityLabel={`${t(`inventory.${id}`)}, ${t("inventory.count", { count })}`}
                    onPress={() => { setVendi(id); setLevizja(null); }}
                    style={({ pressed }) => pressed && styles.shtypur}>
                    <Animated.View style={[styles.vendi, {
                      backgroundColor: aktiv ? n.primareEZbehte : n.siperfaqja,
                      borderColor: aktiv ? n.primareTeksti : n.kufiriIFushes,
                      transitionProperty: ["backgroundColor", "borderColor"],
                      transitionDuration: reduktuar ? 0 : 140,
                    }]}>
                      <Ikona emri={id} ngjyra={aktiv ? "primareTeksti" : "tekstiDytesor"} madhesia={24} />
                      <Teksti lloji="dytesorITheksuar">{t(`inventory.${id}`)}</Teksti>
                      <Teksti lloji="dytesor" ngjyra="tekstiDytesor">{t("inventory.count", { count })}</Teksti>
                    </Animated.View>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.seksioni}>
              <View style={styles.koka}>
                <Teksti lloji="nentitull" accessibilityRole="header">{t("inventory.groceries")}</Teksti>
                <Butoni lloji="tekst" titulli={t(poShton ? "inventory.done" : "inventory.add")}
                  onPress={() => setPoShton((tani) => !tani)} iCaktivizuar={dukeRuajtur} />
              </View>
              {ketu.length === 0 && <Teksti ngjyra="tekstiDytesor">{t("inventory.empty")}</Teksti>}
              {ketu.map((p) => {
                const katalogu = perberesiMeId(p.id);
                const emri = p.emri ?? katalogu?.names[gjuha] ?? p.id;
                return (
                  <View key={p.id} style={[styles.artikulli, { backgroundColor: n.siperfaqja, borderColor: n.kufiri }]}>
                    <View style={styles.koka}>
                      <Teksti lloji="trupiITheksuar" style={styles.emri}>
                        {katalogu?.emoji ? `${katalogu.emoji}  ` : ""}{emri}
                      </Teksti>
                      <Pressable accessibilityRole="button" accessibilityLabel={t("inventory.moveNamed", { name: emri })}
                        accessibilityState={{ expanded: levizja === p.id, disabled: dukeRuajtur }}
                        disabled={dukeRuajtur} onPress={() => setLevizja(levizja === p.id ? null : p.id)} style={styles.veprimi}>
                        <Teksti ngjyra="primareTeksti">{t("inventory.move")}</Teksti>
                      </Pressable>
                      <Pressable accessibilityRole="button" accessibilityLabel={t("inventory.removeNamed", { name: emri })}
                        disabled={dukeRuajtur} onPress={() => { ndrysho((tani) => hiqNgaInventari(tani, p)); setLevizja(null); }}
                        style={styles.veprimi}>
                        <Teksti ngjyra="gabimi">{t("inventory.remove")}</Teksti>
                      </Pressable>
                    </View>
                    {levizja === p.id && (
                      <View style={styles.vendet}>
                        {vendetEInventarit.filter((id) => id !== vendi).map((id) => (
                          <Butoni key={id} lloji="tekst" iCaktivizuar={dukeRuajtur}
                            titulli={t("inventory.moveTo", { location: t(`inventory.${id}`) })}
                            onPress={() => { ndrysho((tani) => zhvendosNeInventar(tani, p, id)); setLevizja(null); }} />
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
            {poShton && <ShtoNeInventar ids={new Set(ketu.map((p) => p.id))}
              saving={dukeRuajtur} reducedMotion={reduktuar} onAdd={shto} />}
            {numri > 0 && <Butoni lloji="rrezik" titulli={t("inventory.clear")} onPress={konfirmoPastrimin}
              iCaktivizuar={dukeRuajtur} />}
          </>
        )}
      </ScrollView>
      {ngarkimi === "ready" && (
        <View style={[styles.fundi, { backgroundColor: n.siperfaqja, borderTopColor: n.kufiri,
          paddingBottom: hapesira.m + (Platform.OS === "ios" ? bottom : 0) }]}>
          <View style={styles.fundiBrenda}>
            <View accessibilityLiveRegion="polite" aria-live="polite">
              <Animated.View key={numri} style={reduktuar ? undefined : {
                animationName: { from: { opacity: 0.75 }, to: { opacity: 1 } }, animationDuration: 140,
              }}>
                <Teksti lloji="dytesorITheksuar" ngjyra="primareTeksti" style={styles.neMes}>{numerimi}</Teksti>
              </Animated.View>
              <Teksti lloji="dytesor" style={styles.neMes} ngjyra={ruajtja === "error" ? "gabimi" : "tekstiDytesor"}>
                {statusi}
              </Teksti>
            </View>
            <Butoni lloji={ndryshuar ? "primar" : "dytesor"} titulli={t(dukeRuajtur ? "inventory.saving" : "inventory.save")}
              onPress={ruaj} iCaktivizuar={!ndryshuar || dukeRuajtur} />
            <Butoni lloji={ndryshuar ? "dytesor" : "primar"} titulli={t("inventory.recipes")} onPress={kerkoReceta}
              iCaktivizuar={ndryshuar || dukeRuajtur || ruajtur.length === 0} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ekrani: { flex: 1 },
  permbajtja: { alignSelf: "center", width: "100%", maxWidth: permasat.gjeresiaMaksimale, padding: hapesira.xl, gap: hapesira.l },
  hyrja: { borderRadius: rrezet.madhe, padding: hapesira.l, gap: hapesira.xs },
  seksioni: { gap: hapesira.s },
  vendet: { flexDirection: "row", flexWrap: "wrap", gap: hapesira.s },
  vendi: { minHeight: permasat.prekjaMinimale, borderRadius: rrezet.mesme, borderWidth: 1, padding: hapesira.m, gap: hapesira.xs },
  shtypur: { opacity: 0.76 },
  koka: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", gap: hapesira.xs },
  artikulli: { borderWidth: 1, borderRadius: rrezet.mesme, paddingHorizontal: hapesira.m },
  emri: { flexGrow: 1, flexShrink: 1 },
  veprimi: { minHeight: permasat.prekjaMinimale, justifyContent: "center", paddingHorizontal: hapesira.s },
  fundi: { borderTopWidth: 1, paddingTop: hapesira.s, paddingHorizontal: hapesira.xl },
  fundiBrenda: { alignSelf: "center", width: "100%", maxWidth: permasat.gjeresiaMaksimale, gap: hapesira.s },
  neMes: { textAlign: "center" },
});
