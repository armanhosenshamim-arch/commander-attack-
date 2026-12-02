import type { LanguageCode } from './settings';

export const LANGUAGE_OPTIONS: { code: LanguageCode; label: string; nativeLabel: string }[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'bn', label: 'Bangla', nativeLabel: 'বাংলা' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية' },
];

export type TranslationKey =
  | 'singlePlayer'
  | 'multiplayer'
  | 'settings'
  | 'profile'
  | 'controls'
  | 'gameplay'
  | 'sensitivity'
  | 'audio'
  | 'graphics'
  | 'languageAndData'
  | 'aimAssist'
  | 'autoReload'
  | 'autoPickup'
  | 'autoSprint'
  | 'vibration'
  | 'gyroscope'
  | 'buttonSize'
  | 'buttonOpacity'
  | 'customizeHud'
  | 'resetControls'
  | 'resetSettings'
  | 'resetAllLocalData'
  | 'masterVolume'
  | 'musicVolume'
  | 'sfxVolume'
  | 'voiceVolume'
  | 'graphicsQuality'
  | 'shadowQuality'
  | 'effectsQuality'
  | 'renderScale'
  | 'targetFps'
  | 'language'
  | 'cameraSens'
  | 'aimSens'
  | 'adsSens'
  | 'scopeSens'
  | 'horizontalSens'
  | 'verticalSens'
  | 'close'
  | 'cancel'
  | 'reset'
  | 'score'
  | 'scoreboard'
  | 'teamScore'
  | 'kills'
  | 'assists'
  | 'damage'
  | 'deaths'
  | 'survival'
  | 'rewards'
  | 'mvp'
  | 'highestKills'
  | 'highestDamage'
  | 'bestStealth'
  | 'resetDataQuestion';

