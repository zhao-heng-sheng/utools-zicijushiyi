const DEFAULT_SETTINGS = Object.freeze({ aiEnabled: true, model: '', deepThinking: false, annotateAll: false });
function sanitizeSettings(input, base) {
  const src = input && typeof input === 'object' ? input : {};
  const prev = base || DEFAULT_SETTINGS;
  return {
    aiEnabled: typeof src.aiEnabled === 'boolean' ? src.aiEnabled : prev.aiEnabled,
    model: typeof src.model === 'string' ? src.model.trim().slice(0, 160) : prev.model,
    deepThinking: typeof src.deepThinking === 'boolean' ? src.deepThinking : prev.deepThinking,
    annotateAll: typeof src.annotateAll === 'boolean' ? src.annotateAll : prev.annotateAll,
  };
}
module.exports = { DEFAULT_SETTINGS, sanitizeSettings };