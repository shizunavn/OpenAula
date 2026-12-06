import {content} from './content.mjs';

// Pre-rename key kept so returning visitors retain their language preference.
const storageKey = 'openhero68.landing.language';
export function storedLanguage(storage) {
  try {return storage.getItem(storageKey) === 'vi' ? 'vi' : 'en';} catch {return 'en';}
}

export function setLanguage(language) {
  const lang = language === 'vi' ? 'vi' : 'en';
  const strings = content[lang];
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(element => {
    const key = element.dataset.i18n;
    if (strings[key]) element.textContent = strings[key];
  });
  document.querySelectorAll('[data-i18n-aria]').forEach(element => {
    const key = element.dataset.i18nAria;
    if (strings[key]) element.setAttribute('aria-label', strings[key]);
  });
  document.querySelectorAll('[data-i18n-alt]').forEach(element => {
    const key = element.dataset.i18nAlt;
    if (strings[key]) element.alt = strings[key];
  });
  document.querySelectorAll('[data-language]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.language === lang));
  });
  document.title = strings.pageTitle;
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.content = strings.pageDescription;
  const activeImage = document.querySelector('.lightbox img');
  const sourceImage = activeImage
    ? document.querySelector(`[data-lightbox][href="${activeImage.dataset.source ?? ''}"] img`)
    : null;
  if (sourceImage) activeImage.alt = sourceImage.alt;
  try {localStorage.setItem(storageKey, lang);} catch { /* Storage access may be restricted. */ }
}

document.documentElement.classList.add('js');

let saved = 'en';
try {saved = storedLanguage(localStorage);} catch { /* Storage access may be denied. */ }
setLanguage(saved);

document.querySelectorAll('[data-language]').forEach(button => {
  button.addEventListener('click', () => setLanguage(button.dataset.language));
});

const menuButton = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#navigation');
function closeMenu() {
  if (!menuButton || !navigation) return;
  menuButton.setAttribute('aria-expanded', 'false');
  navigation.classList.remove('is-open');
}
if (menuButton && navigation) {
  menuButton.addEventListener('click', () => {
    const open = menuButton.getAttribute('aria-expanded') !== 'true';
    menuButton.setAttribute('aria-expanded', String(open));
    navigation.classList.toggle('is-open', open);
  });
  navigation.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (menuButton.getAttribute('aria-expanded') === 'true') menuButton.focus();
      closeMenu();
    }
  });
  matchMedia('(min-width: 601px)').addEventListener('change', closeMenu);
}

// Keep hardware demo playback focused on one clip at a time.
document.querySelectorAll('.video-demo video').forEach(video => {
  video.addEventListener('play', () => {
    document.querySelectorAll('.video-demo video').forEach(other => {
      if (other !== video) other.pause();
    });
  });
});

const dialog = document.querySelector('.lightbox');
let imageTrigger;
if (dialog && typeof dialog.showModal === 'function') {
  document.querySelectorAll('[data-lightbox]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      imageTrigger = link;
      const image = dialog.querySelector('img');
      const thumb = link.querySelector('img');
      if (!image || !thumb) return;
      image.src = link.href;
      image.dataset.source = link.getAttribute('href') ?? '';
      image.alt = thumb.alt;
      dialog.showModal();
      document.body.classList.add('lightbox-open');
    });
  });
  const closeButton = dialog.querySelector('button');
  if (closeButton) closeButton.addEventListener('click', () => dialog.close());
  let pressedBackdrop = false;
  dialog.addEventListener('pointerdown', event => {pressedBackdrop = event.target === dialog;});
  dialog.addEventListener('click', event => {
    if (event.target === dialog && pressedBackdrop) dialog.close();
    pressedBackdrop = false;
  });
  dialog.addEventListener('close', () => {
    document.body.classList.remove('lightbox-open');
    imageTrigger?.focus({preventScroll: true});
  });
}

const revealItems = [...document.querySelectorAll('.reveal')];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
function revealInView() {
  const cutoff = window.innerHeight + 140;
  for (const item of revealItems) {
    if (!item.classList.contains('is-visible') && item.getBoundingClientRect().top <= cutoff) {
      item.classList.add('is-visible');
    }
  }
}
if (reduceMotion || !('IntersectionObserver' in window)) {
  revealItems.forEach(item => item.classList.add('is-visible'));
} else {
  const observer = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      }
    },
    {rootMargin: '120px 0px 140px 0px', threshold: 0}
  );
  revealItems.forEach(item => observer.observe(item));
  revealInView();
  window.addEventListener('scroll', revealInView, {passive: true});
}
