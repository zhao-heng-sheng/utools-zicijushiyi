const DEFAULT_SETTINGS = Object.freeze({ aiEnabled: true, model: '', deepThinking: false, annotateAll: false, showSynonyms: true, showEnglish: true, showRelated: true });
function sanitizeSettings(input, base) {
  const src = input && typeof input === 'object' ? input : {};
  const prev = base || DEFAULT_SETTINGS;
  return {
    aiEnabled: typeof src.aiEnabled === 'boolean' ? src.aiEnabled : prev.aiEnabled,
    model: typeof src.model === 'string' ? src.model.trim().slice(0, 160) : prev.model,
    deepThinking: typeof src.deepThinking === 'boolean' ? src.deepThinking : prev.deepThinking,
    annotateAll: typeof src.annotateAll === 'boolean' ? src.annotateAll : prev.annotateAll,
    showSynonyms: typeof src.showSynonyms === 'boolean' ? src.showSynonyms : prev.showSynonyms,
    showEnglish: typeof src.showEnglish === 'boolean' ? src.showEnglish : prev.showEnglish,
    showRelated: typeof src.showRelated === 'boolean' ? src.showRelated : prev.showRelated,
  };
}
module.exports = { DEFAULT_SETTINGS, sanitizeSettings };
