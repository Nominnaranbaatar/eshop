/**
 * Seed catalog. Prices approved by the owner on 2026-12-18 (integer MNT, VAT included).
 * Texts are placeholder copy written for this project (no content copied from the reference repo).
 */

export type SeedCategory = { slug: string; name: string; description: string };

export type SeedVariant = {
  color: string | null;
  size: string | null;
  /** Explicit stock; undefined → generated deterministically. */
  stock?: number;
};

export type SeedProduct = {
  slug: string;
  name: string;
  category: string;
  priceMnt: number;
  compareAtMnt?: number;
  description: string;
  highlights: string[];
  tags: string[];
  specs: [string, string][];
  colors: { name: string; hex: string }[];
  sizes?: string[];
  /** Override per color+size stock, keyed "Color|Size". */
  stockOverrides?: Record<string, number>;
  imageCount: number;
  /** Real photos in public/images/products/<slug>/1..n.webp; when set they replace the placeholders. */
  photos?: number;
  featured?: boolean;
};

export const SEED_CATEGORIES: SeedCategory[] = [
  { slug: "living", name: "Амьдрах өрөө", description: "Удаан эдлэх тавилга, өдөр тутмын тав тух." },
  { slug: "lighting", name: "Гэрэлтүүлэг", description: "Зөөлөн, дулаан гэрэл өгөх чийдэн, гэрлүүд." },
  { slug: "ceramics", name: "Керамик", description: "Гар урлалын ваар, аяга таваг." },
  { slug: "textiles", name: "Нэхмэл эдлэл", description: "Ноос, маалинган хөнжил, нөмрөг." },
  { slug: "knitwear", name: "Сүлжмэл хувцас", description: "Мерино, кашемир ноосон хувцас." },
  { slug: "accessories", name: "Аксессуар", description: "Арьсан цүнх, малгай, жижиг эдлэл." },
];

const SIZES = ["XS", "S", "M", "L", "XL"];

