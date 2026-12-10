// Console-grade spatial controller navigation for every Laser League menu, modal, tabbed card & Settings overlay.
// Works seamlessly alongside gameplay gamepad input (only takes over when a menu/modal/overlay is active).

const FOCUS_SEL = 'button:not([disabled]):not([hidden]):not(.peek), input:not([disabled]):not([hidden]):not([type="hidden"]), [role="tab"]:not([hidden]), .bp-card, .rb, .rh:not(.empty), .hw-card';

function isVisible(el) {
  if (!el || !el.isConnected || el.hidden) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  const st = getComputedStyle(el);
  return st.visibility !== 'hidden' && st.display !== 'none' && parseFloat(st.opacity) > 0.05;
}

function activeScope() {
  const dlg = document.querySelector('.ac-dlg-ov');
  if (dlg && isVisible(dlg)) return { root: dlg, kind: 'dlg' };
  const setOv = document.querySelector('.setov:not([hidden])');
  if (setOv && isVisible(setOv)) return { root: setOv, kind: 'settings' };
  const mgOv = document.querySelector('.mg-ov:not([hidden])');
  if (mgOv && isVisible(mgOv)) {
    const over = mgOv.querySelector('.mg-over:not([hidden])');
    if (over && isVisible(over)) return { root: over, kind: 'mg-over' };
    const hub = mgOv.querySelector('.mg-hub:not([hidden])');
    if (hub && isVisible(hub)) return { root: hub, kind: 'mg-hub' };
    return null; // actively playing a Skill Arcade mini-game -> minigames.js owns controller input
  }
  const trPanel = document.querySelector('.fe-tr:not([hidden])');
  if (trPanel && isVisible(trPanel)) return { root: trPanel, kind: 'train' };
  const fe = document.querySelector('.fe');
  if (fe?.classList.contains('watch')) {
    const lb = fe.querySelector('.fe-livebar:not([hidden])');
    if (lb && isVisible(lb)) return { root: lb, kind: 'watch' };
  }
  const scr = document.querySelector('.fe .scr.on');
  if (scr && isVisible(scr)) return { root: scr, kind: 'scr' };
  return null;
}

function getFocusable(scope) {
  const list = [...scope.root.querySelectorAll(FOCUS_SEL)].filter((el) => {
    if (!isVisible(el)) return false;
    if (el.closest('[hidden]')) return false;
    return true;
  });
  // On Home, include the bottom-right Watch / Hide UI eye button
  if (scope.kind === 'scr' && scope.root.dataset.n === 'home') {
    const watchBtn = document.querySelector('.fe-livebar:not([hidden]) .fe-watch');
    if (watchBtn && isVisible(watchBtn) && !list.includes(watchBtn)) list.push(watchBtn);
  }
  // On Home / Post-Match Finale, include any live celebratory Unlock Cards so controller players can click straight to Locker!
  if (scope.kind === 'scr' && (scope.root.dataset.n === 'home' || scope.root.dataset.n === 'final')) {
    for (const ul of document.querySelectorAll('.fe-unlocks .ul-card')) {
      if (isVisible(ul) && !list.includes(ul)) list.push(ul);
    }
  }
  return list;
}

function moveSpatial(list, cur, dx, dy) {
  if (!list.length) return null;
  if (!cur || !list.includes(cur)) return list[0];
  const cr = cur.getBoundingClientRect();
  const cx = cr.left + cr.width * 0.5, cy = cr.top + cr.height * 0.5;
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === cur) continue;
    const r = el.getBoundingClientRect();
    const ex = r.left + r.width * 0.5, ey = r.top + r.height * 0.5;
    if (dy !== 0) {
      const gapY = dy > 0 ? (r.top - cr.bottom) : (cr.top - r.bottom);
      const centerY = (ey - cy) * dy;
      if (centerY <= 8 || gapY < -Math.min(cr.height, r.height) * 0.45) continue;
      const distX = Math.max(0, Math.max(cr.left - r.right, r.left - cr.right));
      const priY = Math.max(0, gapY) + centerY * 0.15;
      // If directly overlapping horizontally (e.g. Skill Arcade & Training under PLAY), favor the immediate next row and tie-break gently left-to-right!
      const tieX = distX === 0 ? Math.abs(r.left - cr.left) * 0.08 : distX * 2.2 + Math.abs(ex - cx) * 0.15;
      const score = priY * 3.0 + tieX;
      if (score < bestScore) { bestScore = score; best = el; }
    } else {
      const gapX = dx > 0 ? (r.left - cr.right) : (cr.left - r.right);
      const centerX = (ex - cx) * dx;
      if (centerX <= 8 || gapX < -Math.min(cr.width, r.width) * 0.45) continue;
      const distY = Math.max(0, Math.max(cr.top - r.bottom, r.top - cr.bottom));
      const priX = Math.max(0, gapX) + centerX * 0.15;
      const tieY = distY === 0 ? Math.abs(ey - cy) * 0.1 : distY * 2.4 + Math.abs(ey - cy) * 0.15;
      const score = priX * 2.4 + tieY;
      if (score < bestScore) { bestScore = score; best = el; }
    }
  }
  if (best) return best;
  const idx = list.indexOf(cur);
  if (dx !== 0) return list[(idx + (dx > 0 ? 1 : -1) + list.length) % list.length];
  return cur;
}

