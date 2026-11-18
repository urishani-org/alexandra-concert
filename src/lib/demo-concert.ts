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

export function describeDemo(lang: Lang): string {
  if (lang === "he") {
    return "זו דוגמה לקונצרט לזכר אלכסנדרה. בצדדים רשימות של כמה אנשים פיקטיביים. בכל רשימה כמה יצירות: חלקן קלאסיות, חלקן עצמאיות, וחלקן נלמדו אצל אלכסנדרה. היצירות משולבות בתוך תכנית. מי שבוחן את הדוגמה יכול לשנות את מבנה התכנית: להעביר יצירה עם החץ, להזיז למעלה ולמטה, ולהוסיף הפסקה. אי אפשר לשמור את התכנית, כי זו רק דוגמה.";
  }
  return "This is a demo of the concert in memory of Alexandra. On the sides are lists for several (fictitious) people. Each list has several pieces: some classical, some original, and some learned with Alexandra. The pieces are arranged together in a program. Someone examining the demo can play with the shape of the program: send a piece in with the arrow, move pieces up and down, and add a break. The program cannot be saved, because this is only a demo.";
}