export const SEED_PRODUCTS: SeedProduct[] = [
  {
    slug: "arc-walnut-side-table",
    name: "Арк хушган хажуугийн ширээ",
    category: "living",
    priceMnt: 690_000,
    description: "Нуман хэлбэртэй хөлтэй, цул хушган модон хажуугийн ширээ. Буйдан, орны хажууд тохиромжтой.",
    highlights: ["Цул хушга мод", "Байгалийн тосон бүрхүүл", "Угсралт шаардлагагүй"],
    tags: ["тавилга", "мод", "бэлэг"],
    specs: [["Хэмжээ", "45 × 45 × 52 см"], ["Материал", "Хушга мод"], ["Жин", "6.5 кг"]],
    colors: [{ name: "Walnut", hex: "#5b3a24" }, { name: "Oak", hex: "#b08a5a" }],
    imageCount: 4,
    photos: 2,
    featured: true,
  },
  {
    slug: "pleated-linen-table-lamp",
    name: "Нугалаастай маалинган ширээний чийдэн",
    category: "lighting",
    priceMnt: 289_000,
    description: "Нугалаастай маалинган бүрхүүл, керамик суурьтай ширээний чийдэн. Дулаан, сарнисан гэрэл өгнө.",
    highlights: ["Маалинган бүрхүүл", "Керамик суурь", "E27 чийдэнгийн цоорхой"],
    tags: ["гэрэл", "маалинга"],
    specs: [["Өндөр", "48 см"], ["Утас", "1.8 м"], ["Чийдэн", "E27, 40W хүртэл"]],
    colors: [{ name: "Natural", hex: "#e7dccb" }, { name: "Sand", hex: "#d2bf9f" }],
    imageCount: 3,
    photos: 1,
    featured: true,
  },
  {
    slug: "dune-stoneware-vase",
    name: "Дюн чулуун шавар ваар",
    category: "ceramics",
    priceMnt: 129_000,
    description: "Элсэн манхны өнгө, бүдүүлэг гадаргатай гар урлалын чулуун шавар ваар.",
    highlights: ["Гар урлал", "Ус нэвтрүүлэхгүй дотоод паалан"],
    tags: ["керамик", "ваар", "бэлэг"],
    specs: [["Өндөр", "28 см"], ["Материал", "Чулуун шавар"]],
    colors: [{ name: "Sand", hex: "#cdb79a" }, { name: "Ash", hex: "#9a958c" }],
    imageCount: 3,
  },
  {
    slug: "merino-crew-sweater",
    name: "Мерино ноосон дугуй захтай цамц",
    category: "knitwear",
    priceMnt: 249_000,
    description: "Нарийн мерино ноосоор сүлжсэн, бүх улиралд өмсөх дугуй захтай цамц.",
    highlights: ["100% мерино ноос", "Загатнахгүй", "Гар угаалга"],
    tags: ["ноос", "хувцас"],
    specs: [["Материал", "100% мерино ноос"], ["Арчилгаа", "30°C гар угаалга"]],
    colors: [{ name: "Oat", hex: "#d9c8ad" }, { name: "Charcoal", hex: "#3d3b39" }],
    sizes: SIZES,
    // XL sold out (spec §12)
    stockOverrides: { "Oat|XL": 0, "Charcoal|XL": 0 },
    imageCount: 4,
    photos: 2,
    featured: true,
  },
  {
    slug: "cove-boucle-lounge-chair",
    name: "Ков буклэ сандал",
    category: "living",
    priceMnt: 2_490_000,
    compareAtMnt: 2_790_000,
    description: "Зөөлөн буклэ даавуун бүрээстэй, бөөрөнхий хэлбэрийн амралтын сандал.",
    highlights: ["Буклэ бүрээс", "Царс модон хүрээ", "Өндөр нягттай хөөс"],
    tags: ["тавилга", "сандал"],
    specs: [["Хэмжээ", "78 × 80 × 74 см"], ["Суудлын өндөр", "40 см"]],
    colors: [{ name: "Ivory", hex: "#efe8dc" }],
    imageCount: 4,
    photos: 1,
    featured: true,
  },
  {
    slug: "travertine-dome-lamp",
    name: "Травертин бөмбөгөр чийдэн",
    category: "lighting",
    priceMnt: 549_000,
    description: "Цул травертин чулуугаар зүссэн бөмбөгөр хэлбэрийн ширээний чийдэн.",
    highlights: ["Байгалийн травертин", "Бүдэгрүүлэгчтэй"],
    tags: ["гэрэл", "чулуу"],
    specs: [["Өндөр", "36 см"], ["Жин", "5.2 кг"]],
    colors: [{ name: "Travertine", hex: "#d8c7ad" }],
    imageCount: 3,
    photos: 1,
  },
  {
    slug: "terra-vase-trio",
    name: "Терра ваарны гурвал",
    category: "ceramics",
    priceMnt: 159_000,
    description: "Терракота өнгийн гурван жижиг ваарны багц. Хатаасан цэцэгт тохиромжтой.",
    highlights: ["3 ширхэг", "Гар урлал"],
    tags: ["керамик", "ваар", "бэлэг"],
    specs: [["Өндөр", "12 / 16 / 20 см"]],
    colors: [{ name: "Terracotta", hex: "#b9653f" }],
    imageCount: 3,
    photos: 1,
  },
  {
    slug: "waffle-wool-throw",
    name: "Вафли хээтэй ноосон нөмрөг",
    category: "textiles",
    priceMnt: 219_000,
    description: "Вафли хээтэй, зөөлөн ноосон нөмрөг. Буйдан, орон дээр дулаан өнгө нэмнэ.",
    highlights: ["Ноос", "130 × 180 см"],
    tags: ["нэхмэл", "ноос", "бэлэг"],
    specs: [["Хэмжээ", "130 × 180 см"], ["Материал", "80% ноос, 20% хөвөн"]],
    colors: [{ name: "Oat", hex: "#d9c8ad" }, { name: "Moss", hex: "#6f7556" }],
    imageCount: 3,
    photos: 1,
  },
  {
    slug: "cable-knit-cardigan",
    name: "Гөрмөл хээтэй ноосон кардиган",
    category: "knitwear",
    priceMnt: 329_000,
    description: "Сонгодог гөрмөл хээтэй, товчтой ноосон кардиган.",
    highlights: ["Ноос, кашемир холимог", "Эвэр товч"],
    tags: ["ноос", "хувцас"],
    specs: [["Материал", "90% ноос, 10% кашемир"]],
    colors: [{ name: "Camel", hex: "#b88a5a" }],
    sizes: SIZES,
    imageCount: 4,
    photos: 2,
  },
  {
    slug: "everyday-leather-tote",
    name: "Өдөр тутмын арьсан цүнх",
    category: "accessories",
    priceMnt: 459_000,
    description: "Ургамлын аргаар идээлсэн арьсан, том багтаамжтай өдөр тутмын цүнх.",
    highlights: ["Жинхэнэ арьс", "Дотор халаастай", "Зөөврийн компьютер багтана"],
    tags: ["арьс", "цүнх"],
    specs: [["Хэмжээ", "38 × 32 × 14 см"]],
    colors: [{ name: "Cognac", hex: "#8a4b2a" }, { name: "Black", hex: "#1f1c1a" }],
    imageCount: 4,
    photos: 1,
  },
  {
    slug: "speckled-mug-set",
    name: "Цэгэн хээтэй аяганы багц",
    category: "ceramics",
    priceMnt: 89_000,
    description: "Цэгэн паалантай, гарт эвтэйхэн дөрвөн аяганы багц.",
    highlights: ["4 ширхэг", "Аяга угаагч, богино долгионд тэсвэртэй"],
    tags: ["керамик", "аяга", "бэлэг"],
    specs: [["Багтаамж", "350 мл"]],
    colors: [{ name: "Speckle", hex: "#e9e2d6" }],
    imageCount: 3,
    photos: 1,
  },
  {
    slug: "cashmere-rib-beanie",
    name: "Кашемир сүлжмэл малгай",
    category: "accessories",
    priceMnt: 119_000,
    description: "Монгол кашемираар сүлжсэн, зузаан хавиргатай малгай.",
    highlights: ["100% кашемир", "Нэг хэмжээ"],
    tags: ["кашемир", "малгай", "бэлэг"],
    specs: [["Материал", "100% кашемир"]],
    colors: [
      { name: "Oat", hex: "#d9c8ad" },
      { name: "Charcoal", hex: "#3d3b39" },
      { name: "Camel", hex: "#b88a5a" },
    ],
    imageCount: 3,
    photos: 2,
  },
];