function activeGamepad() {
  const list = navigator.getGamepads?.();
  if (!list) return null;
  let fb = null;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p || !p.connected) continue;
    if (p.mapping === 'standard') return p;
    if (!fb) fb = p;
  }
  return fb;
}

function switchTab(scope, dir) {
  const tabs = [...scope.root.querySelectorAll('[role="tab"]:not([hidden]), .rtab:not([hidden]), .lktab:not([hidden]), .pm-tab:not([hidden]), .hwtab:not([hidden]), .set-tab:not([hidden])')]
    .filter((el) => isVisible(el));
  if (tabs.length < 2) return false;
  const curIdx = Math.max(0, tabs.findIndex((t) => t.classList.contains('on') || t.classList.contains('is-on') || t.getAttribute('aria-selected') === 'true'));
  const next = tabs[(curIdx + dir + tabs.length) % tabs.length];
  next?.click();
  return true;
}

function triggerBack(scope, flow) {
  if (scope.kind === 'dlg') {
    const cancel = scope.root.querySelector('[data-act="cancel"], .ac-dlg-x, button:not(.pri)');
    if (cancel) cancel.click();
    return;
  }
  if (scope.kind === 'settings') {
    const close = scope.root.querySelector('.setx, [data-a="resume"]');
    if (close) close.click();
    return;
  }
  if (scope.kind === 'mg-over') {
    scope.root.querySelector('[data-a="hub"]')?.click();
    return;
  }
  if (scope.kind === 'mg-hub') {
    scope.root.querySelector('[data-a="close"]')?.click();
    return;
  }
  if (scope.kind === 'train') {
    scope.root.querySelector('[data-a="fold"]')?.click();
    return;
  }
  const fe = document.querySelector('.fe');
  if (fe?.classList.contains('watch')) {
    fe.querySelector('[data-act="watch"]')?.click();
    return;
  }
  if (flow?.back?.()) return;
  const backBtn = scope.root.querySelector('[data-go="home"], [data-act="done"]');
  if (backBtn) backBtn.click();
}

