export type SouthState =
  | "Telangana"
  | "Andhra Pradesh"
  | "Karnataka"
  | "Tamil Nadu"
  | "Kerala";

export type RadioStation = {
  id: string;
  title: string;
  place: string;
  language: string;
  state: SouthState;
  gardenPath: string;
  /** Soft accent for card art */
  tone: "teal" | "amber" | "rose" | "indigo" | "emerald" | "sky";
};

/** South India–first curated picks via Radio Garden (free live streams). */
export const SOUTH_RADIO_PICKS: RadioStation[] = [
  // ── Telangana / Hyderabad ──
  {
    id: "DZHE2vnX",
    title: "Teluguone Radio",
    place: "Hyderabad",
    language: "Telugu",
    state: "Telangana",
    gardenPath: "/listen/teluguone/DZHE2vnX",
    tone: "teal",
  },
  {
    id: "l1iIOlkw",
    title: "Nee Swaram",
    place: "Hyderabad",
    language: "Telugu",
    state: "Telangana",
    gardenPath: "/listen/nee-swaram/l1iIOlkw",
    tone: "amber",
  },
  {
    id: "YpzoU4SG",
    title: "TORi",
    place: "Hyderabad",
    language: "Telugu",
    state: "Telangana",
    gardenPath: "/listen/to-ri/YpzoU4SG",
    tone: "rose",
  },
  {
    id: "W90AG1Qi",
    title: "Ravist Radio",
    place: "Hyderabad",
    language: "Telugu",
    state: "Telangana",
    gardenPath: "/listen/ravist-radio/W90AG1Qi",
    tone: "indigo",
  },
  {
    id: "Pt5AFuOe",
    title: "Telugu Christian Radio",
    place: "Hyderabad",
    language: "Telugu",
    state: "Telangana",
    gardenPath: "/listen/telugu-christian-radio/Pt5AFuOe",
    tone: "sky",
  },

  // ── Andhra Pradesh ──
  {
    id: "Xansy3UD",
    title: "Telugu Bible Radio",
    place: "Vijayawada",
    language: "Telugu",
    state: "Andhra Pradesh",
    gardenPath: "/listen/telugu-bible-radio/Xansy3UD",
    tone: "emerald",
  },
  {
    id: "CrT768r6",
    title: "Radio Sai Telugu",
    place: "Puttaparthi",
    language: "Telugu",
    state: "Andhra Pradesh",
    gardenPath: "/listen/radio-sai-telugu-stream/CrT768r6",
    tone: "amber",
  },
  {
    id: "onAnUom1",
    title: "Radio Ala 90.8 FM",
    place: "Kakinada",
    language: "Telugu",
    state: "Andhra Pradesh",
    gardenPath: "/listen/radio-ala-90-8-fm/onAnUom1",
    tone: "teal",
  },
  {
    id: "KwTATTnm",
    title: "Radio Sai Asia",
    place: "Puttaparthi",
    language: "English",
    state: "Andhra Pradesh",
    gardenPath: "/listen/radio-sai-asia-stream/KwTATTnm",
    tone: "sky",
  },
  {
    id: "Su0dQZV7",
    title: "Radio Sai Bhajan",
    place: "Puttaparthi",
    language: "Devotional",
    state: "Andhra Pradesh",
    gardenPath: "/listen/radio-sai-bhajan-stream/Su0dQZV7",
    tone: "rose",
  },
  {
    id: "noBquprn",
    title: "Radio Sai",
    place: "Puttaparthi",
    language: "Devotional",
    state: "Andhra Pradesh",
    gardenPath: "/listen/radio-sai/noBquprn",
    tone: "indigo",
  },
  // ── Karnataka ──
  {
    id: "HdrisqPD",
    title: "Madhur Tarang",
    place: "Bengaluru",
    language: "Kannada",
    state: "Karnataka",
    gardenPath: "/listen/madhur-tarang/HdrisqPD",
    tone: "rose",
  },
  {
    id: "S91d2Yxj",
    title: "V V Radio",
    place: "Bengaluru",
    language: "Kannada",
    state: "Karnataka",
    gardenPath: "/listen/v-v-radio/S91d2Yxj",
    tone: "indigo",
  },
  {
    id: "cFIsz00A",
    title: "Sakkath Radio",
    place: "Bengaluru",
    language: "Kannada",
    state: "Karnataka",
    gardenPath: "/listen/sakkath-radio/cFIsz00A",
    tone: "teal",
  },
  {
    id: "cFqc2Jb3",
    title: "Radio Retro Bollywood",
    place: "Bengaluru",
    language: "Hindi",
    state: "Karnataka",
    gardenPath: "/listen/retro-bollywood/cFqc2Jb3",
    tone: "amber",
  },
  {
    id: "nBANPCQH",
    title: "Satyatmavani Radio",
    place: "Bengaluru",
    language: "Kannada",
    state: "Karnataka",
    gardenPath: "/listen/satyatmavani-radio/nBANPCQH",
    tone: "sky",
  },
  {
    id: "G2USMtbY",
    title: "Radio Sarang 107.8",
    place: "Mangaluru",
    language: "Kannada",
    state: "Karnataka",
    gardenPath: "/listen/radio-sarang-107-8-fm/G2USMtbY",
    tone: "emerald",
  },
  {
    id: "wnpDPXNr",
    title: "Radio Daijiworld",
    place: "Mangaluru",
    language: "Konkani",
    state: "Karnataka",
    gardenPath: "/listen/radio-daijiworld/wnpDPXNr",
    tone: "rose",
  },
  {
    id: "pMyJVN6D",
    title: "NammRadio India",
    place: "Bengaluru",
    language: "Kannada",
    state: "Karnataka",
    gardenPath: "/listen/nammradio-india/pMyJVN6D",
    tone: "teal",
  },
  {
    id: "qCyjbUl4",
    title: "Amchi Konkani",
    place: "Bengaluru",
    language: "Konkani",
    state: "Karnataka",
    gardenPath: "/listen/amchi-konkani/qCyjbUl4",
    tone: "amber",
  },
  {
    id: "wrcPZTQS",
    title: "Shaiva Lahari",
    place: "Bengaluru",
    language: "Devotional",
    state: "Karnataka",
    gardenPath: "/listen/shaiva-lahari/wrcPZTQS",
    tone: "indigo",
  },
  // ── Tamil Nadu ──
  {
    id: "zUirBveg",
    title: "Hand of Jesus — Telugu",
    place: "Coonoor",
    language: "Telugu",
    state: "Tamil Nadu",
    gardenPath: "/listen/hand-of-jesus-telugu/zUirBveg",
    tone: "sky",
  },
  {
    id: "Qv8Be42P",
    title: "Hand of Jesus — Kannada",
    place: "Coonoor",
    language: "Kannada",
    state: "Tamil Nadu",
    gardenPath: "/listen/hand-of-jesus-kannada/Qv8Be42P",
    tone: "indigo",
  },
  {
    id: "HG76dNWM",
    title: "Global FM 92.3",
    place: "Chennai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/global-fm-92-3/HG76dNWM",
    tone: "teal",
  },
  {
    id: "KU2tm5-5",
    title: "Naan FM",
    place: "Chennai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/naan-fm/KU2tm5-5",
    tone: "amber",
  },
  {
    id: "S98zuDRF",
    title: "Radio Beat",
    place: "Chennai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/radio-beat/S98zuDRF",
    tone: "rose",
  },
  {
    id: "eQxXNbKV",
    title: "Inbam FM",
    place: "Chennai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/inbam-fm-radio/eQxXNbKV",
    tone: "indigo",
  },
  {
    id: "HcBnH721",
    title: "Vaanmalar FM",
    place: "Chennai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/vaanmalarfm/HcBnH721",
    tone: "sky",
  },
  {
    id: "gNU2dPDN",
    title: "M.O.P. CRS 107.8",
    place: "Chennai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/m-o-p-crs-107-8-fm/gNU2dPDN",
    tone: "emerald",
  },
  {
    id: "JQ8Lxlag",
    title: "Tamil Comedy Radio",
    place: "Chennai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/tamil-comedy-radio/JQ8Lxlag",
    tone: "amber",
  },
  {
    id: "JbYDjgvX",
    title: "Comforter Radio",
    place: "Chennai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/comforter-radio/JbYDjgvX",
    tone: "sky",
  },
  {
    id: "qI-zc6oV",
    title: "Divine FM India",
    place: "Chennai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/divine-fm-india/qI-zc6oV",
    tone: "emerald",
  },
  {
    id: "vq8JzCdm",
    title: "Covai FM 95.5",
    place: "Coimbatore",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/covai-fm-95-5/vq8JzCdm",
    tone: "teal",
  },
  {
    id: "XPdxsxcL",
    title: "Wisdom Radio",
    place: "Coimbatore",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/wisdom-radio/XPdxsxcL",
    tone: "indigo",
  },
  {
    id: "_Yfwkk0Y",
    title: "Madha FM",
    place: "Madurai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/madhafm/_Yfwkk0Y",
    tone: "rose",
  },
  {
    id: "fsS3gdON",
    title: "Aaruthal FM",
    place: "Madurai",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/aaruthal-fm/fsS3gdON",
    tone: "sky",
  },
  {
    id: "54n23nCZ",
    title: "Kumbakonam Tamil Radio",
    place: "Kumbakonam",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/kumbakonam-tamil-radio/54n23nCZ",
    tone: "emerald",
  },
  {
    id: "2FjGOQjR",
    title: "Tamil Radio",
    place: "Thiruvarur",
    language: "Tamil",
    state: "Tamil Nadu",
    gardenPath: "/listen/tamil-radio/2FjGOQjR",
    tone: "teal",
  },

  // ── Kerala ──
  {
    id: "sEXX_p5K",
    title: "Radio Malayalam",
    place: "Thiruvananthapuram",
    language: "Malayalam",
    state: "Kerala",
    gardenPath: "/listen/radio-malayalam/sEXX_p5K",
    tone: "emerald",
  },
  {
    id: "cxlNBwT7",
    title: "Luminous Radio Malayalam",
    place: "Thiruvananthapuram",
    language: "Malayalam",
    state: "Kerala",
    gardenPath: "/listen/luminous-radio-malayalam/cxlNBwT7",
    tone: "teal",
  },
  {
    id: "trcMuSw0",
    title: "Luminous Radio Live",
    place: "Thiruvananthapuram",
    language: "Malayalam",
    state: "Kerala",
    gardenPath: "/listen/luminous-radio-live/trcMuSw0",
    tone: "amber",
  },
  {
    id: "iMWJLPKD",
    title: "Aural Oldies",
    place: "Thiruvananthapuram",
    language: "Malayalam",
    state: "Kerala",
    gardenPath: "/listen/aural-oldies/iMWJLPKD",
    tone: "rose",
  },
  {
    id: "4P48Z1aG",
    title: "Green Radio",
    place: "Kochi",
    language: "Malayalam",
    state: "Kerala",
    gardenPath: "/listen/green-radio/4P48Z1aG",
    tone: "emerald",
  },
  {
    id: "-KAIAb-H",
    title: "Aural West",
    place: "Kochi",
    language: "Malayalam",
    state: "Kerala",
    gardenPath: "/listen/aural-west/-KAIAb-H",
    tone: "indigo",
  },
  {
    id: "UWKKtPJn",
    title: "Aural Radio",
    place: "Thrissur",
    language: "Malayalam",
    state: "Kerala",
    gardenPath: "/listen/aural-radio/UWKKtPJn",
    tone: "sky",
  },
  {
    id: "416i1Iwf",
    title: "My Radio 90 FM",
    place: "Thrissur",
    language: "Malayalam",
    state: "Kerala",
    gardenPath: "/listen/my-radio-90-fm/416i1Iwf",
    tone: "teal",
  },
  {
    id: "oNByivZq",
    title: "Malayalam English Christian",
    place: "Pathanamthitta",
    language: "Malayalam",
    state: "Kerala",
    gardenPath: "/listen/malayalam-english-christian-radio/oNByivZq",
    tone: "amber",
  },
];

