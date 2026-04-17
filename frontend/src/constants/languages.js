// Import layouts
import english from "simple-keyboard-layouts/build/layouts/english";
import spanish from "simple-keyboard-layouts/build/layouts/spanish";
import french from "simple-keyboard-layouts/build/layouts/french";
import german from "simple-keyboard-layouts/build/layouts/german";
import japanese from "simple-keyboard-layouts/build/layouts/japanese";
import chinese from "simple-keyboard-layouts/build/layouts/chinese";
import hindi from "simple-keyboard-layouts/build/layouts/hindi";
import bengali from "simple-keyboard-layouts/build/layouts/bengali";
import brazilian from "simple-keyboard-layouts/build/layouts/brazilian";
import russian from "simple-keyboard-layouts/build/layouts/russian";
import italian from "simple-keyboard-layouts/build/layouts/italian";
import korean from "simple-keyboard-layouts/build/layouts/korean";

export const LAYOUT_MAP = {
  'en': english,
  'es': spanish,
  'ca': spanish,
  'fr': french,
  'de': german,
  'ja': japanese,
  'zh-cn': chinese,
  'hi': hindi,
  'bn': bengali,
  'pt': brazilian,
  'ru': russian,
  'it': italian,
  'ko': korean
};

export const COUNTRY_DATA = [
  { id: 'US', name: 'United States', languages: [{ code: 'en', name: 'English', nativeName: 'English' }] },
  { id: 'ES', name: 'Spain', languages: [{ code: 'es', name: 'Spanish', nativeName: 'Español' }, { code: 'ca', name: 'Catalan', nativeName: 'Català' }] },
  { id: 'FR', name: 'France', languages: [{ code: 'fr', name: 'French', nativeName: 'Français' }] },
  { id: 'DE', name: 'Germany', languages: [{ code: 'de', name: 'German', nativeName: 'Deutsch' }] },
  { id: 'JP', name: 'Japan', languages: [{ code: 'ja', name: 'Japanese', nativeName: '日本語 (Nihongo)' }] },
  { id: 'CN', name: 'China', languages: [{ code: 'zh-cn', name: 'Chinese (Simplified)', nativeName: '中文 (Zhōngwén)' }] },
  { id: 'IN', name: 'India', languages: [{ code: 'hi', name: 'Hindi', nativeName: 'हिन्दी (Hindī)' }, { code: 'bn', name: 'Bengali', nativeName: 'বাংলা (Bangla)' }] },
  { id: 'BR', name: 'Brazil', languages: [{ code: 'pt', name: 'Portuguese', nativeName: 'Português' }] },
  { id: 'RU', name: 'Russia', languages: [{ code: 'ru', name: 'Russian', nativeName: 'Русский (Russkiy)' }] },
  { id: 'IT', name: 'Italy', languages: [{ code: 'it', name: 'Italian', nativeName: 'Italiano' }] },
  { id: 'KR', name: 'South Korea', languages: [{ code: 'ko', name: 'Korean', nativeName: '한국어 (Hangugeo)' }] }
];

export const ALL_LANGUAGES = (() => {
  const map = new Map();
  COUNTRY_DATA.forEach(c => {
    c.languages.forEach(l => map.set(l.code, l));
  });
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
})();

export const getLayoutConfig = (langCode) => {
  try {
    const layoutMod = LAYOUT_MAP[langCode];
    if (!layoutMod) return {};
    const obj = layoutMod.default || layoutMod;
    if (!obj || !obj.layout) return {};
    return { layout: obj.layout, display: obj.display };
  } catch (e) {
    return {};
  }
};
