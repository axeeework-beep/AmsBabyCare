import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  readDB,
  writeDB,
  getSavedApiKey,
  saveApiKey,
  createDemoData,
} from './db.js';
import {
  computeProductStats,
  getPendingClarifications,
  buildSummaryRecommendations,
} from './analytics.js';
import {
  analyzeMealWithAI,
  parseClarificationToIngredients,
  generateAiRecommendations,
} from './gemini.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '15mb' }));

function buildFullState() {
  const db = readDB();
  const windowHours = db.settings?.reactionWindowHours || 48;
  const products = computeProductStats(db.meals, db.reactions, windowHours);
  const pendingClarifications = getPendingClarifications(db.meals);
  const summary = buildSummaryRecommendations(products, pendingClarifications, db.reactions);

  const sortedMeals = [...db.meals].sort(
    (a, b) => new Date(b.timestamp) - new Date(a.timestamp)
  );
  const sortedReactions = [...db.reactions].sort(
    (a, b) => new Date(b.timestamp) - new Date(a.timestamp)
  );

  return {
    meals: sortedMeals,
    reactions: sortedReactions,
    products,
    pendingClarifications,
    summary,
    settings: {
      ...db.settings,
      geminiConfigured: Boolean(getSavedApiKey()),
    },
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, geminiConfigured: Boolean(getSavedApiKey()) });
});

app.get('/api/state', (_req, res) => {
  res.json(buildFullState());
});

app.post('/api/meals/analyze', async (req, res) => {
  try {
    const { text = '', imageBase64 = '', mimeType = 'image/jpeg', inputType = 'voice', timestamp } = req.body;

    if (!text.trim() && !imageBase64) {
      return res.status(400).json({ error: 'Нужен текст (диктовка) или фотография блюда.' });
    }

    const analysis = await analyzeMealWithAI({ text, imageBase64, mimeType });

    const db = readDB();
    const newMeal = {
      id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: timestamp || new Date().toISOString(),
      rawInput: text.trim() || (imageBase64 ? 'Фото блюда' : ''),
      inputType,
      photoThumbnail: imageBase64 ? imageBase64.slice(0, 300000) : null,
      dishName: analysis.dishName,
      ingredients: analysis.ingredients,
      uncertainItems: analysis.uncertainItems,
      usedGemini: analysis.usedGemini,
    };

    db.meals.push(newMeal);
    writeDB(db);

    res.json({
      meal: newMeal,
      state: buildFullState(),
    });
  } catch (err) {
    console.error('Analyze meal error:', err);
    res.status(500).json({
      error: err?.message || 'Ошибка при анализе блюда. Проверьте подключение или API ключ.',
    });
  }
});

app.post('/api/meals/:mealId/clarify', async (req, res) => {
  try {
    const { mealId } = req.params;
    const { uncertainItemId, answer } = req.body;

    if (!answer || !answer.trim()) {
      return res.status(400).json({ error: 'Введите или надиктуйте уточнение.' });
    }

    const db = readDB();
    const meal = db.meals.find((m) => m.id === mealId);
    if (!meal) {
      return res.status(404).json({ error: 'Запись о приёме пищи не найдена.' });
    }

    const item = (meal.uncertainItems || []).find((u) => u.id === uncertainItemId);
    if (!item) {
      return res.status(404).json({ error: 'Вопрос для уточнения не найден.' });
    }

    const newIngredients = await parseClarificationToIngredients({
      question: item.question,
      answer: answer.trim(),
    });

    item.resolved = true;
    item.answer = answer.trim();

    for (const ing of newIngredients) {
      const exists = meal.ingredients.some(
        (e) => e.normalizedName === ing.normalizedName
      );
      if (!exists) {
        meal.ingredients.push(ing);
      }
    }

    // Also mark low-confidence ingredients as confirmed if user answered
    for (const ing of meal.ingredients) {
      if (!ing.confirmed) ing.confirmed = true;
    }

    writeDB(db);
    res.json({ meal, addedIngredients: newIngredients, state: buildFullState() });
  } catch (err) {
    console.error('Clarify error:', err);
    res.status(500).json({ error: err?.message || 'Не удалось сохранить уточнение.' });
  }
});

app.delete('/api/meals/:mealId', (req, res) => {
  const db = readDB();
  db.meals = db.meals.filter((m) => m.id !== req.params.mealId);
  writeDB(db);
  res.json({ state: buildFullState() });
});

app.post('/api/reactions', (req, res) => {
  const { type = 'rash', label, severity = 'moderate', bodyArea = '', notes = '', timestamp } = req.body;
  if (!label || !label.trim()) {
    return res.status(400).json({ error: 'Опишите реакцию малыша.' });
  }

  const db = readDB();
  const reaction = {
    id: `react-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: timestamp || new Date().toISOString(),
    type,
    label: label.trim(),
    severity,
    bodyArea: bodyArea.trim(),
    notes: notes.trim(),
  };

  db.reactions.push(reaction);
  writeDB(db);
  res.json({ reaction, state: buildFullState() });
});

app.delete('/api/reactions/:reactionId', (req, res) => {
  const db = readDB();
  db.reactions = db.reactions.filter((r) => r.id !== req.params.reactionId);
  writeDB(db);
  res.json({ state: buildFullState() });
});

app.post('/api/recommendations/ai', async (_req, res) => {
  try {
    const state = buildFullState();
    const advice = await generateAiRecommendations({
      products: state.products,
      reactions: state.reactions,
      recentMeals: state.meals.slice(0, 20),
    });

    if (!advice) {
      return res.json({
        usedGemini: false,
        advice: null,
        message: 'Подключите Gemini API ключ в Настройках для развёрнутых ИИ-рекомендаций.',
      });
    }

    res.json({ usedGemini: true, advice });
  } catch (err) {
    console.error('AI recommendations error:', err);
    res.status(500).json({ error: err?.message || 'Ошибка генерации ИИ-рекомендаций.' });
  }
});

app.post('/api/settings', (req, res) => {
  const { geminiApiKey, babyName, reactionWindowHours } = req.body;
  if (typeof geminiApiKey === 'string' && geminiApiKey.trim()) {
    saveApiKey(geminiApiKey);
  }
  const db = readDB();
  if (typeof babyName === 'string' && babyName.trim()) {
    db.settings.babyName = babyName.trim();
  }
  if (typeof reactionWindowHours === 'number' && reactionWindowHours >= 12 && reactionWindowHours <= 96) {
    db.settings.reactionWindowHours = reactionWindowHours;
  }
  writeDB(db);
  res.json({ state: buildFullState() });
});

app.post('/api/demo', (_req, res) => {
  const demo = createDemoData();
  writeDB(demo);
  res.json({ state: buildFullState() });
});

app.post('/api/clear', (_req, res) => {
  const db = readDB();
  db.meals = [];
  db.reactions = [];
  writeDB(db);
  res.json({ state: buildFullState() });
});

// Serve built frontend in production
const distDir = path.resolve(__dirname, '../dist');
app.use(express.static(distDir));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(distDir, 'index.html'), (err) => {
    if (err) res.status(404).send('Frontend not built yet. Run vite dev or npm run build.');
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`MamaCare server running at http://localhost:${PORT}`);
});
