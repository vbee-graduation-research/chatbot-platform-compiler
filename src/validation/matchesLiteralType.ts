// undefined means the contract names a type whose structure is not defined yet.
export function matchesLiteralType(value: unknown, type: string): boolean | undefined {
  const alternatives = type.split('|').map((part) => part.trim());
  if (alternatives.length > 1) {
    const results = alternatives.map((part) => matchesLiteralType(value, part));
    if (results.includes(true)) return true;
    return results.includes(undefined) ? undefined : false;
  }

  const name = alternatives[0];
  if (name.endsWith('[]')) {
    if (!Array.isArray(value)) return false;
    const results = value.map((item) => matchesLiteralType(item, name.slice(0, -2)));
    if (results.includes(false)) return false;
    return results.includes(undefined) ? undefined : true;
  }

  switch (name) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'object':
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    case 'array':
      return Array.isArray(value);
    default:
      return undefined;
  }
}
