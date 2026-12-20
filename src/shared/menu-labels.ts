export const MENU_LABELS = Object.freeze({
  BOOK: 'Записатися',
  MY_APPOINTMENTS: 'Мої записи',
  CONTACTS: 'Контакти',
} as const);

export const ALL_MENU_LABELS: readonly string[] = Object.freeze(Object.values(MENU_LABELS));