export const SOUTH_STATE_ORDER: SouthState[] = [
  "Telangana",
  "Andhra Pradesh",
  "Karnataka",
  "Tamil Nadu",
  "Kerala",
];

/** City chips — South first. */
export const SOUTH_RADIO_CITIES = [
  { label: "Hyderabad", query: "Hyderabad India", state: "Telangana" },
  { label: "Vijayawada", query: "Vijayawada", state: "Andhra Pradesh" },
  { label: "Kakinada", query: "Kakinada", state: "Andhra Pradesh" },
  { label: "Puttaparthi", query: "Puttaparthi", state: "Andhra Pradesh" },
  { label: "Bengaluru", query: "Bengaluru", state: "Karnataka" },
  { label: "Mangaluru", query: "Mangaluru", state: "Karnataka" },
  { label: "Chennai", query: "Chennai India", state: "Tamil Nadu" },
  { label: "Coimbatore", query: "Coimbatore", state: "Tamil Nadu" },
  { label: "Madurai", query: "Madurai", state: "Tamil Nadu" },
  { label: "Coonoor", query: "Coonoor", state: "Tamil Nadu" },
  { label: "Kochi", query: "Kochi India", state: "Kerala" },
  { label: "Thiruvananthapuram", query: "Thiruvananthapuram", state: "Kerala" },
  { label: "Thrissur", query: "Thrissur", state: "Kerala" },
] as const;

/** @deprecated use SOUTH_RADIO_PICKS */
export const INDIA_RADIO_PICKS = SOUTH_RADIO_PICKS;
/** @deprecated use SOUTH_RADIO_CITIES */
export const INDIA_RADIO_CITIES = SOUTH_RADIO_CITIES;

export function gardenListenUrl(channelId: string) {
  return `https://radio.garden/api/ara/content/listen/${encodeURIComponent(channelId)}/channel.mp3`;
}

export function gardenOpenUrl(path: string) {
  return `https://radio.garden${path.startsWith("/") ? path : `/${path}`}`;
}

export function stationsByState(stations: RadioStation[] = SOUTH_RADIO_PICKS) {
  return SOUTH_STATE_ORDER.map((state) => ({
    state,
    stations: stations.filter((s) => s.state === state),
  })).filter((g) => g.stations.length > 0);
}

export function stationInitials(title: string) {
  const parts = title.replace(/[^a-zA-Z0-9\s]/g, " ").trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return title.slice(0, 2).toUpperCase();
}
