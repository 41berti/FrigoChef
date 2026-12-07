import AsyncStorage from "@react-native-async-storage/async-storage";

import { lexoInventarin, type RreshtInventari } from "@/data/inventari";
import { krijoRuajtjen } from "@/data/preferencat";

const celesi = "frigochef.inventory.v1";
const shkruaj = krijoRuajtjen<{ version: 1; entries: readonly RreshtInventari[] }>(
  (teksti) => AsyncStorage.setItem(celesi, teksti),
);
let shkrimiIFundit = Promise.resolve();

export async function merrInventarin() {
  await shkrimiIFundit;
  return lexoInventarin(await AsyncStorage.getItem(celesi));
}

export function ruajInventarin(rreshtat: readonly RreshtInventari[]) {
  // Snapshot the rows before adding the write to the queue.
  const shkrimi = shkruaj({ version: 1, entries: rreshtat.map((p) => ({ ...p })) });
  shkrimiIFundit = shkrimi.catch(() => {});
  return shkrimi;
}
