import type { Piece, Profile, ProgramItem, Settings } from "@/lib/data";
import type { OpeningRecord } from "@/lib/opening";
import type { Lang } from "@/lib/messages";

const now = "2026-01-01T00:00:00.000Z";

const noa = "00000000-0000-4000-8000-0000000000a1";
const yonatan = "00000000-0000-4000-8000-0000000000a2";
const maya = "00000000-0000-4000-8000-0000000000a3";
const duo = "00000000-0000-4000-8000-0000000000a4";

const nocturne = "00000000-0000-4000-8000-0000000000b1";
const stairs = "00000000-0000-4000-8000-0000000000b2";
const gavotte = "00000000-0000-4000-8000-0000000000b3";
const folk = "00000000-0000-4000-8000-0000000000b4";
const lullaby = "00000000-0000-4000-8000-0000000000b5";
const dance = "00000000-0000-4000-8000-0000000000b6";
const smallDance = "00000000-0000-4000-8000-0000000000b7";

export type DemoBoard = {
  profiles: Profile[];
  pieces: Piece[];
  items: ProgramItem[];
  opening: OpeningRecord;
  settings: Settings;
};

function person(id: string, name: string, email: string): Profile {
  return { id, display_name: name, email, avatar_url: null, created_at: now };
}

function piece(input: {
  id: string;
  ownerId: string;
  title: string;
  composer: string;
  seconds: number;
  taught?: boolean;
  announcement: string;
}): Piece {
  return {
    id: input.id,
    owner_id: input.ownerId,
    title: input.title,
    composer: input.composer,
    duration_sec: input.seconds,
    announce_sec: 25,
    applause_sec: 20,
    announcement: input.announcement,
    links: [],
    audio_path: null,
    taught_by_alexandra: Boolean(input.taught),
    position: 0,
    created_at: now,
  };
}

function item(id: string, position: number, pieceId: string | null, minutes = 0): ProgramItem {
  return {
    id,
    position,
    kind: pieceId ? "piece" : "break",
    piece_id: pieceId,
    break_minutes: minutes,
    created_at: now,
  };
}

export function buildDemo(lang: Lang): DemoBoard {
  const he = lang === "he";
  const profiles = [
    person(noa, he ? "נועה לוי" : "Noa Levi", "noa@demo.local"),
    person(yonatan, he ? "יונתן אזולאי" : "Yonatan Azulay", "yonatan@demo.local"),
    person(maya, he ? "מאיה שרעבי" : "Maya Sharabi", "maya@demo.local"),
    person(duo, he ? "דנה ואידו" : "Dana and Ido", "duo@demo.local"),
  ];
  const pieces = [
    piece({
      id: nocturne,
      ownerId: noa,
      title: he ? "נוקטורן במי במול, אופוס 9 מס׳ 2" : "Nocturne in E-flat, Op. 9 No. 2",
      composer: he ? "פרדריק שופן" : "Frédéric Chopin",
      seconds: 270,
      announcement: he ? "נועה פותחת ביצירה קלאסית לפסנתר." : "Noa opens with a classical piano work.",
    }),
    piece({
      id: stairs,
      ownerId: noa,
      title: he ? "מדרגות האור" : "Light on the Stairs",
      composer: he ? "נועה לוי" : "Noa Levi",
      seconds: 190,
      taught: true,
      announcement: he ? "יצירה מקורית שנועה למדה אצל אלכסנדרה." : "An original piece Noa learned with Alexandra.",
    }),
    piece({
      id: gavotte,
      ownerId: yonatan,
      title: he ? "גאבוט מתוך פרטיטה מס׳ 3" : "Gavotte from Partita No. 3",
      composer: he ? "יוהאן סבסטיאן באך" : "Johann Sebastian Bach",
      seconds: 220,
      announcement: he ? "יונתן מנגן יצירה קלאסית לכינור." : "Yonatan plays a classical work for violin.",
    }),
    piece({
      id: folk,
      ownerId: yonatan,
      title: he ? "ערב של שושנים" : "Evening of Roses",
      composer: he ? "שיר עם" : "Folk song",
      seconds: 240,
      announcement: he ? "שיר, בעיבוד לכינור." : "A song, arranged for violin.",
    }),
    piece({
      id: lullaby,
      ownerId: maya,
      title: he ? "שיר ערש קטן" : "A Small Lullaby",
      composer: he ? "מאיה שרעבי" : "Maya Sharabi",
      seconds: 200,
      announcement: he ? "שיר מקורי בקולה של מאיה." : "An original song in Maya's voice.",
    }),
    piece({
      id: dance,
      ownerId: duo,
      title: he ? "מחול הונגרי מס׳ 5" : "Hungarian Dance No. 5",
      composer: he ? "יוהנס ברהמס" : "Johannes Brahms",
      seconds: 180,
      announcement: he ? "דואט ליצירה קלאסית מוכרת." : "A duo for a familiar classical work.",
    }),
    piece({
      id: smallDance,
      ownerId: duo,
      title: he ? "ריקוד קטן לאלכסנדרה" : "A Small Dance for Alexandra",
      composer: he ? "דנה ואידו" : "Dana and Ido",
      seconds: 160,
      taught: true,
      announcement: he ? "יצירה מקורית שנבנתה ממה שלמדו אצל אלכסנדרה." : "An original piece built from what they learned with Alexandra.",
    }),
  ];
  const items = [
    item("00000000-0000-4000-8000-0000000000c1", 0, nocturne),
    item("00000000-0000-4000-8000-0000000000c2", 1, lullaby),
    item("00000000-0000-4000-8000-0000000000c3", 2, null, 15),
    item("00000000-0000-4000-8000-0000000000c4", 3, gavotte),
    item("00000000-0000-4000-8000-0000000000c5", 4, dance),
    item("00000000-0000-4000-8000-0000000000c6", 5, stairs),
    item("00000000-0000-4000-8000-0000000000c7", 6, smallDance),
  ];
  const opening: OpeningRecord = {
    text: he
      ? "ערב טוב. נתכנסנו לערב לזכרה של אלכסנדרה. נשמע יצירות קלאסיות, שירים, ויצירות שנולדו אצלה."
      : "Good evening. We are gathered in memory of Alexandra. You will hear classical works, songs, and pieces that began with her.",
    phase: "final",
    visible: true,
    multiEdit: false,
    authorId: "",
  };
  const settings: Settings = {
    id: 1,
    start_time: "19:00",
    opening_sec: 180,
    changeover_sec: 25,
    opening_announcement: opening.text,
  };
  return { profiles, pieces, items, opening, settings };
}

