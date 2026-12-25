// undefined means more schema information is needed to establish compatibility.
export function isTypeAssignable(source: string, target: string): boolean | undefined {
  const sources = source.split('|').map((part) => part.trim());
  const targets = target.split('|').map((part) => part.trim());
  const results = sources.map((from) => {
    const matches = targets.map((to) => compareTypes(from, to));
    if (matches.includes(true)) return true;
    return matches.includes(undefined) ? undefined : false;
  });
  // Every possible source type must be accepted by the target union.
  if (results.includes(false)) return false;
  return results.includes(undefined) ? undefined : true;
}

function compareTypes(source: string, target: string): boolean | undefined {
  if (source === target) return true;
  const sourceArray = source === 'array' || source.endsWith('[]');
  const targetArray = target === 'array' || target.endsWith('[]');
  if (sourceArray && targetArray) {
    if (target === 'array') return true;
    if (source === 'array') return undefined;
    return isTypeAssignable(source.slice(0, -2), target.slice(0, -2));
  }
  const primitives = ['string', 'number', 'boolean', 'object'];
  if ((sourceArray || primitives.includes(source)) && (targetArray || primitives.includes(target)))
    return false;
  // Named types such as AIMessage and Session have no structural definitions yet.
  return undefined;
}
