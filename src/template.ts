// The callback sees only placeholders from the original template, never inserted data.
export function replaceVariables(text: string, resolve: (name: string) => string) {
  return text.replace(/\{\{([^{}]*)\}\}/g, (_, name: string) => resolve(name.trim()));
}

export function renderTemplate(text: string, variables: Readonly<Record<string, string>>) {
  return replaceVariables(text, (name) => {
    if (!Object.hasOwn(variables, name)) throw new Error('Missing template variable.');
    return variables[name];
  });
}
