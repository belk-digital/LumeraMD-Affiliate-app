/** The banner colours an admin can pick. Shared by the email itself and the library thumbnails. */
export const THEMES = [
  { key: "indigo", label: "Indigo", background: "#4338ca", text: "#ffffff", accent: "#4f46e5", footer: "#4338ca", darkLogo: false },
  { key: "navy", label: "Navy", background: "#17324e", text: "#ffffff", accent: "#17324e", footer: "#17324e", darkLogo: false },
  { key: "cream", label: "Cream", background: "#f6efe3", text: "#17324e", accent: "#17324e", footer: "#17324e", darkLogo: true },
  { key: "sky", label: "Sky", background: "#e5eefc", text: "#17324e", accent: "#17324e", footer: "#17324e", darkLogo: true },
] as const;

export type ThemeKey = (typeof THEMES)[number]["key"];

export const themeFor = (key: string | null | undefined) => THEMES.find((t) => t.key === key) ?? THEMES[0];
