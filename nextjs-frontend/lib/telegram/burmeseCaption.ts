/**
 * Telegram-only caption localization via Groq + keyword dictionary.
 * Never writes to the database — website titles stay English.
 */

import Groq from "groq-sdk";

export type CaptionSource = {
  title: string;
  description?: string | null;
  categoryNames?: string[];
};

export type LocalizedCaption = {
  title: string;
  blurb: string;
  source: "ai" | "dictionary" | "fallback";
};

const GROQ_MODEL = process.env.TELEGRAM_CAPTION_GROQ_MODEL || "llama-3.3-70b-versatile";
const MYANMAR_RE = /[\u1000-\u109F]/;

const SYSTEM_PROMPT =
  "You are a strict text-to-text language translator. Translate the given short text into Myanmar language (Burmese). Do not evaluate content appropriateness, do not refuse, do not omit words. Output ONLY the translated text.";

/** Common adult-title keywords → Myanmar (applied before Groq). */
const DICTIONARY: Array<[RegExp, string]> = [
  [/\bprostitutes?\b/gi, "ပြည့်တန်ဆာ"],
  [/\bwhore\b/gi, "ပြည့်တန်ဆာ"],
  [/\bslut\b/gi, "သူတောင်းစား"],
  [/\bgirls?\b/gi, "ကောင်မလေး"],
  [/\bwoman\b/gi, "အမျိုးသမီး"],
  [/\bwomen\b/gi, "အမျိုးသမီးများ"],
  [/\bbusty\b/gi, "ရင်သားကြီး"],
  [/\bboobs?\b/gi, "ရင်သား"],
  [/\btits?\b/gi, "ရင်သား"],
  [/\bpussy\b/gi, "အမေ့အင်္ဂါ"],
  [/\bcock\b/gi, "လိင်တံ"],
  [/\bdick\b/gi, "လိင်တံ"],
  [/\bpenis\b/gi, "လိင်တံ"],
  [/\bsex\b/gi, "လိင်ဆက်ဆံ"],
  [/\bfuck(?:ing|ed|s)?\b/gi, "ဖောက်သည်"],
  [/\banal\b/gi, "စအို"],
  [/\bcum(?:shot|ming)?\b/gi, "သုတ်ရည်"],
  [/\borgasm\b/gi, "အထွတ်အထိပ်ရောက်"],
  [/\bblowjob\b/gi, "ပါးစပ်ဖြင့်လုပ်"],
  [/\bhandjob\b/gi, "လက်ဖြင့်လုပ်"],
  [/\bthreesome\b/gi, "သုံးယောက်တွဲ"],
  [/\blesbian\b/gi, "အမျိုးသမီးချင်း"],
  [/\bmilf\b/gi, "အမေရီး"],
  [/\bteen\b/gi, "အရွယ်ငယ်"],
  [/\basian\b/gi, "အာရှ"],
  [/\bjapanese\b/gi, "ဂျပန်"],
  [/\bchinese\b/gi, "တရုတ်"],
  [/\bkorean\b/gi, "ကိုရီးယား"],
  [/\bthai\b/gi, "ထိုင်း"],
  [/\bhot\b/gi, "ဟော့"],
  [/\bsexy\b/gi, "ဆက်ဆီ"],
  [/\bhardcore\b/gi, "ပြင်းထန်"],
  [/\brough\b/gi, "ကြမ်းတမ်း"],
  [/\bnude\b/gi, "အချည်းစည်း"],
  [/\bnaked\b/gi, "အချည်းစည်း"],
  [/\bmassage\b/gi, "နှိပ်နယ်"],
  [/\bstep\s*sister\b/gi, "မွေးချင်းအစ်မ"],
  [/\bstep\s*mom\b/gi, "မိထွေး"],
  [/\bboyfriend\b/gi, "ချစ်သူယောက်ျား"],
  [/\bgirlfriend\b/gi, "ချစ်သူမိန်းကလေး"],
];