export const SEED_REVIEW_AUTHORS = [
  "Сараа Б.",
  "Тэмүүлэн Г.",
  "Номин Д.",
  "Анударь Э.",
  "Билгүүн Ж.",
  "Мөнхзул О.",
  "Энхжин С.",
  "Гантулга Т.",
  "Ундрах Н.",
  "Хулан М.",
  "Оюука Р.",
  "Батзориг Х.",
];

export const SEED_REVIEW_TEXTS: { rating: number; title: string; body: string }[] = [
  { rating: 5, title: "Яг хүссэн шиг", body: "Чанар нь маш сайн, зурагтайгаа адилхан. Дахин захиална." },
  { rating: 5, title: "Гоё бэлэг болсон", body: "Ээждээ бэлэглэсэн, их таалагдсан. Савлагаа ч цэвэрхэн." },
  { rating: 4, title: "Сайн", body: "Чанар сайн, хүргэлт нэг өдөр хоцорсон." },
  { rating: 5, title: "Гэр минь дулаан болсон", body: "Өрөөнд маш зохицсон. Өнгө нь байгалийн." },
  { rating: 4, title: "Үнэ цэнэтэй", body: "Үнэ нь өндөр ч удаан эдлэхээр санагдсан." },
  { rating: 5, title: "Төгс", body: "Материал нь гарт зөөлөн, нарийн хийцтэй." },
  { rating: 3, title: "Дунд зэрэг", body: "Зурган дээрээс арай өөр өнгөтэй байсан." },
  { rating: 5, title: "Санал болгоно", body: "Найзууддаа санал болгосон. Үйлчилгээ сайхан." },
];

export const UB_DISTRICTS = [
  "Сүхбаатар",
  "Чингэлтэй",
  "Баянгол",
  "Баянзүрх",
  "Хан-Уул",
  "Сонгинохайрхан",
];

export const COUNTRYSIDE = ["Дархан-Уул", "Орхон", "Сэлэнгэ", "Төв"];
