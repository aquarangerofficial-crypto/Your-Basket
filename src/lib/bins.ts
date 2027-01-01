/** The Bins: fixed, so sorting never invents new ones. Slugs are stored on items; don't rename them. */
export const GROUPS = { photos: "Photos", life: "Life admin", ideas: "Ideas & reference" } as const;
export type Group = keyof typeof GROUPS;

interface BinInfo {
  label: string;
  group: Group;
  color: string;
  /** What one and several of these are called in a sentence. */
  one: string;
  many: string;
  /** Tells Claude what belongs here. */
  guide: string;
  /** Shown while the Bin is empty. */
  empty: string;
  /** 24x24 line icon. */
  icon: string;
}

export const BINS = {
  selfies: { label: "Selfies", group: "photos", color: "#f7c6d4", one: "selfie", many: "selfies", guide: "a person, or two or three, who took the picture of themselves: arm's length, close front-camera framing, or a mirror. Faces may be cropped out. More people, or a family, go elsewhere", empty: "Pictures you take of yourself will land here.", icon: "M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM12 12a2 2 0 100-4 2 2 0 000 4zM9.5 17c.5-2 4.5-2 5 0" },
  portraits: { label: "Portraits", group: "photos", color: "#f3d3b8", one: "portrait", many: "portraits", guide: "one person photographed by someone else, posed or candid, including a baby or child", empty: "Photos of one person, taken by someone else, go here.", icon: "M12 11a4 4 0 100-8 4 4 0 000 8zM4 21c0-5 4-7 8-7s8 2 8 7" },
  "group-photos": { label: "Group Photos", group: "photos", color: "#c9d6f0", one: "group photo", many: "group photos", guide: "several people together: teams, classes, choirs, crowds posing, people whose relationship isn't clear", empty: "Everyone squeezed into one picture? It goes here.", icon: "M9 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20c0-4 3-6 7-6s7 2 7 6M16 3.500a3.5 3.5 0 010 6.500M18 14c3 1 4 3 4 6" },
  "family-photos": { label: "Family Photos", group: "photos", color: "#f6d1a8", one: "family photo", many: "family photos", guide: "clearly a family scene, such as parents with a baby or several generations together", empty: "Family moments will be kept together here.", icon: "M3 11l9-8 9 8v10H3zM12 18l-3-3a2 2 0 013-2.5 2 2 0 013 2.500z" },
  friends: { label: "Friends", group: "photos", color: "#f4bcb5", one: "photo with friends", many: "photos with friends", guide: "a few people informally enjoying time together, clearly social: hugging, out together, at a table", empty: "Good times with friends collect here.", icon: "M12 20C5 15 3 12 3 8.500A4.5 4.5 0 0112 7a4.5 4.5 0 019 1.500C21 12 19 15 12 20z" },
  pets: { label: "Pets", group: "photos", color: "#e3cfae", one: "pet photo", many: "pet photos", guide: "a cat, dog or other domestic animal as the subject, even small in the frame", empty: "Every paw, tail and whisker goes here.", icon: "M6.5 12a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.600zM17.5 12a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.600zM9.8 7.500a1.7 1.7 0 100-3.4 1.7 1.7 0 000 3.400zM14.2 7.500a1.7 1.7 0 100-3.4 1.7 1.7 0 000 3.400zM12 12c-3 0-5 3-5 5s2 3 5 2c3 1 5 0 5-2s-2-5-5-5z" },
  food: { label: "Food & Drinks", group: "photos", color: "#f6d977", one: "food photo", many: "food photos", guide: "a photo of a meal, snack, dessert or drink. A birthday cake with candles goes to celebrations", empty: "Meals worth photographing end up here.", icon: "M7 3v18M4 3v5a3 3 0 006 0V3M17 21V3c-2 1-3 4-3 9h3" },
  travel: { label: "Travel & Places", group: "photos", color: "#b5dbd8", one: "travel photo", many: "travel photos", guide: "landmarks, cities, buildings, monuments, fountains, streets, tourist spots, and details of a place such as its tiles or ceilings", empty: "Places you've been will gather here.", icon: "M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11zM12 12.500a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" },
  nature: { label: "Nature", group: "photos", color: "#bcd3ad", one: "nature photo", many: "nature photos", guide: "landscapes, beaches, mountains, sky, plants, flowers, wild animals, outdoor activities where the scenery leads", empty: "Skies, trees and seasides go here.", icon: "M5 19C4 9 10 4 20 4c0 10-5 16-13 14M5 21c1-5 4-8 9-11" },
  celebrations: { label: "Celebrations", group: "photos", color: "#eac3e8", one: "celebration photo", many: "celebration photos", guide: "weddings, birthdays (including just the cake), parties, graduations, concerts, sports matches and other occasions as they happen", empty: "Birthdays, weddings and big days go here.", icon: "M4 21v-8h16v8zM4 17c3 2 5-1 8 0s5 1 8 0M12 13V9M12 5.500V6" },
  things: { label: "Things & Vehicles", group: "photos", color: "#cfd3d8", one: "photo of a thing", many: "photos of things", guide: "a photo whose subject is an object: a car, bike, gadget, tool, toy or belonging, not something being shopped for", empty: "Cars, gadgets and other objects go here.", icon: "M4 16v-4l2-5h12l2 5v4zM4 12h16M7 19v-3M17 19v-3" },
  screenshots: { label: "Screenshots", group: "photos", color: "#cdd0f2", one: "screenshot", many: "screenshots", guide: "a captured phone or computer screen that no more specific Bin fits: chats, settings, social posts, maps, games", empty: "Screenshots without a better home wait here.", icon: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9h6v6H9z" },
  "photo-documents": { label: "Documents in Photos", group: "photos", color: "#dfd4c2", one: "photographed page", many: "photographed pages", guide: "a photo or scan of paper that no more specific Bin fits: letters, handwriting, signs, whiteboards, forms", empty: "Photographed pages and letters go here.", icon: "M4 7h3l2-3h6l2 3h3v13H4zM9 12h6M9 16h4" },
  "other-photos": { label: "Other Photos", group: "photos", color: "#e6dfd3", one: "photo", many: "photos", guide: "LAST RESORT: the picture is blank, unreadable or abstract with no identifiable subject or place", empty: "Nothing here, which is good: everything found a proper home.", icon: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4" },

  receipts: { label: "Receipts", group: "life", color: "#c9e0f0", one: "receipt", many: "receipts", guide: "proof of something already paid, on paper or on screen, in a shop, restaurant or app", empty: "Receipts will be tucked away here, totals and all.", icon: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" },
  bills: { label: "Bills & Payments", group: "life", color: "#bcd0e8", one: "bill", many: "bills", guide: "invoices and bills to pay, bank transfers, statements, rent, subscriptions, taxes, fines", empty: "Bills and payments will line up here.", icon: "M3 6h18v12H3zM3 10h18M7 15h3" },
  orders: { label: "Orders & Deliveries", group: "life", color: "#e9c9a3", one: "order", many: "orders", guide: "online purchases, order confirmations, shipping and tracking", empty: "Order confirmations and tracking go here.", icon: "M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9" },
  "travel-bookings": { label: "Travel Bookings", group: "life", color: "#a9d3ea", one: "booking", many: "bookings", guide: "flights, trains, buses, hotels, car hire, boarding passes, itineraries, tickets for transport", empty: "Flights, trains and hotels will wait here.", icon: "M4 8h16v12H4zM9 8V4h6v4M8 8v12M16 8v12" },
  events: { label: "Events & Tickets", group: "life", color: "#f0b3ac", one: "ticket", many: "tickets", guide: "tickets, invitations, posters and details for concerts, shows, matches and other events", empty: "Tickets and invitations go here.", icon: "M3 7h18v3a2 2 0 000 4v3H3v-3a2 2 0 000-4zM14 7v10" },
  appointments: { label: "Appointments", group: "life", color: "#c5e3d0", one: "appointment", many: "appointments", guide: "a set time with a doctor, dentist, salon, office or meeting", empty: "Doctor, dentist, haircut: times go here.", icon: "M4 6h16v15H4zM4 11h16M8 3v5M16 3v5" },
  todos: { label: "To-Dos & Reminders", group: "life", color: "#fbe59c", one: "to-do", many: "to-dos", guide: "checklists, tasks, grocery lists, things to remember to do", empty: "Lists and reminders go here.", icon: "M4 4h16v16H4zM8 12l3 3 5-6" },
  "important-documents": { label: "Important Documents", group: "life", color: "#d5cbe8", one: "document", many: "documents", guide: "IDs, passports, contracts, insurance, certificates, medical, legal and school papers, passwords and account details", empty: "IDs, contracts and certificates stay safe here.", icon: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM9 12l2 2 4-4" },

  recipes: { label: "Recipes", group: "ideas", color: "#f8cf8e", one: "recipe", many: "recipes", guide: "ingredients or cooking steps, in any form", empty: "Recipes you save will simmer here.", icon: "M5 10h14v7a3 3 0 01-3 3H8a3 3 0 01-3-3zM2 12h3M19 12h3M9 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4" },
  gifts: { label: "Gift Ideas", group: "ideas", color: "#f4c6d7", one: "gift idea", many: "gift ideas", guide: "something saved for someone else, or a wish list", empty: "Ideas for presents hide here.", icon: "M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7c-5 0-5-5-2-4 1 0 2 2 2 4 0-2 1-4 2-4 3-1 3 4-2 4" },
  shopping: { label: "Shopping Ideas", group: "ideas", color: "#b9e0d6", one: "shopping idea", many: "shopping ideas", guide: "a product to maybe buy: shop pages, price tags, product photos, clothes", empty: "Things you might buy go here.", icon: "M5 8h14l1 13H4zM9 11V7a3 3 0 016 0v4" },
  inspiration: { label: "Inspiration", group: "ideas", color: "#fbd9a0", one: "bit of inspiration", many: "bits of inspiration", guide: "art, paintings, design, interiors and rooms, outfits, hair, quotes, decorative graphics", empty: "Art, rooms, outfits and sparks of ideas go here.", icon: "M9 18h6M10 21h4M8 15a6 6 0 118 0c-1 1-1 2-1 3H9c0-1 0-2-1-3z" },
  notes: { label: "Notes", group: "ideas", color: "#fbe9a8", one: "note", many: "notes", guide: "personal thoughts and jottings that aren't a task list", empty: "Your own words go here.", icon: "M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" },
  "work-study": { label: "Work & Study", group: "ideas", color: "#c3cfe3", one: "work or study item", many: "work and study items", guide: "slides, spreadsheets, code, lecture notes, homework, reports, job matters", empty: "Slides, reports and homework go here.", icon: "M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v6" },
  articles: { label: "Articles & Links", group: "ideas", color: "#cfe0b8", one: "link", many: "links", guide: "articles, posts, videos and web pages to read or watch later, when no more specific Bin fits", empty: "Things to read later go here.", icon: "M6 3h12v18l-6-5-6 5z" },
  reference: { label: "Reference", group: "ideas", color: "#d8d2c4", one: "reference", many: "references", guide: "facts to look up again: instructions, maps, manuals, charts, opening hours, contacts, Wi-Fi details", empty: "Handy facts and how-tos go here.", icon: "M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14" },
  "everything-else": { label: "Everything Else", group: "ideas", color: "#e6dfd3", one: "thing", many: "things", guide: "LAST RESORT for files, links and notes that fit nothing above", empty: "Nothing here, which is good: everything found a proper home.", icon: "M6 12v.01M12 12v.01M18 12v.01" },
} as const satisfies Record<string, BinInfo>;

export type Bin = keyof typeof BINS;
export const BIN_SLUGS = Object.keys(BINS) as Bin[];
export const isBin = (v: unknown): v is Bin => typeof v === "string" && Object.hasOwn(BINS, v);
export const binsIn = (group: Group) => BIN_SLUGS.filter((b) => BINS[b].group === group);
export const isLastResort = (b: Bin) => b === "other-photos" || b === "everything-else";

/** Kinds of picture Claude tells apart, and the Bin each one suggests. */
export const PHOTO_TYPES = {
  Selfie: "selfies", Portrait: "portraits", "Group Photo": "group-photos", "Family Photo": "family-photos", Friends: "friends",
  Pet: "pets", "Food & Drinks": "food", Travel: "travel", Landmark: "travel", Nature: "nature", Landscape: "nature",
  "Outdoor Activity": "nature", Event: "celebrations", Celebration: "celebrations", Wedding: "celebrations", Birthday: "celebrations",
  Screenshot: "screenshots", Document: "photo-documents", Product: "shopping", Shopping: "shopping", "Home & Interior": "inspiration",
  "Outfit & Fashion": "inspiration", Vehicle: "things", Object: "things", Artwork: "inspiration", Other: "other-photos",
} as const satisfies Record<string, Bin>;
export type PhotoType = keyof typeof PHOTO_TYPES;
export const isPhotoType = (v: unknown): v is PhotoType => typeof v === "string" && Object.hasOwn(PHOTO_TYPES, v);

const squash = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
const BY_NAME = new Map(BIN_SLUGS.flatMap((b) => [[squash(b), b], [squash(BINS[b].label), b], [squash(BINS[b].one), b]]));
/** Accepts the label or a near spelling of a slug. */
export const toBin = (v: unknown): Bin | null => (isBin(v) ? v : typeof v === "string" ? (BY_NAME.get(squash(v)) ?? null) : null);

/** Categories from before Bins existed. */
const OLD: Record<string, Bin> = {
  recipe: "recipes", receipt: "receipts", ticket: "events", event: "events", article: "articles", place: "travel",
  product: "shopping", message: "screenshots", document: "important-documents", idea: "inspiration",
};
export function readBin(stored: unknown, kind: string): Bin {
  if (isBin(stored)) return stored;
  const old = typeof stored === "string" && Object.hasOwn(OLD, stored) ? OLD[stored] : undefined;
  return old ?? (kind === "photo" ? "other-photos" : kind === "screenshot" ? "screenshots" : kind === "note" ? "notes" : kind === "link" ? "articles" : "everything-else");
}
