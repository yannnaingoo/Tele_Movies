export const UI_THEMES = [
  "modern-dark",
  "netflix",
  "minimal",
  "compact-grid",
  "card-feed",
] as const;
export type UiTheme = (typeof UI_THEMES)[number];

export const LAYOUT_STYLES = [
  "modern_grid",
  "netflix_slider",
  "minimal_compact",
  "compact_grid",
  "card_feed",
] as const;
export type LayoutStyle = (typeof LAYOUT_STYLES)[number];

export const NAV_STYLES = ["top_bar", "top_dropdown", "side_sidebar", "top_drawer"] as const;
export type NavStyle = (typeof NAV_STYLES)[number];

export type UiSettings = {
  theme: UiTheme;
  layoutStyle: LayoutStyle;
  navStyle: NavStyle;
  primaryColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  mutedTextColor: string;
};

export type UiColorPalette = {
  id: string;
  label: string;
  primaryColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  mutedTextColor: string;
};

export type LayoutPackage = {
  id: LayoutStyle;
  layoutStyle: LayoutStyle;
  navStyle: NavStyle;
  theme: UiTheme;
  label: string;
  shortLabel: string;
  description: string;
  bullets: string[];
};

export const DEFAULT_UI_SETTINGS: UiSettings = {
  theme: "modern-dark",
  layoutStyle: "modern_grid",
  navStyle: "top_drawer",
  primaryColor: "#f59e0b",
  backgroundColor: "#0b0f19",
  surfaceColor: "#111827",
  textColor: "#f9fafb",
  mutedTextColor: "#9ca3af",
};

/** Combined layout + navigation presets shown in admin (Themes 1–5). */
export const LAYOUT_PACKAGES: LayoutPackage[] = [
  {
    id: "modern_grid",
    layoutStyle: "modern_grid",
    navStyle: "top_drawer",
    theme: "modern-dark",
    shortLabel: "Theme 1",
    label: "Theme 1: Default Layout",
    description: "Clean responsive video grid with simplified top nav and category drawer.",
    bullets: [
      "Logo · Home · Search · Menu drawer",
      "4–6 column responsive grid",
      "Infinite scroll browse",
    ],
  },
  {
    id: "minimal_compact",
    layoutStyle: "minimal_compact",
    navStyle: "top_drawer",
    theme: "minimal",
    shortLabel: "Theme 2",
    label: "Theme 2: Compact List",
    description: "High-contrast compact feed for fast scanning.",
    bullets: [
      "Single / two-column compact rows",
      "Drawer categories menu",
      "Infinite scroll browse",
    ],
  },
  {
    id: "netflix_slider",
    layoutStyle: "netflix_slider",
    navStyle: "top_drawer",
    theme: "netflix",
    shortLabel: "Theme 3",
    label: "Theme 3: Featured Layout",
    description: "Horizontal category rows for a streaming-style browse experience.",
    bullets: [
      "Category grouped sliders",
      "No cluttered chip bar",
      "Drawer categories menu",
    ],
  },
  {
    id: "compact_grid",
    layoutStyle: "compact_grid",
    navStyle: "top_drawer",
    theme: "compact-grid",
    shortLabel: "Theme 4",
    label: "Theme 4: Minimalist Compact Grid",
    description: "Ultra-clean high-density dark grid — no hero banner.",
    bullets: [
      "4–6 columns desktop · 2 on mobile",
      "Crisp 2-line titles + meta",
      "Hover zoom on thumbnails",
    ],
  },
  {
    id: "card_feed",
    layoutStyle: "card_feed",
    navStyle: "top_drawer",
    theme: "card-feed",
    shortLabel: "Theme 5",
    label: "Theme 5: Modern Card Feed",
    description: "Soft rounded cards with structured metadata — no hero banner.",
    bullets: [
      "3–4 columns desktop · 1–2 mobile",
      "Category pill on thumbnails",
      "Rounded zinc card containers",
    ],
  },
];

/** @deprecated Prefer LAYOUT_PACKAGES */
export const UI_THEME_OPTIONS = LAYOUT_PACKAGES.map((pkg) => ({
  id: pkg.theme,
  label: pkg.label,
  description: pkg.description,
}));

export const UI_COLOR_PALETTES: UiColorPalette[] = [
  {
    id: "amber-dark",
    label: "Cinema Amber",
    primaryColor: "#f59e0b",
    backgroundColor: "#0b0f19",
    surfaceColor: "#111827",
    textColor: "#f9fafb",
    mutedTextColor: "#9ca3af",
  },
  {
    id: "netflix-red",
    label: "Netflix Red",
    primaryColor: "#e50914",
    backgroundColor: "#0f0f0f",
    surfaceColor: "#1a1a1a",
    textColor: "#ffffff",
    mutedTextColor: "#b3b3b3",
  },
  {
    id: "midnight-navy",
    label: "Midnight Navy",
    primaryColor: "#38bdf8",
    backgroundColor: "#0b1220",
    surfaceColor: "#111827",
    textColor: "#f8fafc",
    mutedTextColor: "#94a3b8",
  },
  {
    id: "charcoal-rose",
    label: "Charcoal Rose",
    primaryColor: "#fb7185",
    backgroundColor: "#121212",
    surfaceColor: "#1e1e1e",
    textColor: "#f5f5f5",
    mutedTextColor: "#a3a3a3",
  },
  {
    id: "pitch-emerald",
    label: "Pitch Emerald",
    primaryColor: "#34d399",
    backgroundColor: "#050505",
    surfaceColor: "#141414",
    textColor: "#fafafa",
    mutedTextColor: "#9ca3af",
  },
];

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

