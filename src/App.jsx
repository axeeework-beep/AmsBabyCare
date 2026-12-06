import React, { useState, useEffect, useCallback } from 'react';
import { BookOpen, TrafficCone, Sparkles, Settings, Bell, Heart, Sun, Moon } from 'lucide-react';
import DiaryTab from './components/DiaryTab.jsx';
import TrafficLightTab from './components/TrafficLightTab.jsx';
import RecommendationsTab from './components/RecommendationsTab.jsx';
import SettingsTab from './components/SettingsTab.jsx';
import ClarificationModal from './components/ClarificationModal.jsx';
import ReactionModal from './components/ReactionModal.jsx';
import { sendLocalNotification } from './utils/notifications.js';
import {
  loadLocalDB,
  saveLocalDB,
  getClientGeminiKey,
  setClientGeminiKey,
  clearClientGeminiKey,
  buildClientState,
  createClientDemoData,
} from './utils/storage.js';
import {
  getSavedGoogleUser,
  getSavedGoogleToken,
  signInWithGoogle,
  signOutGoogle,
  pullFromGoogleDrive,
  pushToGoogleDrive,
} from './utils/googleSync.js';
import {
  analyzeMealClient,
  parseClarificationClient,
  generateAiRecommendationsClient,
} from './utils/aiClient.js';