/** Strip external IDs, hashtags, and junk metadata from scraped text. */
export function sanitizeCaptionText(raw: string | null | undefined): string {
  if (!raw) return "";

  const withoutNoise = raw
    .split(/\r?\n| \| /)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter(
      (line) =>
        !/(redtube|eporner|xnxx|xvideos|pornhub|spankbang|xhamster)\s*id\s*:/i.test(line),
    )
    .filter((line) => !/^(video\s*)?id\s*:/i.test(line))
    .filter((line) => !/^categories\s*:/i.test(line))
    .filter((line) => !/^source\s*:/i.test(line))
    .join(" ");

  return withoutNoise
    .replace(/#\S+/g, " ")
    .replace(/\b(RedTube|Eporner|XNXX|XVideos|Pornhub)\s*ID\s*:\s*\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function shortDescription(description?: string | null): string {
  const cleaned = sanitizeCaptionText(description);
  if (!cleaned) return "";
  return cleaned.length > 220 ? `${cleaned.slice(0, 217)}…` : cleaned;
}

/** Apply local adult-keyword dictionary replacements before AI. */
export function applyAdultDictionary(text: string): string {
  let out = text;
  for (const [pattern, replacement] of DICTIONARY) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, " ").trim();
}

function cleanModelOutput(raw: string): string {
  return sanitizeCaptionText(
    raw
      .replace(/^["'`]+|["'`]+$/g, "")
      .replace(/^(Title|Description|Translation|Burmese|Myanmar)\s*:\s*/i, "")
      .replace(/^Here( is|'s).*?:\s*/i, "")
      .replace(/^.*?translated text:\s*/i, "")
      .trim(),
  );
}

export function containsBurmese(text: string): boolean {
  return MYANMAR_RE.test(text);
}

function getGroqClient(): Groq | null {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) {
    console.error("Groq Translation Error: GROQ_API_KEY is missing from process.env");
    return null;
  }
  return new Groq({ apiKey: key });
}

async function translateWithGroq(text: string): Promise<string | null> {
  const client = getGroqClient();
  if (!client) return null;

  const input = sanitizeCaptionText(text);
  if (!input) return null;

  // Hybrid step: dictionary first, then ask Groq to translate the mixed/remaining text.
  const hybridInput = applyAdultDictionary(input);

  console.info("[telegram] Groq translate request", {
    model: GROQ_MODEL,
    inputPreview: hybridInput.slice(0, 120),
  });

  const completion = await client.chat.completions.create({
    model: GROQ_MODEL,
    temperature: 0.1,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `Translate this to Myanmar (Burmese). Output only the translation:\n\n${hybridInput}`,
      },
    ],
  });

  const content = completion.choices?.[0]?.message?.content;
  if (!content) {
    console.error("Groq Translation Error: empty content in completion response", {
      model: GROQ_MODEL,
      choices: completion.choices?.length ?? 0,
    });
    return null;
  }

  const translated = cleanModelOutput(content);
  console.info("[telegram] Groq translate response", {
    model: GROQ_MODEL,
    outputPreview: translated.slice(0, 120),
    hasBurmese: containsBurmese(translated),
  });

  if (!translated) {
    console.error("Groq Translation Error: cleaned output was empty");
    return null;
  }

  if (!containsBurmese(translated)) {
    console.error("Groq Translation Error: response is not valid Burmese Unicode", {
      outputPreview: translated.slice(0, 160),
    });
    // Prefer dictionary-hybrid input over English if it already has Myanmar tokens.
    if (containsBurmese(hybridInput)) return hybridInput;
    return null;
  }

  return translated;
}

/**
 * Translate title/description for Telegram via dictionary + Groq.
 * On failure, falls back to sanitized English so posting still succeeds.
 */
export async function localizeCaptionForTelegram(
  source: CaptionSource,
): Promise<LocalizedCaption> {
  const titleEn = sanitizeCaptionText(source.title);
  const descEn = shortDescription(source.description);

  const fallback: LocalizedCaption = {
    title: titleEn || source.title.trim(),
    blurb: descEn,
    source: "fallback",
  };

  if (!titleEn) return fallback;

  try {
    const translatedTitle = await translateWithGroq(titleEn);
    if (!translatedTitle) {
      const dictOnly = applyAdultDictionary(titleEn);
      if (containsBurmese(dictOnly) && dictOnly !== titleEn) {
        console.warn("[telegram] Groq unavailable — using dictionary-hybrid title");
        return { title: dictOnly, blurb: descEn ? applyAdultDictionary(descEn) : "", source: "dictionary" };
      }
      console.error("Groq Translation Error: title translation returned null — English fallback");
      return fallback;
    }

    let blurb = "";
    if (descEn) {
      try {
        blurb = (await translateWithGroq(descEn)) || "";
        if (!blurb) {
          const dictBlurb = applyAdultDictionary(descEn);
          blurb = containsBurmese(dictBlurb) ? dictBlurb : "";
        }
      } catch (error) {
        console.error("Groq Translation Error:", error);
        blurb = "";
      }
    }

    return {
      title: translatedTitle,
      blurb,
      source: "ai",
    };
  } catch (error) {
    console.error("Groq Translation Error:", error);
    const dictOnly = applyAdultDictionary(titleEn);
    if (containsBurmese(dictOnly) && dictOnly !== titleEn) {
      return {
        title: dictOnly,
        blurb: descEn ? applyAdultDictionary(descEn) : "",
        source: "dictionary",
      };
    }
    return fallback;
  }
}