export function isHexColor(value: string): boolean {
  return HEX_RE.test(value.trim());
}

function asLayoutStyle(value: unknown): LayoutStyle | null {
  const raw = String(value ?? "");
  return (LAYOUT_STYLES as readonly string[]).includes(raw) ? (raw as LayoutStyle) : null;
}

function asNavStyle(value: unknown): NavStyle | null {
  const raw = String(value ?? "");
  return (NAV_STYLES as readonly string[]).includes(raw) ? (raw as NavStyle) : null;
}

function layoutFromLegacyTheme(theme: UiTheme): { layoutStyle: LayoutStyle; navStyle: NavStyle } {
  if (theme === "netflix") return { layoutStyle: "netflix_slider", navStyle: "top_drawer" };
  if (theme === "minimal") return { layoutStyle: "minimal_compact", navStyle: "top_drawer" };
  if (theme === "compact-grid") return { layoutStyle: "compact_grid", navStyle: "top_drawer" };
  if (theme === "card-feed") return { layoutStyle: "card_feed", navStyle: "top_drawer" };
  return { layoutStyle: "modern_grid", navStyle: "top_drawer" };
}

export function packageForLayout(layoutStyle: LayoutStyle): LayoutPackage {
  return LAYOUT_PACKAGES.find((p) => p.layoutStyle === layoutStyle) ?? LAYOUT_PACKAGES[0];
}

export function normalizeUiSettings(input: Partial<Record<string, unknown>> | null | undefined): UiSettings {
  const themeRaw = String(input?.theme ?? DEFAULT_UI_SETTINGS.theme);
  let theme = (UI_THEMES as readonly string[]).includes(themeRaw)
    ? (themeRaw as UiTheme)
    : DEFAULT_UI_SETTINGS.theme;

  const layoutFromInput =
    asLayoutStyle(input?.layoutStyle) ?? asLayoutStyle(input?.layout_style);
  const navFromInput = asNavStyle(input?.navStyle) ?? asNavStyle(input?.nav_style);

  let layoutStyle = layoutFromInput ?? layoutFromLegacyTheme(theme).layoutStyle;
  // Prefer unified drawer nav for the simplified chrome.
  let navStyle: NavStyle = navFromInput ?? "top_drawer";
  if (navStyle !== "top_drawer" && !navFromInput) {
    navStyle = packageForLayout(layoutStyle).navStyle;
  }

  if (layoutFromInput) {
    theme = packageForLayout(layoutStyle).theme;
    if (!navFromInput) navStyle = packageForLayout(layoutStyle).navStyle;
  }

  const pickColor = (camel: string, snake: string, fallback: string) => {
    const value = String(input?.[camel] ?? input?.[snake] ?? fallback).trim();
    return isHexColor(value) ? value.toLowerCase() : fallback;
  };

  let primaryColor = pickColor("primaryColor", "primary_color", DEFAULT_UI_SETTINGS.primaryColor);
  let backgroundColor = pickColor(
    "backgroundColor",
    "background_color",
    DEFAULT_UI_SETTINGS.backgroundColor,
  );
  let surfaceColor = pickColor("surfaceColor", "surface_color", DEFAULT_UI_SETTINGS.surfaceColor);
  let textColor = pickColor("textColor", "text_color", DEFAULT_UI_SETTINGS.textColor);
  let mutedTextColor = pickColor(
    "mutedTextColor",
    "muted_text_color",
    DEFAULT_UI_SETTINGS.mutedTextColor,
  );

  // Lift the previous zinc "Amber Dark" defaults to the cinema palette.
  if (backgroundColor === "#09090b" && surfaceColor === "#18181b") {
    backgroundColor = DEFAULT_UI_SETTINGS.backgroundColor;
    surfaceColor = DEFAULT_UI_SETTINGS.surfaceColor;
    if (textColor === "#fafafa") textColor = DEFAULT_UI_SETTINGS.textColor;
    if (mutedTextColor === "#a1a1aa") mutedTextColor = DEFAULT_UI_SETTINGS.mutedTextColor;
  }

  return {
    theme,
    layoutStyle,
    navStyle,
    primaryColor,
    backgroundColor,
    surfaceColor,
    textColor,
    mutedTextColor,
  };
}

export function uiSettingsToCssVars(settings: UiSettings): Record<string, string> {
  const cinemaSurface = settings.surfaceColor.toLowerCase() === "#111827";
  return {
    "--color-primary": settings.primaryColor,
    "--color-bg": settings.backgroundColor,
    "--color-card-bg": settings.surfaceColor,
    "--color-surface": settings.surfaceColor,
    "--color-text": settings.textColor,
    "--color-muted": settings.mutedTextColor,
    "--color-border": cinemaSurface ? "#1f2937" : mixHex(settings.surfaceColor, "#1f2937", 0.55),
    "--color-primary-soft": hexToRgba(settings.primaryColor, 0.16),
    "--color-telegram": "#229ed9",
    "--color-download": "#10b981",
  };
}

export function uiSettingsStyleAttribute(settings: UiSettings): string {
  return Object.entries(uiSettingsToCssVars(settings))
    .map(([key, value]) => `${key}: ${value}`)
    .join("; ");
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mixHex(a: string, b: string, amount: number): string {
  const left = hexToRgb(a);
  const right = hexToRgb(b);
  const t = Math.min(1, Math.max(0, amount));
  const channel = (x: number, y: number) => Math.round(x + (y - x) * t);
  const r = channel(left.r, right.r).toString(16).padStart(2, "0");
  const g = channel(left.g, right.g).toString(16).padStart(2, "0");
  const bl = channel(left.b, right.b).toString(16).padStart(2, "0");
  return `#${r}${g}${bl}`;
}
