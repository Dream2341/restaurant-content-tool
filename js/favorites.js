/* === 收藏功能工具函数（全局，所有页面可用）=== */

const _FAV_KEY = 'rcg_favorites';

function getFavorites() {
  try { return JSON.parse(localStorage.getItem(_FAV_KEY) || '[]'); }
  catch { return []; }
}

function saveFavorite(entry) {
  const favs = getFavorites();
  favs.unshift(entry);
  localStorage.setItem(_FAV_KEY, JSON.stringify(favs));
}

function deleteFavorite(id) {
  const favs = getFavorites().filter(f => f.id !== id);
  localStorage.setItem(_FAV_KEY, JSON.stringify(favs));
}

function isFavorited(id) {
  return getFavorites().some(f => f.id === id);
}

function clearFavorites() {
  localStorage.removeItem(_FAV_KEY);
}

function getFavoritesCount() {
  return getFavorites().length;
}
