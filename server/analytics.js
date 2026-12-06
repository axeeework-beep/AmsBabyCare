export function computeProductStats(meals, reactions, windowHours = 48) {
  const windowMs = windowHours * 3600 * 1000;
  const minDelayMs = 1 * 3600 * 1000; // reactions typically start at least ~1h after mom eats

  const productMap = new Map();

  for (const meal of meals) {
    const mealTime = new Date(meal.timestamp).getTime();
    if (Number.isNaN(mealTime)) continue;

    // Find reactions within [1h, windowHours] after this meal
    const linkedReactions = reactions.filter((r) => {
      const rTime = new Date(r.timestamp).getTime();
      const diff = rTime - mealTime;
      return diff >= minDelayMs && diff <= windowMs;
    });

    const seenInThisMeal = new Set();

    for (const ing of meal.ingredients || []) {
      const key = (ing.normalizedName || ing.name || '').trim().toLowerCase();
      if (!key || seenInThisMeal.has(key)) continue;
      seenInThisMeal.add(key);

      if (!productMap.has(key)) {
        productMap.set(key, {
          key,
          name: ing.name || key,
          category: ing.category || 'другое',
          commonAllergen: Boolean(ing.commonAllergen),
          totalExposures: 0,
          cleanExposures: 0,
          reactionExposures: 0,
          severeReactions: 0,
          lastEaten: meal.timestamp,
          linkedReactions: [],
        });
      }

      const entry = productMap.get(key);
      entry.totalExposures += 1;
      if (new Date(meal.timestamp) > new Date(entry.lastEaten)) {
        entry.lastEaten = meal.timestamp;
      }
      if (ing.commonAllergen) entry.commonAllergen = true;

      if (linkedReactions.length > 0) {
        entry.reactionExposures += 1;
        for (const lr of linkedReactions) {
          if (lr.severity === 'severe') entry.severeReactions += 1;
          if (!entry.linkedReactions.some((x) => x.id === lr.id)) {
            entry.linkedReactions.push({
              id: lr.id,
              label: lr.label,
              severity: lr.severity,
              timestamp: lr.timestamp,
            });
          }
        }
      } else {
        entry.cleanExposures += 1;
      }
    }
  }

  const products = Array.from(productMap.values()).map((p) => {
    const reactionRate = p.totalExposures > 0 ? p.reactionExposures / p.totalExposures : 0;
    const riskScore = Math.round(reactionRate * 100);

    let status = 'testing';
    let statusLabel = 'Мало данных';
    let recommendation = 'Продолжайте наблюдение. Нужно минимум 3 приёма без реакций для уверенности.';

    if (
      (p.reactionExposures >= 2 && reactionRate >= 0.45) ||
      (p.severeReactions >= 1 && p.cleanExposures === 0)
    ) {
      status = 'danger';
      statusLabel = 'Вероятный аллерген';
      recommendation = `Высокая связь с реакциями (${p.reactionExposures} из ${p.totalExposures} раз). Рекомендуется временно исключить на 2–3 недели и обсудить с педиатром.`;
    } else if (p.reactionExposures >= 1) {
      status = 'caution';
      statusLabel = 'Быть осторожнее';
      recommendation = `Встречался перед реакцией (${p.reactionExposures} из ${p.totalExposures} раз). Попробуйте временно убрать на 5–7 дней, затем проверить в небольшом количестве отдельно.`;
    } else if (p.cleanExposures >= 3) {
      status = 'safe';
      statusLabel = 'Можно смело';
      recommendation = `Отличная переносимость: ${p.cleanExposures} приёмов без каких-либо реакций у малыша.`;
    } else if (p.commonAllergen) {
      status = 'caution';
      statusLabel = 'Под наблюдением';
      recommendation = `Частый пищевой аллерген. Пока реакций нет (${p.cleanExposures} из 3 проверок), вводите аккуратно.`;
    }

    return {
      ...p,
      reactionRate: Number(reactionRate.toFixed(2)),
      riskScore,
      status,
      statusLabel,
      recommendation,
    };
  });

  // Sort: danger -> caution -> testing -> safe
  const order = { danger: 0, caution: 1, testing: 2, safe: 3 };
  products.sort((a, b) => {
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    return b.totalExposures - a.totalExposures;
  });

  return products;
}

export function getPendingClarifications(meals) {
  const pending = [];
  for (const meal of meals) {
    for (const item of meal.uncertainItems || []) {
      if (!item.resolved) {
        pending.push({
          mealId: meal.id,
          mealTimestamp: meal.timestamp,
          dishName: meal.dishName,
          ...item,
        });
      }
    }
  }
  return pending;
}

export function buildSummaryRecommendations(products, pendingClarifications, reactions) {
  const danger = products.filter((p) => p.status === 'danger');
  const caution = products.filter((p) => p.status === 'caution');
  const safe = products.filter((p) => p.status === 'safe');

  return {
    generatedAt: new Date().toISOString(),
    overview:
      products.length === 0
        ? 'Начните записывать приёмы пищи голосом или по фото, чтобы система начала анализировать переносимость продуктов.'
        : `Проанализировано продуктов: ${products.length}. Безопасных: ${safe.length}, под наблюдением: ${caution.length}, вероятных аллергенов: ${danger.length}.`,
    avoidNow: danger.map((p) => ({
      name: p.name,
      reason: p.recommendation,
    })),
    beCareful: caution.map((p) => ({
      name: p.name,
      reason: p.recommendation,
    })),
    safeToEat: safe.map((p) => ({
      name: p.name,
      reason: p.recommendation,
    })),
    pendingCount: pendingClarifications.length,
    recentReactionsCount: reactions.filter(
      (r) => Date.now() - new Date(r.timestamp).getTime() <= 7 * 24 * 3600 * 1000
    ).length,
  };
}