export default function App() {
  const [tab, setTab] = useState('diary');
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('mamazabota_theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [state, setState] = useState(() => buildClientState());
  const [googleUser, setGoogleUser] = useState(() => getSavedGoogleUser());
  const [syncStatus, setSyncStatus] = useState('');
  const [showClarifications, setShowClarifications] = useState(false);
  const [showReactionModal, setShowReactionModal] = useState(false);

  const syncUp = useCallback(async (dbOverride, themeOverride) => {
    const token = getSavedGoogleToken();
    if (!token) return;
    try {
      const db = dbOverride || loadLocalDB();
      await pushToGoogleDrive(
        {
          updatedAt: new Date().toISOString(),
          geminiApiKey: getClientGeminiKey(),
          theme: themeOverride || localStorage.getItem('mamazabota_theme') || 'light',
          db,
        },
        token
      );
      setSyncStatus(`Синхронизировано ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`);
    } catch {
      // silent background sync
    }
  }, []);

  const handleGoogleSignIn = async (clientId) => {
    const { user, accessToken } = await signInWithGoogle(clientId);
    setGoogleUser(user);
    const remote = await pullFromGoogleDrive(accessToken);
    if (remote?.db) {
      const localDb = loadLocalDB();
      const mergedMeals = [...(localDb.meals || [])];
      for (const rm of remote.db.meals || []) {
        if (!mergedMeals.some((m) => m.id === rm.id)) mergedMeals.push(rm);
      }
      const mergedReactions = [...(localDb.reactions || [])];
      for (const rr of remote.db.reactions || []) {
        if (!mergedReactions.some((r) => r.id === rr.id)) mergedReactions.push(rr);
      }
      const mergedDb = {
        meals: mergedMeals,
        reactions: mergedReactions,
        settings: { ...localDb.settings, ...(remote.db.settings || {}) },
      };
      saveLocalDB(mergedDb);
      if (remote.geminiApiKey && !getClientGeminiKey()) {
        setClientGeminiKey(remote.geminiApiKey);
      }
      if (remote.theme === 'dark' || remote.theme === 'light') {
        setTheme(remote.theme);
      }
      setState(buildClientState(mergedDb));
    }
    await syncUp(loadLocalDB(), theme);
  };

  const handleGoogleSignOut = () => {
    signOutGoogle();
    setGoogleUser(null);
    setSyncStatus('');
  };

  const handleManualSync = async () => {
    const token = getSavedGoogleToken();
    if (!token) {
      throw new Error('Нажмите «Войти через Google» для обновления сессии.');
    }
    const remote = await pullFromGoogleDrive(token);
    if (remote?.db) {
      const localDb = loadLocalDB();
      const mergedMeals = [...(localDb.meals || [])];
      for (const rm of remote.db.meals || []) {
        if (!mergedMeals.some((m) => m.id === rm.id)) mergedMeals.push(rm);
      }
      const mergedReactions = [...(localDb.reactions || [])];
      for (const rr of remote.db.reactions || []) {
        if (!mergedReactions.some((r) => r.id === rr.id)) mergedReactions.push(rr);
      }
      const mergedDb = {
        meals: mergedMeals,
        reactions: mergedReactions,
        settings: { ...localDb.settings, ...(remote.db.settings || {}) },
      };
      saveLocalDB(mergedDb);
      if (remote.geminiApiKey) setClientGeminiKey(remote.geminiApiKey);
      if (remote.theme === 'dark' || remote.theme === 'light') setTheme(remote.theme);
      setState(buildClientState(mergedDb));
    }
    await syncUp(loadLocalDB(), theme);
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('mamazabota_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const refreshState = useCallback(() => {
    setState(buildClientState());
  }, []);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  const handleAnalyzeMeal = async (payload) => {
    const analysis = await analyzeMealClient({
      text: payload.text || '',
      imageBase64: payload.imageBase64 || '',
      mimeType: payload.mimeType || 'image/jpeg',
    });

    const db = loadLocalDB();
    const newMeal = {
      id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: payload.timestamp || new Date().toISOString(),
      rawInput: (payload.text || '').trim() || (payload.imageBase64 ? 'Фото блюда' : ''),
      inputType: payload.inputType || 'voice',
      photoThumbnail: payload.imageBase64 ? payload.imageBase64.slice(0, 300000) : null,
      dishName: analysis.dishName,
      ingredients: analysis.ingredients,
      uncertainItems: analysis.uncertainItems,
      usedGemini: analysis.usedGemini,
    };

    db.meals.push(newMeal);
    saveLocalDB(db);
    const nextState = buildClientState(db);
    setState(nextState);
    syncUp(db);
    syncUp(db);

    if (newMeal.uncertainItems?.length > 0) {
      sendLocalNotification(
        `Нужно уточнение: ${newMeal.dishName}`,
        newMeal.uncertainItems[0].question
      );
      setShowClarifications(true);
    }
  };

  const handleResolveClarification = async (mealId, uncertainItemId, answer) => {
    const db = loadLocalDB();
    const meal = db.meals.find((m) => m.id === mealId);
    if (!meal) return;
    const item = (meal.uncertainItems || []).find((u) => u.id === uncertainItemId);
    if (!item) return;

    const newIngredients = await parseClarificationClient({
      question: item.question,
      answer: answer.trim(),
    });

    item.resolved = true;
    item.answer = answer.trim();

    for (const ing of newIngredients) {
      if (!meal.ingredients.some((e) => e.normalizedName === ing.normalizedName)) {
        meal.ingredients.push(ing);
      }
    }
    for (const ing of meal.ingredients) {
      if (!ing.confirmed) ing.confirmed = true;
    }

    saveLocalDB(db);
    const nextState = buildClientState(db);
    setState(nextState);
    syncUp(db);
    if ((nextState.pendingClarifications || []).length === 0) {
      setShowClarifications(false);
    }
  };

  const handleDeleteMeal = async (mealId) => {
    const db = loadLocalDB();
    db.meals = db.meals.filter((m) => m.id !== mealId);
    saveLocalDB(db);
    setState(buildClientState(db));
    syncUp(db);
  };

  const handleSaveReaction = async (payload) => {
    const db = loadLocalDB();
    db.reactions.push({
      id: `react-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: payload.timestamp || new Date().toISOString(),
      type: payload.type || 'rash',
      label: payload.label.trim(),
      severity: payload.severity || 'moderate',
      bodyArea: (payload.bodyArea || '').trim(),
      notes: (payload.notes || '').trim(),
      photoThumbnail: payload.photoThumbnail ? payload.photoThumbnail.slice(0, 300000) : null,
    });
    saveLocalDB(db);
    setState(buildClientState(db));
    syncUp(db);
  };

  const handleDeleteReaction = async (reactionId) => {
    const db = loadLocalDB();
    db.reactions = db.reactions.filter((r) => r.id !== reactionId);
    saveLocalDB(db);
    setState(buildClientState(db));
    syncUp(db);
  };

  const handleRequestAiAdvice = async () => {
    const current = buildClientState();
    const advice = await generateAiRecommendationsClient({
      products: current.products,
      reactions: current.reactions,
      recentMeals: current.meals.slice(0, 20),
    });
    if (!advice) {
      return {
        usedGemini: false,
        advice: null,
        message: 'Подключите Gemini API ключ в Настройках для развёрнутых ИИ-рекомендаций.',
      };
    }
    return { usedGemini: true, advice };
  };

  const handleSaveSettings = async (payload) => {
    if (payload.clearGeminiKey) {
      clearClientGeminiKey();
    } else if (typeof payload.geminiApiKey === 'string' && payload.geminiApiKey.trim()) {
      setClientGeminiKey(payload.geminiApiKey);
    }
    const db = loadLocalDB();
    if (typeof payload.babyName === 'string' && payload.babyName.trim()) {
      db.settings.babyName = payload.babyName.trim();
    }
    if (typeof payload.reactionWindowHours === 'number') {
      db.settings.reactionWindowHours = payload.reactionWindowHours;
    }
    saveLocalDB(db);
    setState(buildClientState(db));
    syncUp(db);
  };

  const handleLoadDemo = async () => {
    const demo = createClientDemoData();
    saveLocalDB(demo);
    setState(buildClientState(demo));
    setTab('diary');
  };

  const handleClearAll = async () => {
    const db = loadLocalDB();
    db.meals = [];
    db.reactions = [];
    saveLocalDB(db);
    setState(buildClientState(db));
  };

  const pendingCount = state.pendingClarifications?.length || 0;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-logo">
            <Heart size={19} fill="currentColor" />
          </div>
          <div>
            <div className="brand-title">Дневник питания</div>
            <span className="brand-sub">Дневник ГВ • {state.settings?.babyName || 'Малыш'}</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="bell-btn"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <button
            type="button"
            className="bell-btn"
            onClick={() => setShowClarifications(true)}
            title="Уточнения по блюдам"
          >
            <Bell size={19} />
            {pendingCount > 0 && <span className="bell-badge">{pendingCount}</span>}
          </button>
        </div>
      </header>

      <main className="main-content">
        {tab === 'diary' && (
          <DiaryTab
            meals={state.meals}
            reactions={state.reactions}
            pendingClarifications={state.pendingClarifications}
            onAnalyzeMeal={handleAnalyzeMeal}
            onDeleteMeal={handleDeleteMeal}
            onDeleteReaction={handleDeleteReaction}
            onOpenClarifications={() => setShowClarifications(true)}
            onOpenReactionModal={() => setShowReactionModal(true)}
            geminiConfigured={state.settings?.geminiConfigured}
          />
        )}

        {tab === 'products' && <TrafficLightTab products={state.products} />}

        {tab === 'recommendations' && (
          <RecommendationsTab
            summary={state.summary}
            geminiConfigured={state.settings?.geminiConfigured}
            onRequestAiAdvice={handleRequestAiAdvice}
          />
        )}

        {tab === 'settings' && (
          <SettingsTab
            settings={state.settings}
            theme={theme}
            onToggleTheme={(nextTheme) => {
              setTheme(nextTheme);
              syncUp(undefined, nextTheme);
            }}
            googleUser={googleUser}
            syncStatus={syncStatus}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleSignOut={handleGoogleSignOut}
            onManualSync={handleManualSync}
            onSaveSettings={handleSaveSettings}
            onLoadDemo={handleLoadDemo}
            onClearAll={handleClearAll}
          />
        )}
      </main>

      <nav className="bottom-nav">
        <div className="bottom-nav-inner">
          <button
            type="button"
            className={`nav-item ${tab === 'diary' ? 'active' : ''}`}
            onClick={() => setTab('diary')}
          >
            <BookOpen size={20} />
            <span>Дневник</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'products' ? 'active' : ''}`}
            onClick={() => setTab('products')}
          >
            <TrafficCone size={20} />
            <span>Светофор</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'recommendations' ? 'active' : ''}`}
            onClick={() => setTab('recommendations')}
          >
            <Sparkles size={20} />
            <span>Советы</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'settings' ? 'active' : ''}`}
            onClick={() => setTab('settings')}
          >
            <Settings size={20} />
            <span>Настройки</span>
          </button>
        </div>
      </nav>

      {showClarifications && (
        <ClarificationModal
          items={state.pendingClarifications}
          onResolve={handleResolveClarification}
          onClose={() => setShowClarifications(false)}
        />
      )}

      {showReactionModal && (
        <ReactionModal
          onSave={handleSaveReaction}
          onClose={() => setShowReactionModal(false)}
        />
      )}
    </div>
  );
}
