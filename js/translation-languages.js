(function (global) {
  'use strict';

  const languages = Object.freeze([
    ['ar', 'العربية'], ['be', 'Беларуская'], ['bg', 'Български'], ['bn', 'বাংলা'], ['ca', 'Català'],
    ['cs', 'Čeština'], ['da', 'Dansk'], ['de', 'Deutsch'], ['el', 'Ελληνικά'], ['en', 'English'],
    ['en-GB', 'English (United Kingdom)'], ['es', 'Español'], ['et', 'Eesti'], ['fa', 'فارسی'], ['fi', 'Suomi'],
    ['fr', 'Français'], ['he', 'עברית'], ['hi', 'हिन्दी'], ['hr', 'Hrvatski'], ['hu', 'Magyar'],
    ['id', 'Bahasa Indonesia'], ['it', 'Italiano'], ['ja', '日本語'], ['ko', '한국어'], ['lt', 'Lietuvių'],
    ['lv', 'Latviešu'], ['ms', 'Bahasa Melayu'], ['nb', 'Norsk bokmål'], ['nl', 'Nederlands'], ['pl', 'Polski'],
    ['pt-BR', 'Português (Brasil)'], ['pt-PT', 'Português (Portugal)'], ['ro', 'Română'], ['ru', 'Русский'],
    ['sk', 'Slovenčina'], ['sl', 'Slovenščina'], ['sr', 'Српски'], ['sv', 'Svenska'], ['ta', 'தமிழ்'],
    ['th', 'ไทย'], ['tr', 'Türkçe'], ['uk', 'Українська'], ['ur', 'اردو'], ['vi', 'Tiếng Việt'],
    ['zh-Hant', '繁體中文'], ['zh-Hans', '简体中文'],
  ].map(([code, name]) => Object.freeze({ code, name })));

  global.OsuTranslationLanguages = languages;
})(globalThis);
