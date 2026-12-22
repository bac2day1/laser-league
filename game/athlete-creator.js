import { accents, athleteInfo, cuts, decodeLook, encodeLook, hairColors, initialLook, patterns, prints, skinTones, stars } from './athlete-profile.js';
import { getNewHeroes, isHeroUnlocked, markHeroSeen, PASS_TIERS, passProgress } from './records.js';
import { portrait } from './heroview.js';
import { gearStyles } from './signature-gear.js';

export function availableAthlete(id) {
  return !!athleteInfo(id) && isHeroUnlocked(id);
}

const tones = ['Porcelain', 'Sand', 'Honey', 'Amber', 'Chestnut', 'Umber'];
const dyes = ['Midnight', 'Walnut', 'Copper', 'Wheat', 'Silver', 'Iris', 'Berry'];
const trims = ['Pearl', 'Gold', 'Lime', 'Rose', 'Iris', 'Ink'];

export function mountCreator(panel, { state, equip, preview }) {
  let mode = 'build', section = 'body', team = 0, draft, focus;
  panel.innerHTML = `
    <div class="ac-toolbar">
      <div><button data-mode="build">My athlete</button><button data-mode="icons">Vyro Icons</button></div>
      <div><button data-side="0">Cyan</button><button data-side="1">Orange</button></div>
    </div>
    <div class="ac-sections" role="group" aria-label="Customize">
      <button data-section="body">Build</button><button data-section="hair">Hair</button>
      <button data-section="jersey">Jerseys</button><button data-section="gear">Gear</button>
    </div>
    <div class="ac-content"></div>
    <div class="ac-status" role="status"></div>`;
  const content = panel.querySelector('.ac-content'), status = panel.querySelector('.ac-status');
  const choice = (key, label, names, colors) => `<fieldset><legend>${label}</legend><div>${names.map((name, i) =>
    `<button data-part="${key}" data-choice="${i}" aria-pressed="${draft[key] === i}" title="${name}" aria-label="${label}: ${name}" class="ac-color" style="--swatch:${colors[i]}"></button>`
  ).join('')}</div></fieldset>`;
  function product(part, i, name, print) {
    const look = decodeLook(initialLook);
    look.body = draft.body;
    look.cut = draft.body ? 3 : 0;
    if (part === 'pattern') Object.assign(look, { print, accent: draft.accent, number: draft.number });
    if (part === 'cut' || part === 'beard') { look.cut = 2; look.hair = draft.hair; }
    if (part === 'accent') Object.assign(look, { print: draft.print, pattern: draft.pattern });
    if (part === 'body') look.cut = 2;
    look[part] = i;
    const selected = draft[part] === i && (print == null || draft.print === print);
    const image = part === 'gear' && !i ? '<span class="ac-none">No gear</span>'
      : `<img alt="" data-look="${encodeLook(look)}">`;
    return `<button class="ac-item" data-part="${part}" data-choice="${i}"${print == null ? '' : ` data-print="${print}"`} aria-pressed="${selected}" aria-label="${print == null ? name : `${prints[print]} ${name}`}">${image}<b>${name}</b></button>`;
  }
  const shelf = (key, label, names, print) => `<fieldset class="ac-shelf"><legend>${label}</legend><div>${names.map((name, i) => {
    if (key === 'cut' && (draft.body ? i === 0 : i === 3)) return '';
    return product(key, i, name, print);
  }).join('')}</div></fieldset>`;
  function render() {
    const s = state();
    for (const b of panel.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    for (const b of panel.querySelectorAll('[data-side]')) b.setAttribute('aria-pressed', String(Number(b.dataset.side) === team));
    panel.querySelector('.ac-sections').hidden = mode !== 'build';
    for (const b of panel.querySelectorAll('[data-section]')) b.setAttribute('aria-pressed', String(b.dataset.section === section));
    if (mode === 'build') {
      if (section === 'body') content.innerHTML = `<div class="ac-number"><label>Number <input type="number" min="1" max="99" step="1" value="${draft.number}" aria-label="Jersey number"></label>
        <button data-random>Shuffle look</button><button data-reset>Reset</button></div>
        ${shelf('body', 'Athletic build', ['Ace', 'Jet'])}
        ${choice('tone', 'Skin', tones, skinTones)}`;
      else if (section === 'hair') content.innerHTML = `${choice('hair', 'Hair color', dyes, hairColors)}
        ${shelf('cut', 'Hair style', cuts)}
        ${draft.body ? '' : shelf('beard', 'Facial hair', ['Clean', 'Beard'])}`;
      else if (section === 'jersey') content.innerHTML = prints.map((name, i) => shelf('pattern', name, patterns, i)).join('');
      else content.innerHTML = `${shelf('gear', 'Signature gear', gearStyles)}${shelf('accent', 'Trim & shoes', trims)}`;
      for (const img of content.querySelectorAll('img[data-look]')) {
        const part = img.parentElement.dataset.part;
        const side = part === 'pattern' || part === 'accent' ? team : 0;
        portrait(img.dataset.look, side, false, part).then(src => {
          if (!img.isConnected) return;
          if (src) img.src = src;
          else status.textContent = 'Item image unavailable. Select it to preview on your athlete.';
        });
      }
      status.textContent = section === 'jersey' ? `Jersey #${draft.number} · ${prints[draft.print].toUpperCase()} / ${patterns[draft.pattern].toUpperCase()}`
        : section === 'gear' ? 'Shoe color also sets your jersey trim.' : 'Changes save automatically.';
    } else {
      content.innerHTML = `<div class="ac-stars">${stars.map(star => {
        const tier = PASS_TIERS.find(t => t.id === star.reward);
        const owned = availableAthlete(star.id);
        return `<button data-star="${star.id}" aria-pressed="${star.id === focus}" class="${owned ? '' : 'ac-locked'}"><img alt=""><b>${star.name}</b><small>${star.id === s.hero ? 'Equipped' : owned ? (getNewHeroes().includes(star.id) ? 'New · Equip' : 'Equip') : `Tier ${tier.tier} · Preview`}</small></button>`;
      }).join('')}</div>`;
      for (const b of content.querySelectorAll('[data-star]')) portrait(b.dataset.star).then(src => {
        if (b.isConnected && src) b.querySelector('img').src = src;
      });
      const star = stars.find(t => t.id === focus);
      status.textContent = star && !availableAthlete(focus)
        ? `${star.name} unlocks at tier ${PASS_TIERS.find(t => t.id === star.reward).tier}. Your equipped athlete has not changed.`
        : `Tier ${passProgress().tier} · Earn signature looks through play. No stat bonuses.`;
    }
  }
  function select(id, redraw = true, previewOnly = false) {
    focus = id;
    if (!previewOnly && availableAthlete(id)) { markHeroSeen(id); equip(id); }
    if (redraw) render();
    preview(id, team);
  }
  panel.addEventListener('click', event => {
    const b = event.target.closest('button');
    if (!b) return;
    const { part, choice, star, side, print } = b.dataset;
    if (side != null) {
      team = Number(side);
      render(); preview(focus, team);
      return;
    }
    if (b.dataset.section) {
      section = b.dataset.section;
      content.scrollTop = 0;
      render();
      return;
    }
    if (b.dataset.mode) {
      mode = b.dataset.mode;
      content.scrollTop = 0;
      if (mode === 'icons') { render(); return; }
    } else if (star) {
      select(star);
      content.querySelector(`[data-star="${star}"]`).focus({ preventScroll: true });
      return;
    }
    else if (part) {
      draft[part] = Number(choice);
      if (print != null) draft.print = Number(print);
    }
    else if (b.hasAttribute('data-reset')) draft = decodeLook(initialLook);
    else if (b.hasAttribute('data-random')) {
      const pick = n => Math.floor(Math.random() * n);
      draft = { ...draft, body: pick(2), cut: pick(4), beard: pick(2), tone: pick(6), hair: pick(7), print: pick(4), pattern: pick(3), accent: pick(6), gear: pick(gearStyles.length) };
    }
    if (draft.body) { draft.beard = 0; if (!draft.cut) draft.cut = 3; }
    else if (draft.cut === 3) draft.cut = 0;
    select(encodeLook(draft));
    if (part) panel.querySelector(`[data-part="${part}"][aria-pressed="true"]`)?.focus({ preventScroll: true });
  });
  panel.addEventListener('input', event => {
    const input = event.target;
    if (input.type !== 'number') return;
    if (!input.validity.valid || !input.value) { status.textContent = 'Choose a whole number from 1 to 99.'; return; }
    draft.number = input.valueAsNumber;
    select(encodeLook(draft), false);
    status.textContent = `Saved · Jersey #${draft.number}`;
  });
  panel.addEventListener('change', event => {
    if (event.target.type === 'number') event.target.value = draft.number;
  });
  return {
    open() {
      const s = state();
      focus = s.hero;
      draft = decodeLook(s.hero) || decodeLook(s.customLook) || decodeLook(initialLook);
      mode = decodeLook(s.hero) ? 'build' : 'icons';
      section = 'body';
      content.scrollTop = 0;
      team = 0;
      render();
    },
    showIcon(id, previewOnly = false) {
      mode = 'icons';
      select(id, true, previewOnly);
      content.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    },
    refresh: render,
    get team() { return team; },
  };
}
