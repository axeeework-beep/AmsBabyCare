import { GoogleGenAI } from '@google/genai';
import { getSavedApiKey } from './db.js';

const MODEL = 'gemini-3.8-flash';

const MEAL_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    dishName: {
      type: 'string',
      description: 'Краткое понятное название приёма пищи на русском языке',
    },
    ingredients: {
      type: 'array',
      description: 'Точно распознанные ингредиенты блюда',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Название продукта на русском (с заглавной буквы)' },
          normalizedName: { type: 'string', description: 'Базовое нормализованное название в нижнем регистре, единственное число, например: коровье молоко, гречка, яйцо куриное' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          category: { type: 'string', description: 'Категория: крупы, молочное, мясо, рыба, овощи, фрукты, ягоды, орехи, сладости, напитки, соусы, выпечка, другое' },
          commonAllergen: { type: 'boolean', description: 'Является ли продукт частым аллергеном (молоко, яйцо, глютен, орехи, рыба, соя, цитрусовые, клубника, шоколад и т.п.)' },
        },
        required: ['name', 'normalizedName', 'confidence', 'category', 'commonAllergen'],
      },
    },
    uncertainItems: {
      type: 'array',
      description: 'Список неясных или скрытых ингредиентов, которые нужно уточнить у мамы для точности',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string', description: 'Дружелюбный короткий вопрос маме на русском' },
          guessedName: { type: 'string', description: 'Предполагаемый продукт, если есть догадка' },
          options: {
            type: 'array',
            items: { type: 'string' },
            description: '2-4 быстрых варианта ответа на русском',
          },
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

function fallbackAnalyzeMeal({ text, hasImage }) {
  const cleaned = (text || '').trim();
  const uncertainItems = [];
  const ingredients = [];

  if (hasImage && !cleaned) {
    return {
      dishName: 'Блюдо по фото (требует уточнения)',
      ingredients: [],
      uncertainItems: [
        {
          id: makeId('unc'),
          question: 'Для точного распознавания фото подключите Gemini API ключ в Настройках — или надиктуйте сейчас, что на тарелке.',
          guessedName: 'Неизвестное блюдо',
          options: ['Надиктовать состав', 'Гречка с индейкой', 'Каша на молоке'],
          resolved: false,
          answer: null,
        },
      ],
      usedGemini: false,
    };
  }

  // Split Russian natural speech by common separators
  const rawParts = cleaned
    .replace(/^(я )?(сегодня )?(утром |в обед |вечером |на завтрак |на ужин )?(съела|ела|поела|выпила|пила)\s+/i, '')
    .split(/,|;|\s+и\s+|\s+с\s+|\s+со\s+|\s+на\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const lowerFull = cleaned.toLowerCase();

  for (const part of rawParts) {
    const lower = part.toLowerCase();
    // Skip filler words
    if (['воде', 'пару', 'гриле', 'духовке', 'завтрак', 'обед', 'ужин', 'перекус'].includes(lower)) {
      continue;
    }

    let normalized = lower;
    let name = part.charAt(0).toUpperCase() + part.slice(1);
    let category = 'другое';

    if (lower.includes('молок') && !lower.includes('коров') && !lower.includes('овсян') && !lower.includes('кокос') && !lower.includes('миндал')) {
      normalized = 'коровье молоко';
      name = 'Молоко';
      category = 'молочное';
      uncertainItems.push({
        id: makeId('unc'),
        question: 'Уточните, пожалуйста: это было обычное коровье молоко или растительное (овсяное/кокосовое)?',
        guessedName: 'Молоко',
        options: ['Коровье молоко', 'Овсяное молоко', 'Кокосовое молоко', 'Безмолочное / на воде'],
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

    ingredients.push({
      id: makeId('ing'),
      name,
      normalizedName: normalized,
      confidence: 'high',
      category,
      commonAllergen: isCommonAllergen(normalized),
      confirmed: true,
    });
  }

  return {
    dishName: cleaned.length > 48 ? `${cleaned.slice(0, 45)}...` : cleaned || 'Приём пищи',
    ingredients,
    uncertainItems,
    usedGemini: false,
  };
}

export async function analyzeMealWithAI({ text = '', imageBase64 = '', mimeType = 'image/jpeg' }) {
  const apiKey = getSavedApiKey();
  if (!apiKey) {
    return fallbackAnalyzeMeal({ text, hasImage: Boolean(imageBase64) });
  }

  const ai = new GoogleGenAI({ apiKey });

  const systemPrompt = `Ты — точный ассистент по питанию для кормящей мамы, помогающий выявить пищевые аллергены у грудного ребёнка.
Твоя главная задача — МАКСИМАЛЬНАЯ ТОЧНОСТЬ определения всех ингредиентов.

Правила:
1. Разбей блюдо (из текста и/или фотографии) на отдельные базовые ингредиенты на русском языке.
2. Нормализуй названия (например, "творожок", "сырники" -> добавь ингредиент "коровье молоко" или "творог (коровье молоко)", "яичница" -> "яйцо куриное").
3. Если на фото или в описании есть скрытые или неоднозначные ингредиенты — НЕ УГАДЫВАЙ вслепую! Обязательно добавь вопрос в uncertainItems:
   - Каша: на воде, коровьем или растительном молоке? Добавлено ли сливочное масло?
   - Салат: какая заправка (масло, сметана, майонез)?
   - Мясо/рыба: есть ли соус, панировка, специи?
   - Выпечка/десерт: есть ли молоко, яйца, орехи, мёд?
   - Нечёткий объект на фото: попроси маму уточнить, что это за продукт.
4. Для явных ингредиентов ставь confidence: "high", для предполагаемых "medium" или "low".`;

  const inputParts = [{ type: 'text', text: systemPrompt }];

  if (text.trim()) {
    inputParts.push({ type: 'text', text: `Описание от мамы: "${text.trim()}"` });
  } else {
    inputParts.push({ type: 'text', text: 'Мама прислала только фотографию еды без текста. Внимательно рассмотри все ингредиенты на фото.' });
  }

  if (imageBase64) {
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    inputParts.push({
      type: 'image',
      data: cleanBase64,
      mime_type: mimeType || 'image/jpeg',
    });
  }

  const response = await ai.interactions.create({
    model: MODEL,
    input: inputParts,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: MEAL_ANALYSIS_SCHEMA,
    },
  });

  const parsed = JSON.parse(response.output_text);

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

export async function parseClarificationToIngredients({ question, answer }) {
  const apiKey = getSavedApiKey();
  const lower = answer.toLowerCase();

  if (
    lower.includes('ничего') ||
    lower.includes('без ') && !lower.includes('безмолоч') ||
    lower.includes('на воде') && !lower.includes('масл') ||
    lower === 'нет'
  ) {
    return [];
  }

  if (!apiKey) {
    const fallback = fallbackAnalyzeMeal({ text: answer, hasImage: false });
    return fallback.ingredients;
  }

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.interactions.create({
    model: MODEL,
    input: `Вопрос был: "${question}". Мама ответила: "${answer}". Извлеки точные пищевые ингредиенты, которые нужно добавить в дневник (если она сказала "на воде" или "без заправки", верни пустой массив).`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          ingredients: MEAL_ANALYSIS_SCHEMA.properties.ingredients,
        },
        required: ['ingredients'],
      },
    },
  });

  const parsed = JSON.parse(response.output_text);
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

export async function generateAiRecommendations({ products, reactions, recentMeals }) {
  const apiKey = getSavedApiKey();
  if (!apiKey) {
    return null;
  }

  const ai = new GoogleGenAI({ apiKey });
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

  const response = await ai.interactions.create({
    model: MODEL,
    input: `Ты — заботливый, доказательный консультант по питанию кормящей мамы. Проанализируй статистику продуктов и реакций малыша:
${JSON.stringify(summaryPayload, null, 2)}

Дай чёткие, структурированные и поддерживающие рекомендации на русском языке (в формате Markdown, кратко и по делу):
1. На какие продукты обратить особое внимание и временно исключить.
2. Какие продукты уже показали себя безопасными и их можно смело есть.
3. Практический совет на ближайшие 2-3 дня (ротационная диета, ведение дневника).
Не ставь медицинских диагнозов, мягко напомни о консультации педиатра при выраженных симптомах.`,
  });

  return response.output_text;
}