export function mountGamepadNav(flow) {
  let focused = null;
  let lastDir = '', repT = 0;
  let prevA = false, prevB = false, prevLB = false, prevRB = false, prevStart = false, prevSelect = false;
  let lastNow = performance.now();

  const clearFocusMark = () => {
    if (focused) focused.classList.remove('gp-focus');
    focused = null;
  };

  const setFocus = (el) => {
    if (focused && focused !== el) focused.classList.remove('gp-focus');
    focused = el;
    if (!el) return;
    el.classList.add('gp-focus');
    try { el.focus({ preventScroll: true }); } catch { /* ignore */ }
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); } catch { /* ignore */ }
  };

  // Hide console focus ring when mouse moves/clicks
  addEventListener('pointerdown', () => { document.body.classList.remove('gp-nav-on'); clearFocusMark(); }, { passive: true });
  addEventListener('keydown', (e) => { if (!e.key.startsWith('Arrow')) { document.body.classList.remove('gp-nav-on'); clearFocusMark(); } }, { passive: true });

  const tick = (now) => {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.004, (now - lastNow) / 1000));
    lastNow = now;
    const pad = activeGamepad();
    if (!pad) {
      prevA = prevB = prevLB = prevRB = prevStart = false;
      return;
    }

    const scope = activeScope();
    const bSelect = !!pad.buttons[8]?.pressed;
    if (!scope) {
      // During Training Lab gameplay, Select / View opens the minimized Training Lab drawer!
      if (bSelect && !prevSelect && flow?.TRAIN && !flow?.MENU) {
        document.querySelector('.fe-tr-fab:not([hidden])')?.click();
      }
      // Gameplay active: keep button edges synced so opening a menu doesn't double-fire A/B!
      prevA = !!pad.buttons[0]?.pressed;
      prevB = !!pad.buttons[1]?.pressed;
      prevLB = !!pad.buttons[4]?.pressed;
      prevRB = !!pad.buttons[5]?.pressed;
      prevStart = !!pad.buttons[9]?.pressed;
      prevSelect = bSelect;
      return;
    }

    const bA = !!pad.buttons[0]?.pressed;
    const bB = !!pad.buttons[1]?.pressed;
    const bLB = !!pad.buttons[4]?.pressed;
    const bRB = !!pad.buttons[5]?.pressed;
    const bStart = !!pad.buttons[9]?.pressed;
    const dUp = !!pad.buttons[12]?.pressed, dDn = !!pad.buttons[13]?.pressed, dLt = !!pad.buttons[14]?.pressed, dRt = !!pad.buttons[15]?.pressed;
    const swap = !!flow?.gamepad?.swap;
    const sx = pad.axes[swap ? 2 : 0] || 0, sy = pad.axes[swap ? 3 : 1] || 0;
    const rx = pad.axes[swap ? 0 : 2] || 0, ry = pad.axes[swap ? 1 : 3] || 0;

    let dx = (dRt ? 1 : 0) - (dLt ? 1 : 0);
    let dy = (dDn ? 1 : 0) - (dUp ? 1 : 0);
    if (!dx && !dy) {
      if (Math.abs(sx) > 0.52 || Math.abs(sy) > 0.52) {
        if (Math.abs(sx) >= Math.abs(sy)) dx = sx > 0 ? 1 : -1;
        else dy = sy > 0 ? 1 : -1;
      }
    }

    const dirKey = `${dx},${dy}`;
    const moved = dx !== 0 || dy !== 0;
    let doNav = false;
    if (moved) {
      if (dirKey !== lastDir) { doNav = true; repT = 0.28; }
      else { repT -= dt; if (repT <= 0) { doNav = true; repT = 0.115; } }
    } else {
      repT = 0;
    }
    lastDir = dirKey;

    const anyMenuInput = doNav || (bA && !prevA) || (bB && !prevB) || (bLB && !prevLB) || (bRB && !prevRB) || Math.abs(ry) > 0.35;
    if (anyMenuInput) document.body.classList.add('gp-nav-on');

    const list = getFocusable(scope);
    if (focused && (!list.includes(focused) || !isVisible(focused))) clearFocusMark();

    // Smooth right-stick scrolling inside scrollable cards (Hero Locker, Battle Pass, Records, Settings)
    if (Math.abs(ry) > 0.25) {
      const scroller = scope.root.querySelector('.grid, .rec-pane:not([hidden]), .set-body, .mg-hub, .fx-grid, .title-grid');
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 4) {
        scroller.scrollTop += Math.sign(ry) * Math.pow(Math.abs(ry), 1.4) * 680 * dt;
      }
    }

    // D-Pad / Stick navigation (or Range Slider adjustment when a slider is focused!)
    if (doNav && list.length) {
      const cur = (focused && list.includes(focused)) ? focused
        : (document.activeElement && list.includes(document.activeElement) ? document.activeElement : null);
      if (cur && cur.tagName === 'INPUT' && cur.type === 'range' && dx !== 0) {
        const step = 5;
        const nextVal = Math.max(Number(cur.min || 0), Math.min(Number(cur.max || 100), Number(cur.value || 0) + dx * step));
        cur.value = String(nextVal);
        cur.dispatchEvent(new Event('input', { bubbles: true }));
        cur.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        const next = cur ? moveSpatial(list, cur, dx, dy) : (scope.root.querySelector('.b.big, .tile.on, .setbtns .on') || list[0]);
        if (next) setFocus(next);
      }
    }

    // A / Cross: activate focused button
    if (bA && !prevA && list.length) {
      const target = (focused && list.includes(focused)) ? focused
        : (document.activeElement && list.includes(document.activeElement) ? document.activeElement
          : (scope.root.querySelector('.b.big, .setbtns .on') || list[0]));
      if (target) {
        setFocus(target);
        if (target.tagName !== 'INPUT') target.click();
      }
    }

    // B / Circle: go back / close modal
    if (bB && !prevB) {
      triggerBack(scope, flow);
      clearFocusMark();
    }

    // LB / RB: switch tabs on any tabbed screen
    if (bLB && !prevLB) switchTab(scope, -1);
    if (bRB && !prevRB) switchTab(scope, 1);

    // Start / Options: toggle Settings overlay from menus too
    if (bStart && !prevStart && scope.kind !== 'dlg') {
      if (scope.kind === 'settings') triggerBack(scope, flow);
      else if (scope.kind === 'scr') flow?.openSettings?.('game');
    }

    // Select / View: close Training Lab drawer if open
    if (bSelect && !prevSelect && scope.kind === 'train') {
      triggerBack(scope, flow);
      clearFocusMark();
    }

    prevA = bA; prevB = bB; prevLB = bLB; prevRB = bRB; prevStart = bStart; prevSelect = bSelect;
  };

  requestAnimationFrame(tick);
}
