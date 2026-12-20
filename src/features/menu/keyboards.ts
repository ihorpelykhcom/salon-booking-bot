import { Keyboard } from 'grammy';
import { MENU_LABELS } from '../../shared/menu-labels.ts';

export function mainMenuKeyboard(): Keyboard {
  return new Keyboard()
    .text(MENU_LABELS.BOOK).text(MENU_LABELS.MY_APPOINTMENTS).row()
    .text(MENU_LABELS.CONTACTS)
    .resized();
}
