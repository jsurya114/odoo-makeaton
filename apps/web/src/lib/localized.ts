// Picks the Hindi name when the screen is in Hindi and one exists, otherwise the English one.

export function localizedName(name: string, nameHi: string | null, language: string | undefined): string {
  return language === 'hi' && nameHi ? nameHi : name;
}
