import { getClientGeminiKey } from './storage.js';

const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-3.8-flash';
const GEMINI_REST_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_PROXY_URL = import.meta.env.VITE_AI_PROXY_URL || 'https://amsbabycare-gemini-proxy.axeee-work.workers.dev';

const MEAL_ANALYSIS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    dishName: { type: 'STRING' },
    ingredients: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          normalizedName: { type: 'STRING' },
          confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
          category: { type: 'STRING' },
          commonAllergen: { type: 'BOOLEAN' },
        },
        required: ['name', 'normalizedName', 'confidence', 'category', 'commonAllergen'],
      },
    },
    uncertainItems: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          guessedName: { type: 'STRING' },
          options: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['question', 'guessedName', 'options'],
      },
    },
  },
  required: ['dishName', 'ingredients', 'uncertainItems'],
};

const COMMON_ALLERGEN_KEYWORDS = [
  'молоко', 'сливки', 'творог', 'сыр', 'йогурт', 'кефир', 'сметана', 'масло сливочное',
  'яйц', 'омлет', 'глютен', 'пшениц', 'хлеб', 'макарон', 'овсян', 'манк',
  'орех', 'арахис', 'миндаль', 'фундук', 'грецк', 'кешью',
  'рыб', 'лосось', 'семг', 'кревет', 'морепродукт',
  'соя', 'соев', 'клубник', 'малин', 'цитрус', 'апельсин', 'лимон', 'мандарин',
  'шоколад', 'какао', 'мёд', 'мед', 'помидор', 'томат',
];

function isCommonAllergen(text) {
  const lower = text.toLowerCase();
  return COMMON_ALLERGEN_KEYWORDS.some((kw) => lower.includes(kw));
}

