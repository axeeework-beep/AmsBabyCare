import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const DEFAULT_DB = {
  meals: [],
  reactions: [],
  settings: {
    babyName: 'Малыш',
    reactionWindowHours: 48,
    notificationsEnabled: true,
  },
};

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function readDB() {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    writeDB(DEFAULT_DB);
    return structuredClone(DEFAULT_DB);
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      meals: Array.isArray(parsed.meals) ? parsed.meals : [],
      reactions: Array.isArray(parsed.reactions) ? parsed.reactions : [],
      settings: { ...DEFAULT_DB.settings, ...(parsed.settings || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_DB);
  }
}

export function writeDB(data) {
  ensureDataDir();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function getSavedApiKey() {
  if (process.env.GEMINI_API_KEY) {
    return process.env.GEMINI_API_KEY;
  }
  ensureDataDir();
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
      return cfg.geminiApiKey || '';
    } catch {
      return '';
    }
  }
  return '';
}

export function saveApiKey(apiKey) {
  ensureDataDir();
  const cfg = { geminiApiKey: apiKey.trim() };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
}

export function createDemoData() {
  const now = Date.now();
  const h = (hoursAgo) => new Date(now - hoursAgo * 3600 * 1000).toISOString();

  return {
    meals: [
      {
        id: 'demo-m1',
        timestamp: h(96),
        rawInput: 'Гречка на воде с индейкой и запечённое зелёное яблоко',
        inputType: 'voice',
        dishName: 'Гречка с индейкой и яблоком',
        ingredients: [
          { id: 'i1', name: 'Гречка', normalizedName: 'гречка', confidence: 'high', category: 'крупы', commonAllergen: false, confirmed: true },
          { id: 'i2', name: 'Индейка', normalizedName: 'индейка', confidence: 'high', category: 'мясо', commonAllergen: false, confirmed: true },
          { id: 'i3', name: 'Зелёное яблоко', normalizedName: 'зелёное яблоко', confidence: 'high', category: 'фрукты', commonAllergen: false, confirmed: true },
        ],
        uncertainItems: [],
      },
      {
        id: 'demo-m2',
        timestamp: h(74),
        rawInput: 'Овсяная каша на коровьем молоке, банан и чай',
        inputType: 'voice',
        dishName: 'Овсянка на молоке с бананом',
        ingredients: [
          { id: 'i4', name: 'Овсянка', normalizedName: 'овсянка', confidence: 'high', category: 'крупы', commonAllergen: true, confirmed: true },
          { id: 'i5', name: 'Коровье молоко', normalizedName: 'коровье молоко', confidence: 'high', category: 'молочное', commonAllergen: true, confirmed: true },
          { id: 'i6', name: 'Банан', normalizedName: 'банан', confidence: 'high', category: 'фрукты', commonAllergen: false, confirmed: true },
        ],
        uncertainItems: [],
      },
      {
        id: 'demo-m3',
        timestamp: h(50),
        rawInput: 'Гречка, индейка на пару и кабачок',
        inputType: 'voice',
        dishName: 'Гречка с индейкой и кабачком',
        ingredients: [
          { id: 'i7', name: 'Гречка', normalizedName: 'гречка', confidence: 'high', category: 'крупы', commonAllergen: false, confirmed: true },
          { id: 'i8', name: 'Индейка', normalizedName: 'индейка', confidence: 'high', category: 'мясо', commonAllergen: false, confirmed: true },
          { id: 'i9', name: 'Кабачок', normalizedName: 'кабачок', confidence: 'high', category: 'овощи', commonAllergen: false, confirmed: true },
        ],
        uncertainItems: [],
      },
      {
        id: 'demo-m4',
        timestamp: h(30),
        rawInput: 'Творог со сметаной и клубникой',
        inputType: 'photo',
        dishName: 'Творог с клубникой',
        ingredients: [
          { id: 'i10', name: 'Творог (коровье молоко)', normalizedName: 'коровье молоко', confidence: 'high', category: 'молочное', commonAllergen: true, confirmed: true },
          { id: 'i11', name: 'Клубника', normalizedName: 'клубника', confidence: 'high', category: 'ягоды', commonAllergen: true, confirmed: true },
        ],
        uncertainItems: [],
      },
      {
        id: 'demo-m5',
        timestamp: h(6),
        rawInput: 'Рис с индейкой, брокколи и зелёное яблоко',
        inputType: 'voice',
        dishName: 'Рис с индейкой и брокколи',
        ingredients: [
          { id: 'i12', name: 'Рис', normalizedName: 'рис', confidence: 'high', category: 'крупы', commonAllergen: false, confirmed: true },
          { id: 'i13', name: 'Индейка', normalizedName: 'индейка', confidence: 'high', category: 'мясо', commonAllergen: false, confirmed: true },
          { id: 'i14', name: 'Брокколи', normalizedName: 'брокколи', confidence: 'high', category: 'овощи', commonAllergen: false, confirmed: true },
          { id: 'i15', name: 'Зелёное яблоко', normalizedName: 'зелёное яблоко', confidence: 'high', category: 'фрукты', commonAllergen: false, confirmed: true },
        ],
        uncertainItems: [],
      },
      {
        id: 'demo-m6',
        timestamp: h(2),
        rawInput: 'Гречка с зелёным яблоком',
        inputType: 'text',
        dishName: 'Гречка с яблоком',
        ingredients: [
          { id: 'i16', name: 'Гречка', normalizedName: 'гречка', confidence: 'high', category: 'крупы', commonAllergen: false, confirmed: true },
          { id: 'i17', name: 'Зелёное яблоко', normalizedName: 'зелёное яблоко', confidence: 'high', category: 'фрукты', commonAllergen: false, confirmed: true },
        ],
        uncertainItems: [],
      },
    ],
    reactions: [
      {
        id: 'demo-r1',
        timestamp: h(66),
        type: 'rash',
        label: 'Мелкая сыпь на щёчках',
        severity: 'moderate',
        bodyArea: 'Щёки',
        notes: 'Появилось через ~8 часов после утренней каши на молоке',
      },
      {
        id: 'demo-r2',
        timestamp: h(20),
        type: 'redness',
        label: 'Покраснение щёк и сухость',
        severity: 'moderate',
        bodyArea: 'Щёки и подбородок',
        notes: 'Усилилось после творога с клубникой',
      },
    ],
    settings: DEFAULT_DB.settings,
  };
}
