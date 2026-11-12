export function readRect2Crop(code, sourceKey) {
  const escaped = sourceKey.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const found = code.match(new RegExp('"'+escaped+'"\\s*:\\s*Rect2\\(([^)]+)\\)'));
  return found?.[1].split(',').map(Number);
}
