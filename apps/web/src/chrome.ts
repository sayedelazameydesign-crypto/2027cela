// Shared page chrome for every page of the site (progressive enhancement).
//
// The "Print Atelier" layout (sticky header, mobile disclosure, scroll
// reveal, footer wordmark, WhatsApp/email anchors) is identical on the
// homepage and on every sub-page, so the behaviour that supports it lives
// here instead of in main.ts. main.ts still calls initChrome() for the
// homepage; the sub-pages load this module on its own.
//
// Everything in this file is an enhancement: without JS the header, the
// navigation links, and the contact anchors all work exactly as before.

import siteConfig from '../site.config.json';

// Public contact values (embedded in the bundle, so they are NOT secrets).
// apps/web/site.config.json is the single source for the static HTML, JSON-LD,
// sitemap/robots output, and these runtime defaults. A VITE_* build variable,
// when present (including explicitly empty), overrides the config value:
// empty disables that channel instead of silently falling back to a default.
export const WHATSAPP_NUMBER: string = (
  import.meta.env.VITE_WHATSAPP_NUMBER ?? siteConfig.whatsappNumber
).replace(/\D/g, '');
export const CONTACT_EMAIL: string = (
  import.meta.env.VITE_CONTACT_EMAIL ?? siteConfig.email
).trim();

/** Keep static WhatsApp/email anchors in sync with the effective build config. */
function syncStaticContactLinks(): void {
  document.querySelectorAll<HTMLAnchorElement>('[data-whatsapp-link]').forEach((a) => {
    if (WHATSAPP_NUMBER.length < 7) {
      a.hidden = true;
      a.removeAttribute('href');
      a.setAttribute('aria-disabled', 'true');
    } else {
      a.href = `https://wa.me/${WHATSAPP_NUMBER}`;
      a.removeAttribute('aria-disabled');
    }
  });
  document.querySelectorAll<HTMLAnchorElement>('[data-contact-email]').forEach((a) => {
    if (!CONTACT_EMAIL) {
      a.hidden = true;
      a.removeAttribute('href');
      a.setAttribute('aria-disabled', 'true');
    } else {
      a.href = `mailto:${CONTACT_EMAIL}`;
      if (a.textContent.includes('@')) a.textContent = CONTACT_EMAIL;
      a.removeAttribute('aria-disabled');
    }
  });
}

/**
 * Scroll reveal. Everything is fully visible without JS: adding .reveal-on
 * here only enables the hidden start state for .reveal items, which the
 * observer then animates in (CSS honors prefers-reduced-motion).
 */
function initReveal(): void {
  const revealEls = document.querySelectorAll<HTMLElement>('.reveal');
  if (revealEls.length === 0 || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('reveal-on');
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.12 },
  );
  revealEls.forEach((node) => io.observe(node));
}

/**
 * Header polish: the mobile disclosure, a scrolled elevation state, and an
 * active-section cue. The navigation markup is shared with the homepage, so
 * the same script drives it on every page.
 */
function initHeader(): void {
  const header = document.querySelector<HTMLElement>('.site-header');
  const primaryNav = document.getElementById('primary-nav');
  const navToggle = document.querySelector<HTMLButtonElement>('.nav-toggle');

  function closeNav(returnFocus = false): void {
    if (!navToggle || !primaryNav) return;
    navToggle.setAttribute('aria-expanded', 'false');
    primaryNav.classList.remove('is-open');
    if (returnFocus) navToggle.focus();
  }

  navToggle?.addEventListener('click', () => {
    if (!primaryNav) return;
    const isOpen = navToggle.getAttribute('aria-expanded') === 'true';
    navToggle.setAttribute('aria-expanded', String(!isOpen));
    primaryNav.classList.toggle('is-open', !isOpen);
  });

  primaryNav?.querySelectorAll<HTMLAnchorElement>('a').forEach((link) => {
    link.addEventListener('click', () => closeNav());
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && navToggle?.getAttribute('aria-expanded') === 'true') {
      closeNav(true);
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 900) closeNav();
  });

  if (header) {
    const updateHeader = (): void => {
      header.classList.toggle('is-scrolled', window.scrollY > 12);
    };
    updateHeader();
    window.addEventListener('scroll', updateHeader, { passive: true });
  }

  // Highlight the section currently in view. Only same-document anchors are
  // watched; sub-pages link back to the homepage sections, so there is
  // nothing to highlight there.
  const sectionLinks = Array.from(
    document.querySelectorAll<HTMLAnchorElement>('#primary-nav a[href^="#"]'),
  );
  const watchedSections = sectionLinks
    .map((link) => document.querySelector<HTMLElement>(link.getAttribute('href') ?? ''))
    .filter((node): node is HTMLElement => node !== null);

  if (watchedSections.length > 0 && 'IntersectionObserver' in window) {
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = `#${entry.target.id}`;
          sectionLinks.forEach((link) => {
            link.classList.toggle('is-active', link.getAttribute('href') === id);
          });
        }
      },
      { rootMargin: '-25% 0px -60% 0px', threshold: 0 },
    );
    watchedSections.forEach((section) => sectionObserver.observe(section));
  }
}

/**
 * Smart-assistant launcher. Only the button ships with the shared chrome;
 * the panel module (assistant-ui) is dynamic-imported on first click or
 * during idle time, so pages that never open the assistant never download
 * it. The panel answers from the hosted AI endpoint when configured, and
 * from the on-page rule-based engine otherwise (see assistant-ui.ts).
 */
function initAssistantLauncher(): void {
  if (document.getElementById('assistant-launcher')) return;
  const isArabic = document.documentElement.lang.startsWith('ar');
  const label = isArabic ? 'المساعد الذكي' : 'Smart assistant';
  const btn = document.createElement('button');
  btn.id = 'assistant-launcher';
  btn.type = 'button';
  btn.className = 'assistant-launcher';
  btn.textContent = label;
  btn.setAttribute('aria-label', label);
  btn.setAttribute('aria-haspopup', 'dialog');
  btn.addEventListener('click', () => {
    void import('./assistant-ui').then((m) => m.openAssistant());
  });
  document.body.append(btn);

  const preload = (): void => {
    void import('./assistant-ui').then((m) => m.initAssistant());
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(preload, { timeout: 5000 });
  } else {
    window.setTimeout(preload, 1500);
  }
}

/** Initialize the shared chrome. Safe to call more than once per page. */
let initialized = false;

export function initChrome(): void {
  if (initialized) return;
  initialized = true;
  syncStaticContactLinks();
  initReveal();
  initHeader();
  initAssistantLauncher();
}

// This module is the entry script on every page that has no other one — the
// shop, the service pages, the guide, and the legal pages — so the shared
// chrome has to initialize itself here. initChrome() is idempotent, so the
// homepage and the separation advisor can still call it explicitly.
initChrome();
