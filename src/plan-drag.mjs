// Keep the gesture's preview in the DOM. The draft changes only on pointerup.
export function enablePlanDrag(main, onDrop) {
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
    const { y, footer, card } = drag;
    if (!card.isConnected) { finish(false); return; }
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = Math.min(footer.getBoundingClientRect().top, top + (viewport?.height ?? window.innerHeight));
    const edge = 55;
    const up = Math.max(0, top + edge - y);
    const down = Math.max(0, y - (bottom - edge));
    const step = Math.max(-12, Math.min(12, (down - up) / 4));
    if (step) {
      window.scrollBy(0, Math.sign(step) * Math.ceil(Math.abs(step)));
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
    const { pointerId, card, slot, peers } = drag;
    drag = null;
    cancelAnimationFrame(frame);
    if (main.hasPointerCapture(pointerId)) main.releasePointerCapture(pointerId);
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
    const card = handle.closest('.plan-item');
    const page = card.closest('.plan-page');
    const peers = [...page.querySelectorAll('.plan-item')].filter(peer => peer !== card);
    if (!peers.length) return;
    event.preventDefault();
    const rect = card.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId, card, peers, rect, footer: page.querySelector('.plan-save'),
      startY: event.clientY, y: event.clientY, gripY: event.clientY - rect.top, slot: null,
    };
    main.setPointerCapture(event.pointerId);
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
    finish(true);
  });
  const cancelPointer = event => {
    if (event.pointerId === drag?.pointerId) finish(false);
  };
  window.addEventListener('pointercancel', cancelPointer);
  main.addEventListener('lostpointercapture', event => { if (event.target === main) cancelPointer(event); });
  window.addEventListener('blur', () => finish(false));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') finish(false); });
}
