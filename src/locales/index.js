import zh from './zh';
import en from './en';

export default function getLocale(language) {
  return typeof language === 'string' && /^en(?:-US|-GB)?$/i.test(language) ? en : zh;
}
