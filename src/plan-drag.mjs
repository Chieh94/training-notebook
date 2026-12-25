// Keep the gesture's preview in the DOM. The draft changes only on pointerup.
export function enablePlanDrag(main, onDrop, { listSelector = '.plan-page', itemSelector = '.plan-item', scrollSelector } = {}) {
  let drag = null;
  let frame = 0;

  function placeSlot() {
    const { card, slot, y, gripY, peers } = drag;
    card.style.top = `${y - gripY}px`;
    const before = peers.find(peer => {
      const rect = peer.getBoundingClientRect();
      return y < rect.top + rect.height / 2;
    });
    if (before) {
      if (slot.nextElementSibling !== before) before.before(slot);
    } else {
      const last = peers.at(-1);
      if (slot.previousElementSibling !== last) last.after(slot);
    }
  }

  function autoScroll() {
    const { y, footer, card, scroller, list } = drag;
    if (!card.isConnected) { finish(false); return; }
    const viewport = window.visualViewport;
    const viewportTop = viewport?.offsetTop ?? 0;
    const bounds = scroller?.getBoundingClientRect();
    const top = Math.max(viewportTop, bounds?.top ?? viewportTop);
    // 沒有修改時儲存列隱藏（P307），改以底部導覽列為下緣。
    const fixedBottom = (footer && !footer.hidden ? footer : document.querySelector('.bottom-nav'))?.getBoundingClientRect().top ?? Infinity;
    const bottom = Math.min(bounds?.bottom ?? fixedBottom, viewportTop + (viewport?.height ?? window.innerHeight));
    const edge = 55;
    const up = Math.max(0, top + edge - y);
    const down = Math.max(0, y - (bottom - edge));
    const step = Math.max(-12, Math.min(12, (down - up) / 4));
    if (step) {
      let distance = Math.sign(step) * Math.ceil(Math.abs(step));
      if (scroller && distance > 0) distance = Math.min(distance, Math.max(0, list.getBoundingClientRect().bottom - bottom));
      (scroller ?? document.querySelector('#scroller')).scrollBy(0, distance);
      placeSlot();
    }
    frame = requestAnimationFrame(autoScroll);
  }

  function lift() {
    const { card, rect } = drag;
    const slot = document.createElement('div');
    slot.className = 'plan-drop-slot';
    slot.setAttribute('aria-hidden', 'true');
    slot.style.height = `${rect.height}px`;
    card.before(slot);
    drag.slot = slot;
    card.classList.add('is-dragging');
    card.style.left = `${rect.left}px`;
    card.style.width = `${rect.width}px`;
    frame = requestAnimationFrame(autoScroll);
  }

  function finish(commit) {
    if (!drag) return;
    const { pointerId, handle, card, slot, peers } = drag;
    drag = null;
    cancelAnimationFrame(frame);
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    if (!slot) return;
    // The slot precedes the card that will follow the dropped item.
    const to = peers.findIndex(peer => slot.compareDocumentPosition(peer) & Node.DOCUMENT_POSITION_FOLLOWING);
    const dropped = commit && card.isConnected;
    if (dropped) slot.replaceWith(card);
    else slot.remove();
    card.classList.remove('is-dragging');
    for (const name of ['top', 'left', 'width']) card.style.removeProperty(name);
    if (dropped) onDrop(card.dataset.item, to === -1 ? peers.length : to);
  }

  main.addEventListener('pointerdown', event => {
    const handle = event.target.closest('.plan-drag-handle');
    if (!handle || drag || !event.isPrimary || event.button !== 0) return;
    const card = handle.closest(itemSelector);
    const list = card?.closest(listSelector);
    if (!list) return;
    const peers = [...list.querySelectorAll(itemSelector)].filter(peer => peer !== card);
    if (!peers.length) return;
    event.preventDefault();
    const rect = card.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId, handle, card, peers, rect, list, footer: list.querySelector('.plan-save'),
      scroller: scrollSelector ? list.closest(scrollSelector) : null,
      startY: event.clientY, y: event.clientY, gripY: event.clientY - rect.top, slot: null,
    };
    handle.setPointerCapture(event.pointerId);
  });
  // A tall plan can scroll the pointer over the header or the fixed footer.
  // Keep following the active gesture there even without pointer capture.
  window.addEventListener('pointermove', event => {
    if (drag?.pointerId !== event.pointerId) return;
    if (!drag.card.isConnected) { finish(false); return; }
    drag.y = event.clientY;
    if (!drag.slot) {
      if (Math.abs(drag.y - drag.startY) < 4) return;
      lift();
    }
    placeSlot();
  });
  window.addEventListener('pointerup', event => {
    if (drag?.pointerId !== event.pointerId) return;
    if (drag.slot) { drag.y = event.clientY; placeSlot(); }
    if (drag.scroller && drag.slot) {
      const inside = element => {
        const rect = element.getBoundingClientRect();
        return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
      };
      if (!inside(drag.list) || !inside(drag.scroller)) { finish(false); return; }
    }
    finish(true);
  });
  const cancelPointer = event => {
    if (event.pointerId === drag?.pointerId) finish(false);
  };
  window.addEventListener('pointercancel', cancelPointer);
  main.addEventListener('lostpointercapture', event => { if (event.target === drag?.handle) cancelPointer(event); });
  main.addEventListener('close', () => finish(false));
  window.addEventListener('blur', () => finish(false));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') finish(false); });
}