function makeId(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function callGeminiOnce({ apiKey, model, parts, responseSchema }) {
  const body = {
    contents: [{ role: 'user', parts }],
  };
  if (responseSchema) {
    body.generationConfig = {
      responseMimeType: 'application/json',
      responseSchema,
      maxOutputTokens: 2048,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);

  try {
    const res = await fetch(
      `${GEMINI_REST_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      }
    );

    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data?.error?.message || `Gemini API error (${res.status})`);
      err.status = res.status;
      throw err;
    }

    return (
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('') || ''
    );
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('Превышено время ожидания ответа Gemini (18 сек). Попробуйте ещё раз.');
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callProxy({ proxyUrl, parts, responseSchema }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const res = await fetch(proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parts, responseSchema }),
      signal: controller.signal,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Ошибка прокси-сервера (${res.status})`);
    }
    return data.text || '';
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Превышено время ожидания ответа ИИ (18 сек).');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiRest({ apiKey, parts, responseSchema }) {
  if (!apiKey && DEFAULT_PROXY_URL) {
    return await callProxy({ proxyUrl: DEFAULT_PROXY_URL, parts, responseSchema });
  }
  const attempts = [PRIMARY_MODEL, PRIMARY_MODEL, FALLBACK_MODEL];
  let lastError = null;

  for (let i = 0; i < attempts.length; i += 1) {
    try {
      return await callGeminiOnce({
        apiKey,
        model: attempts[i],
        parts,
        responseSchema,
      });
    } catch (err) {
      lastError = err;
      const msg = (err?.message || '').toLowerCase();
      const isTransient =
        err?.status === 429 ||
        err?.status === 503 ||
        msg.includes('high demand') ||
        msg.includes('overloaded') ||
        msg.includes('unavailable') ||
        msg.includes('quota');

      if (!isTransient || i === attempts.length - 1) {
        break;
      }
      await new Promise((r) => setTimeout(r, 900));
    }
  }

  const rawMsg = (lastError?.message || '').toLowerCase();
  if (rawMsg.includes('high demand') || rawMsg.includes('overloaded') || lastError?.status === 503) {
    throw new Error('Серверы Gemini сейчас перегружены. Попробуйте ещё раз через несколько секунд.');
  }
  if (lastError?.status === 429 || rawMsg.includes('quota')) {
    throw new Error('Превышен лимит запросов к Gemini API. Подождите минуту и повторите.');
  }
  throw lastError || new Error('Не удалось связаться с Gemini API.');
}

const COMPOUND_DISHES = [
  {
    match: /сырник/i,
    items: [
      { name: 'Творог (коровье молоко)', normalizedName: 'коровье молоко', category: 'молочное', commonAllergen: true },
      { name: 'Яйцо куриное', normalizedName: 'яйцо куриное', category: 'яйца', commonAllergen: true },
      { name: 'Пшеничная мука (глютен)', normalizedName: 'глютен', category: 'выпечка', commonAllergen: true },
    ],
  },
  {
    match: /омлет/i,
    items: [
      { name: 'Яйцо куриное', normalizedName: 'яйцо куриное', category: 'яйца', commonAllergen: true },
      { name: 'Молоко', normalizedName: 'коровье молоко', category: 'молочное', commonAllergen: true },
    ],
  },
  {
    match: /блин|оладь/i,
    items: [
      { name: 'Пшеничная мука (глютен)', normalizedName: 'глютен', category: 'выпечка', commonAllergen: true },
      { name: 'Яйцо куриное', normalizedName: 'яйцо куриное', category: 'яйца', commonAllergen: true },
      { name: 'Молоко', normalizedName: 'коровье молоко', category: 'молочное', commonAllergen: true },
    ],
  },
  {
    match: /вареник/i,
    items: [
      { name: 'Тесто (пшеница/глютен)', normalizedName: 'глютен', category: 'выпечка', commonAllergen: true },
    ],
  },
  {
    match: /пельмен/i,
    items: [
      { name: 'Тесто (пшеница/глютен)', normalizedName: 'глютен', category: 'выпечка', commonAllergen: true },
      { name: 'Мясной фарш', normalizedName: 'мясо', category: 'мясо', commonAllergen: false },
    ],
  },
  {
    match: /плов/i,
    items: [
      { name: 'Рис', normalizedName: 'рис', category: 'крупы', commonAllergen: false },
      { name: 'Морковь', normalizedName: 'морковь', category: 'овощи', commonAllergen: false },
      { name: 'Лук', normalizedName: 'лук', category: 'овощи', commonAllergen: false },
    ],
  },
  {
    match: /борщ/i,
    items: [
      { name: 'Свёкла', normalizedName: 'свёкла', category: 'овощи', commonAllergen: false },
      { name: 'Капуста', normalizedName: 'капуста', category: 'овощи', commonAllergen: false },
      { name: 'Картофель', normalizedName: 'картофель', category: 'овощи', commonAllergen: false },
      { name: 'Томат', normalizedName: 'томат', category: 'овощи', commonAllergen: true },
    ],
  },
];

const CATEGORY_MAP = [
  { cat: 'крупы', re: /греч|рис|овсян|пшен|перлов|кукуруз|манк|булгур|киноа|каш/i },
  { cat: 'молочное', re: /молок|творог|сыр|сметан|йогурт|кефир|ряженк|сливк|масло сливоч/i },
  { cat: 'яйца', re: /яйц|яичн|желток|белок/i },
  { cat: 'мясо', re: /куриц|курин|индейк|говядин|свинин|телятин|кролик|фарш|котлет|мяс/i },
  { cat: 'рыба', re: /рыб|лосос|семг|форел|треск|минтай|хек|тунец|кревет|кальмар/i },
  { cat: 'овощи', re: /картоф|морков|кабач|броккол|цветн|огур|помид|томат|перец|тыкв|свекл|капуст|лук|чеснок|салат/i },
  { cat: 'фрукты', re: /яблок|груш|банан|персик|абрикос|слив|апельсин|мандарин|лимон|киви|виноград/i },
  { cat: 'ягоды', re: /клубник|малин|черник|голубик|вишн|черешн|смородин|клюкв|брусник/i },
  { cat: 'орехи', re: /орех|миндал|фундук|арахис|кешью|фисташ|семеч/i },
  { cat: 'выпечка', re: /хлеб|батон|булк|печень|пирог|торт|макарон|спагет|лапш|тест/i },
  { cat: 'сладости', re: /шоколад|какао|конфет|мед|мёд|варень|зефир|пастил|сахар/i },
  { cat: 'напитки', re: /чай|кофе|компот|морс|сок|вода|какао|кисель/i },
];

function detectCategory(text) {
  for (const entry of CATEGORY_MAP) {
    if (entry.re.test(text)) return entry.cat;
  }
  return 'другое';
}

function fallbackAnalyzeMeal({ text, hasImage }) {
  const cleaned = (text || '').trim();
  const uncertainItems = [];
  const ingredients = [];
  const seen = new Set();

  const pushIng = (ing) => {
    const key = ing.normalizedName.toLowerCase().trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    ingredients.push({
      id: makeId('ing'),
      name: ing.name,
      normalizedName: key,
      confidence: 'high',
      category: ing.category || detectCategory(key),
      commonAllergen: ing.commonAllergen ?? isCommonAllergen(key),
      confirmed: true,
    });
  };

  if (hasImage && !cleaned) {
    return {
      dishName: 'Блюдо по фото (требует уточнения)',
      ingredients: [],
      uncertainItems: [
        {
          id: makeId('unc'),
          question: 'Не удалось разобрать фото. Надиктуйте или напишите, что на тарелке.',
          guessedName: 'Неизвестное блюдо',
          options: ['Гречка с индейкой', 'Каша на молоке', 'Овощной салат'],
          resolved: false,
          answer: null,
        },
      ],
      usedGemini: false,
    };
  }

  const rawParts = cleaned
    .replace(/^(я )?(сегодня )?(утром |в обед |вечером |на завтрак |на ужин |на перекус )?(съела|ела|поела|выпила|пила|кушала|покушала)\s+/i, '')
    .split(/,|;|\s+и\s+|\s+с\s+|\s+со\s+|\s+на\s+|\s+в\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const lowerFull = cleaned.toLowerCase();

  for (const part of rawParts) {
    const lower = part.toLowerCase();
    if (['воде', 'пару', 'гриле', 'духовке', 'завтрак', 'обед', 'ужин', 'перекус', 'сливочном', 'растительном'].includes(lower)) {
      continue;
    }

    // Check compound dishes first
    let matchedCompound = false;
    for (const dish of COMPOUND_DISHES) {
      if (dish.match.test(lower)) {
        dish.items.forEach(pushIng);
        matchedCompound = true;
      }
    }
    if (matchedCompound) continue;

    let normalized = lower;
    let name = part.charAt(0).toUpperCase() + part.slice(1);
    let category = detectCategory(lower);

    if (lower.includes('молок') && !lower.includes('коров') && !lower.includes('овсян') && !lower.includes('кокос') && !lower.includes('миндал')) {
      normalized = 'коровье молоко';
      name = 'Коровье молоко';
      category = 'молочное';
      uncertainItems.push({
        id: makeId('unc'),
        question: 'Уточните, пожалуйста: это было обычное коровье молоко или растительное (овсяное/кокосовое)?',
        guessedName: 'Молоко',
        options: ['Коровье молоко', 'Овсяное молоко', 'Кокосовое молоко', 'На воде'],
        resolved: false,
        answer: null,
      });
    } else if (lower.includes('каш') && !lowerFull.includes('воде') && !lowerFull.includes('молок')) {
      category = 'крупы';
      uncertainItems.push({
        id: makeId('unc'),
        question: `На чём была сварена «${part}» (вода, коровье молоко, масло)?`,
        guessedName: part,
        options: ['На воде', 'На коровьем молоке', 'На растительном молоке', 'Со сливочным маслом'],
        resolved: false,
        answer: null,
      });
    } else if (lower.includes('салат')) {
      category = 'овощи';
      uncertainItems.push({
        id: makeId('unc'),
        question: 'Чем был заправлен салат и какие в нём основные ингредиенты?',
        guessedName: 'Салат',
        options: ['Оливковое масло', 'Сметана', 'Майонез', 'Без заправки'],
        resolved: false,
        answer: null,
      });
    } else if (lower.includes('кофе') || lower.includes('чай')) {
      category = 'напитки';
      if (!lowerFull.includes('без молока') && !lowerFull.includes('черн')) {
        uncertainItems.push({
          id: makeId('unc'),
          question: `Вы пили ${lower.includes('кофе') ? 'кофе' : 'чай'} с молоком/сливками или чистый?`,
          guessedName: name,
          options: ['Без молока', 'С коровьим молоком', 'На растительном молоке'],
          resolved: false,
          answer: null,
        });
      }
    }

    pushIng({ name, normalizedName: normalized, category });
  }

  return {
    dishName: cleaned.length > 48 ? `${cleaned.slice(0, 45)}...` : cleaned || 'Приём пищи',
    ingredients,
    uncertainItems,
    usedGemini: false,
  };
}

export async function analyzeMealClient({ text = '', imageBase64 = '', mimeType = 'image/jpeg' }) {
  const apiKey = getClientGeminiKey();
  if (!apiKey && !DEFAULT_PROXY_URL) {
    return fallbackAnalyzeMeal({ text, hasImage: Boolean(imageBase64) });
  }

  const systemPrompt = `Ты — точный ассистент по питанию для кормящей мамы.
1. Разбей блюдо (из текста и/или фото) на основные базовые ингредиенты на русском языке (кратко, до 12 главных позиций).
2. Если есть скрытые или неясные ингредиенты (молоко/вода в каше, заправка салата, соус, начинка) — НЕ угадывай, добавь короткий вопрос в uncertainItems с 2-3 вариантами ответа.`;

  const parts = [{ text: systemPrompt }];
  if (text.trim()) {
    parts.push({ text: `Описание от мамы: "${text.trim()}"` });
  } else {
    parts.push({ text: 'Мама прислала только фотографию еды без текста. Внимательно рассмотри все ингредиенты на фото.' });
  }

  if (imageBase64) {
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    parts.push({
      inlineData: {
        mimeType: mimeType || 'image/jpeg',
        data: cleanBase64,
      },
    });
  }

  const rawText = await callGeminiRest({
    apiKey,
    parts,
    responseSchema: MEAL_ANALYSIS_SCHEMA,
  });

  const cleanJson = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  let parsed;
  try {
    parsed = JSON.parse(cleanJson);
  } catch {
    throw new Error('Ответ ИИ получился слишком длинным и оборвался. Попробуйте сфотографировать ближе или добавить короткое описание.');
  }
  return {
    dishName: parsed.dishName || 'Приём пищи',
    ingredients: (parsed.ingredients || []).map((ing) => ({
      id: makeId('ing'),
      name: ing.name,
      normalizedName: (ing.normalizedName || ing.name).toLowerCase().trim(),
      confidence: ing.confidence || 'high',
      category: ing.category || 'другое',
      commonAllergen: Boolean(ing.commonAllergen),
      confirmed: ing.confidence === 'high',
    })),
    uncertainItems: (parsed.uncertainItems || []).map((u) => ({
      id: makeId('unc'),
      question: u.question,
      guessedName: u.guessedName || '',
      options: Array.isArray(u.options) ? u.options : [],
      resolved: false,
      answer: null,
    })),
    usedGemini: true,
  };
}

export async function parseClarificationClient({ question, answer }) {
  const lower = answer.toLowerCase();
  if (
    lower.includes('ничего') ||
    (lower.includes('без ') && !lower.includes('безмолоч')) ||
    (lower.includes('на воде') && !lower.includes('масл')) ||
    lower === 'нет'
  ) {
    return [];
  }

  const apiKey = getClientGeminiKey();
  if (!apiKey && !DEFAULT_PROXY_URL) {
    return fallbackAnalyzeMeal({ text: answer, hasImage: false }).ingredients;
  }

  const rawText = await callGeminiRest({
    apiKey,
    parts: [
      {
        text: `Вопрос был: "${question}". Мама ответила: "${answer}". Извлеки точные пищевые ингредиенты (если "на воде" или "без заправки", верни пустой массив).`,
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: { ingredients: MEAL_ANALYSIS_SCHEMA.properties.ingredients },
      required: ['ingredients'],
    },
  });

  const cleanJson = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleanJson);
  return (parsed.ingredients || []).map((ing) => ({
    id: makeId('ing'),
    name: ing.name,
    normalizedName: (ing.normalizedName || ing.name).toLowerCase().trim(),
    confidence: 'high',
    category: ing.category || 'другое',
    commonAllergen: Boolean(ing.commonAllergen),
    confirmed: true,
  }));
}

const REACTION_ANALYSIS_SCHEMA = {
  type: 'OBJECT',
  properties: {
    type: { type: 'STRING', enum: ['rash', 'redness', 'colic', 'stool', 'other'] },
    label: { type: 'STRING' },
    severity: { type: 'STRING', enum: ['mild', 'moderate', 'severe'] },
    bodyArea: { type: 'STRING' },
    needsClarification: { type: 'BOOLEAN' },
    clarificationQuestion: { type: 'STRING' },
    clarificationOptions: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['type', 'label', 'severity', 'bodyArea', 'needsClarification', 'clarificationQuestion', 'clarificationOptions'],
};

export async function analyzeReactionPhotoClient({ imageBase64, mimeType = 'image/jpeg', notes = '' }) {
  const apiKey = getClientGeminiKey();
  if (!apiKey && !DEFAULT_PROXY_URL) {
    throw new Error('ИИ-анализ недоступен в офлайн-режиме. Укажите симптомы вручную.');
  }

  const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
  const parts = [
    {
      text: `Ты — заботливый помощник мамы для дневника аллергии у грудного ребёнка.
Посмотри на фото проявления у малыша${notes.trim() ? ` (комментарий мамы: "${notes.trim()}")` : ''}.
Определи:
1. type: rash (сыпь/прыщики), redness (покраснение/сухость), stool (стул), other (другое).
2. label: краткое точное описание на русском (например, "Мелкая красная сыпь на щёчках").
3. severity: mild (лёгкая), moderate (средняя), severe (сильная).
4. bodyArea: часть тела, если видна (например, "Щёки", "Сгиб локтя", "Животик").
5. Если фото нечёткое, плохо видно кожу или непонятно (например, аллергия vs потничка/сухость/как давно появилось), поставь needsClarification: true, напиши короткий вопрос в clarificationQuestion и 2-3 варианта ответа в clarificationOptions. Если всё видно чётко — needsClarification: false, clarificationQuestion: "", clarificationOptions: [].
Не ставь диагноз, описывай только видимые признаки.`,
    },
    {
      inlineData: {
        mimeType: mimeType || 'image/jpeg',
        data: cleanBase64,
      },
    },
  ];

  const rawText = await callGeminiRest({
    apiKey,
    parts,
    responseSchema: REACTION_ANALYSIS_SCHEMA,
  });

  const cleanJson = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleanJson);
  } catch {
    throw new Error('Не удалось распознать ответ ИИ по фото. Попробуйте сделать снимок чётче.');
  }
}

export async function generateAiRecommendationsClient({ products, reactions, recentMeals }) {
  const apiKey = getClientGeminiKey();
  if (!apiKey && !DEFAULT_PROXY_URL) return null;

  const summaryPayload = {
    products: products.slice(0, 30).map((p) => ({
      name: p.name,
      status: p.status,
      totalExposures: p.totalExposures,
      reactionExposures: p.reactionExposures,
      cleanExposures: p.cleanExposures,
    })),
    recentReactions: reactions.slice(0, 10),
    recentMealsCount: recentMeals.length,
  };

  return await callGeminiRest({
    apiKey,
    parts: [
      {
        text: `Ты — заботливый, доказательный консультант по питанию кормящей мамы. Проанализируй статистику продуктов и реакций малыша:
${JSON.stringify(summaryPayload, null, 2)}

Дай чёткие, структурированные рекомендации на русском языке:
1. Какие продукты временно исключить.
2. Какие продукты безопасны.
3. Практический совет на 2-3 дня.
Мягко напомни о консультации педиатра при выраженных симптомах.`,
      },
    ],
  });
}
