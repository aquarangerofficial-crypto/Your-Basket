import type { ItemKind } from "./item";

/** A first guess from the name and type. Claude corrects it once it has looked. */
export function guessKind(file: { name: string; type: string }): ItemKind {
  if (!file.type.startsWith("image/")) return "file";
  return /screen ?-?_?shot|screen_?recording|captura|bildschirmfoto/i.test(file.name) ? "screenshot" : "photo";
}
