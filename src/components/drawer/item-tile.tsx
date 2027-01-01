import { assetUrl } from "../../lib/api";
import { isShowable } from "../../lib/files";
import { BINS } from "../../lib/bins";
import { isGuess, type Item } from "../../lib/item";
import { Icon } from "./icons";

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "Link"; } };

export function pictureOf(item: Item): string | null {
  const id = item.thumbId ?? (isShowable(item.contentType) ? item.assetId : null);
  return id && assetUrl(id);
}

export function ItemTile({ item, onOpen }: { item: Item; onOpen: () => void }) {
  const picture = pictureOf(item);
  const bin = BINS[item.category];
  const words = item.kind === "link" && item.url ? host(item.url)
    : item.kind === "note" ? item.note
    : (item.fileName?.split(".").pop() ?? "file").toUpperCase();
  return (
    <li>
      <button type="button" className="tile" onClick={onOpen}>
        <span className="cover" data-kind={item.kind} data-private={item.isPrivate || undefined} style={{ background: item.status === "organized" ? bin.color : "#e6dfd3" }}>
          {item.isPrivate ? <Icon name="lock" size={30} />
            : picture ? <img src={picture} alt="" loading="lazy" />
            : <span className="words">{words}</span>}
        </span>
        <b>{item.title}</b>
        <small>{item.status === "processing" ? "Sorting…" : item.status === "failed" ? item.failure === "limit" ? "Waiting for next month" : "Saved, not sorted yet" : isGuess(item) ? `${bin.label}, I think` : bin.label}</small>
      </button>
    </li>
  );
}