const TRANSLATIONS: Record<LanguageCode, Record<TranslationKey, string>> = {
  en: {
    singlePlayer: 'SINGLE PLAYER',
    multiplayer: 'MULTIPLAYER',
    settings: 'SETTINGS',
    profile: 'PROFILE',
    controls: 'CONTROLS',
    gameplay: 'GAMEPLAY',
    sensitivity: 'SENSITIVITY',
    audio: 'AUDIO',
    graphics: 'GRAPHICS',
    languageAndData: 'LANGUAGE & DATA',
    aimAssist: 'Aim Assist',
    autoReload: 'Auto Reload',
    autoPickup: 'Auto Pickup',
    autoSprint: 'Auto Sprint',
    vibration: 'Haptic Vibration',
    gyroscope: 'Gyroscope Aim',
    buttonSize: 'Button Size',
    buttonOpacity: 'Button Opacity',
    customizeHud: 'Customize HUD Layout',
    resetControls: 'Reset Controls',
    resetSettings: 'Reset Settings',
    resetAllLocalData: 'RESET ALL LOCAL DATA',
    masterVolume: 'Master Volume',
    musicVolume: 'Music Volume',
    sfxVolume: 'SFX Volume',
    voiceVolume: 'Voice / Radio Volume',
    graphicsQuality: 'Graphics Quality',
    shadowQuality: 'Shadow Quality',
    effectsQuality: 'Effects Quality',
    renderScale: 'Render Resolution',
    targetFps: 'Target Frame Rate',
    language: 'Language',
    cameraSens: 'Camera Sensitivity',
    aimSens: 'Aim Sensitivity',
    adsSens: 'ADS Sensitivity',
    scopeSens: 'Scope Sensitivity',
    horizontalSens: 'Horizontal Multiplier',
    verticalSens: 'Vertical Multiplier',
    close: 'CLOSE',
    cancel: 'CANCEL',
    reset: 'RESET',
    score: 'SCORE',
    scoreboard: 'TACTICAL SCOREBOARD',
    teamScore: 'TEAM SCORE',
    kills: 'KILLS',
    assists: 'ASSISTS',
    damage: 'DAMAGE',
    deaths: 'DEATHS',
    survival: 'SURVIVAL',
    rewards: 'REWARDS',
    mvp: 'MVP',
    highestKills: 'HIGHEST KILLS',
    highestDamage: 'HIGHEST DAMAGE',
    bestStealth: 'BEST STEALTH',
    resetDataQuestion: 'Reset all local game data?',
  },
  bn: {
    singlePlayer: 'সিঙ্গেল প্লেয়ার',
    multiplayer: 'মাল্টিপ্লেয়ার',
    settings: 'সেটিংস',
    profile: 'প্রোফাইল',
    controls: 'কন্ট্রোলস',
    gameplay: 'গেমপ্লে',
    sensitivity: 'সেনসিটিভিটি',
    audio: 'অডিও',
    graphics: 'গ্রাফিক্স',
    languageAndData: 'ভাষা ও ডেটা',
    aimAssist: 'এইম অ্যাসিস্ট',
    autoReload: 'অটো রিলোড',
    autoPickup: 'অটো পিকআপ',
    autoSprint: 'অটো স্প্রিন্ট',
    vibration: 'ভাইব্রেশন',
    gyroscope: 'জাইরোস্কোপ এইম',
    buttonSize: 'বাটন সাইজ',
    buttonOpacity: 'বাটন স্বচ্ছতা',
    customizeHud: 'HUD কাস্টমাইজ করুন',
    resetControls: 'কন্ট্রোল রিসেট',
    resetSettings: 'সেটিংস রিসেট',
    resetAllLocalData: 'সব লোকাল ডেটা রিসেট',
    masterVolume: 'মাস্টার ভলিউম',
    musicVolume: 'মিউজিক ভলিউম',
    sfxVolume: 'SFX ভলিউম',
    voiceVolume: 'ভয়েস / রেডিও ভলিউম',
    graphicsQuality: 'গ্রাফিক্স কোয়ালিটি',
    shadowQuality: 'শ্যাডো কোয়ালিটি',
    effectsQuality: 'ইফেক্টস কোয়ালিটি',
    renderScale: 'রেন্ডার রেজোলিউশন',
    targetFps: 'টার্গেট FPS',
    language: 'ভাষা',
    cameraSens: 'ক্যামেরা সেনসিটিভিটি',
    aimSens: 'এইম সেনসিটিভিটি',
    adsSens: 'ADS সেনসিটিভিটি',
    scopeSens: 'স্কোপ সেনসিটিভিটি',
    horizontalSens: 'অনুভূমিক গুণক',
    verticalSens: 'উল্লম্ব গুণক',
    close: 'বন্ধ করুন',
    cancel: 'বাতিল',
    reset: 'রিসেট',
    score: 'স্কোর',
    scoreboard: 'ট্যাকটিক্যাল স্কোরবোর্ড',
    teamScore: 'টিম স্কোর',
    kills: 'কিলস',
    assists: 'অ্যাসিস্ট',
    damage: 'ড্যামেজ',
    deaths: 'ডেথস',
    survival: 'সার্ভাইভাল',
    rewards: 'রিওয়ার্ডস',
    mvp: 'এমভিপি',
    highestKills: 'সর্বোচ্চ কিল',
    highestDamage: 'সর্বোচ্চ ড্যামেজ',
    bestStealth: 'সেরা স্টেলথ',
    resetDataQuestion: 'সব লোকাল গেম ডেটা রিসেট করবেন?',
  },
  hi: {
    singlePlayer: 'सिंगल प्लेयर',
    multiplayer: 'मल्टीप्लेयर',
    settings: 'सेटिंग्स',
    profile: 'प्रोफ़ाइल',
    controls: 'कंट्रोल्स',
    gameplay: 'गेमप्ले',
    sensitivity: 'सेंसिटिविटी',
    audio: 'ऑडियो',
    graphics: 'ग्राफिक्स',
    languageAndData: 'भाषा और डेटा',
    aimAssist: 'एम असिस्ट',
    autoReload: 'ऑटो रीलोड',
    autoPickup: 'ऑटो पिकअप',
    autoSprint: 'ऑटो स्प्रिंट',
    vibration: 'वाइब्रेशन',
    gyroscope: 'जायरोस्कोप एम',
    buttonSize: 'बटन आकार',
    buttonOpacity: 'बटन पारदर्शिता',
    customizeHud: 'HUD कस्टमाइज़ करें',
    resetControls: 'कंट्रोल रीसेट',
    resetSettings: 'सेटिंग्स रीसेट',
    resetAllLocalData: 'सभी लोकल डेटा रीसेट',
    masterVolume: 'मास्टर वॉल्यूम',
    musicVolume: 'म्यूज़िक वॉल्यूम',
    sfxVolume: 'SFX वॉल्यूम',
    voiceVolume: 'वॉयस / रेडियो वॉल्यूम',
    graphicsQuality: 'ग्राफिक्स क्वालिटी',
    shadowQuality: 'शैडो क्वालिटी',
    effectsQuality: 'इफेक्ट्स क्वालिटी',
    renderScale: 'रेंडर रेज़ोल्यूशन',
    targetFps: 'टारगेट FPS',
    language: 'भाषा',
    cameraSens: 'कैमरा सेंसिटिविटी',
    aimSens: 'एम सेंसिटिविटी',
    adsSens: 'ADS सेंसिटिविटी',
    scopeSens: 'स्कोप सेंसिटिविटी',
    horizontalSens: 'हॉरिज़ॉन्टल मल्टीप्लायर',
    verticalSens: 'वर्टिकल मल्टीप्लायर',
    close: 'बंद करें',
    cancel: 'रद्द करें',
    reset: 'रीसेट',
    score: 'स्कोर',
    scoreboard: 'टैक्टिकल स्कोरबोर्ड',
    teamScore: 'टीम स्कोर',
    kills: 'किल्स',
    assists: 'असिस्ट',
    damage: 'डैमेज',
    deaths: 'डेथ्स',
    survival: 'सर्वाइवल',
    rewards: 'रिवॉर्ड्स',
    mvp: 'एमवीपी',
    highestKills: 'सर्वाधिक किल',
    highestDamage: 'सर्वाधिक डैमेज',
    bestStealth: 'सर्वश्रेष्ठ स्टील्थ',
    resetDataQuestion: 'क्या सभी लोकल गेम डेटा रीसेट करें?',
  },
  ar: {
    singlePlayer: 'لعب فردي',
    multiplayer: 'لعب جماعي',
    settings: 'الإعدادات',
    profile: 'الملف الشخصي',
    controls: 'التحكم',
    gameplay: 'أسلوب اللعب',
    sensitivity: 'الحساسية',
    audio: 'الصوت',
    graphics: 'الرسومات',
    languageAndData: 'اللغة والبيانات',
    aimAssist: 'مساعدة التصويب',
    autoReload: 'تعبئة تلقائية',
    autoPickup: 'التقاط تلقائي',
    autoSprint: 'ركض تلقائي',
    vibration: 'الاهتزاز',
    gyroscope: 'تصويب الجيروسكوب',
    buttonSize: 'حجم الأزرار',
    buttonOpacity: 'شفافية الأزرار',
    customizeHud: 'تخصيص تخطيط HUD',
    resetControls: 'إعادة ضبط التحكم',
    resetSettings: 'إعادة ضبط الإعدادات',
    resetAllLocalData: 'مسح جميع البيانات المحلية',
    masterVolume: 'الصوت الرئيسي',
    musicVolume: 'صوت الموسيقى',
    sfxVolume: 'المؤثرات الصوتية',
    voiceVolume: 'صوت الراديو / التنبيه',
    graphicsQuality: 'جودة الرسومات',
    shadowQuality: 'جودة الظلال',
    effectsQuality: 'جودة المؤثرات',
    renderScale: 'دقة العرض',
    targetFps: 'معدل الإطارات',
    language: 'اللغة',
    cameraSens: 'حساسية الكاميرا',
    aimSens: 'حساسية التصويب',
    adsSens: 'حساسية المنظار القريب',
    scopeSens: 'حساسية القناص',
    horizontalSens: 'المعامل الأفقي',
    verticalSens: 'المعامل العمودي',
    close: 'إغلاق',
    cancel: 'إلغاء',
    reset: 'إعادة ضبط',
    score: 'النقاط',
    scoreboard: 'لوحة النتائج التكتيكية',
    teamScore: 'نقاط الفريق',
    kills: 'القتلى',
    assists: 'المساعدات',
    damage: 'الضرر',
    deaths: 'الوفيات',
    survival: 'البقاء',
    rewards: 'المكافآت',
    mvp: 'أفضل لاعب',
    highestKills: 'أعلى قتل',
    highestDamage: 'أعلى ضرر',
    bestStealth: 'أفضل تسلل',
    resetDataQuestion: 'هل تريد مسح جميع بيانات اللعبة المحلية؟',
  },
};

export function t(lang: LanguageCode | undefined, key: TranslationKey): string {
  const dict = (lang && TRANSLATIONS[lang]) || TRANSLATIONS.en;
  return dict[key] ?? TRANSLATIONS.en[key] ?? key;
}