function joinList(parts: string[], he: boolean): string {
  if (parts.length <= 1) return parts[0] ?? "";
  const last = parts[parts.length - 1] ?? "";
  const head = parts.slice(0, -1).join(", ");
  return he ? `${head}, ו${last}` : `${head}, and ${last}`;
}

function workPhrase(work: Piece, ownerName: string, he: boolean): string {
  if (work.composer === "Folk song" || work.composer === "שיר עם") {
    return he ? `${work.title}, שיר עם` : `${work.title}, a folk song`;
  }
  const taught = work.taught_by_alexandra;
  const own = work.composer === ownerName;
  if (he) {
    if (own && taught) return `${work.title}, יצירה מקורית ממה שלמדו אצל אלכסנדרה`;
    if (own) return `${work.title}, יצירה מקורית`;
    if (taught) return `${work.title} של ${work.composer}, ממה שלמדו אצל אלכסנדרה`;
    return `${work.title} של ${work.composer}`;
  }
  if (own && taught) return `${work.title}, an original piece learned with Alexandra`;
  if (own) return `${work.title}, an original piece`;
  if (taught) return `${work.title} by ${work.composer}, learned with Alexandra`;
  return `${work.title} by ${work.composer}`;
}

function minutesPhrase(minutes: number, he: boolean): string {
  if (minutes === 15) return he ? "הפסקה של רבע שעה" : "a fifteen-minute break";
  return he ? `הפסקה של ${minutes} דקות` : `a break of ${minutes} minutes`;
}

export function describeDemo(board: DemoBoard, lang: Lang): string {
  const he = lang === "he";
  const names = new Map(board.profiles.map((profile) => [profile.id, profile.display_name ?? ""]));
  const people = board.profiles.map((profile) => {
    const name = profile.display_name ?? "";
    const works = board.pieces.filter((work) => work.owner_id === profile.id);
    const list = joinList(works.map((work) => workPhrase(work, name, he)), he);
    return `${name}: ${list}.`;
  });
  const placed = new Set<string>();
  const steps = board.items.map((entry) => {
    if (entry.kind === "break" || !entry.piece_id) return minutesPhrase(entry.break_minutes, he);
    placed.add(entry.piece_id);
    const work = board.pieces.find((item) => item.id === entry.piece_id);
    if (!work) return "";
    const who = names.get(work.owner_id) ?? "";
    return he ? `${work.title} של ${who}` : `${work.title} by ${who}`;
  }).filter(Boolean);
  const waiting = board.pieces.filter((work) => !placed.has(work.id));
  const waitingText = waiting.length
    ? he
      ? ` ${joinList(waiting.map((work) => `${work.title} של ${names.get(work.owner_id) ?? ""}`), he)} עדיין מחוץ לתוכנית, ואפשר להעביר עם החץ.`
      : ` ${joinList(waiting.map((work) => `${work.title} by ${names.get(work.owner_id) ?? ""}`), he)} ${waiting.length === 1 ? "is" : "are"} still outside the program, and can be sent in with the arrow.`
    : "";
  const intro = he
    ? "זו דוגמה לקונצרט לזכר אלכסנדרה."
    : "This demo is a concert in memory of Alexandra.";
  const order = he
    ? `התוכנית מסודרת כך: ${joinList(steps, he)}.`
    : `The program is arranged like this: ${joinList(steps, he)}.`;
  const play = he
    ? "אפשר גם להזיז יצירות למעלה ולמטה, או להוסיף הפסקה. בדוגמה המשחק נשאר על המסך ולא נשמר."
    : "You can also move pieces up or down, or add a break. In the demo, playing stays on this screen and is not saved.";
  return `${intro} ${people.join(" ")} ${order}${waitingText} ${play}`;
}
