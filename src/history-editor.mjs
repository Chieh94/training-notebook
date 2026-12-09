import { historyChartIds } from './core.mjs';
import { t } from './i18n.mjs';
import { enablePlanDrag } from './plan-drag.mjs';

export function createHistoryChartEditor(dialog, { escapeHtml, save }) {
  const checkedList = dialog.querySelector('[data-chart-checked]');
  const availableList = dialog.querySelector('[data-chart-available]');
  const done = dialog.querySelector('[data-chart-done]');
  const errorMessage = dialog.querySelector('[role=alert]');
  let candidates, original, draft, opener, hadSetting, startedOutside;

  const ids = () => draft ?? original;
  const checkedIds = () => ids().filter(id => candidates.has(id));

  function row(id, checked, index, count) {
    const name = candidates.get(id).name;
    const dragLabel = escapeHtml(t('拖曳以調整 {name} 順序', { name }));
    let controls = '';
    if (checked && count === 1) {
      controls = `<span class="plan-drag-handle" role="img" aria-label="${dragLabel}">≡</span>`;
    } else if (checked) {
      controls = `<details class="history-order"><summary class="plan-drag-handle" aria-label="${dragLabel}">≡</summary><div>
        ${index > 0 ? `<button type="button" data-direction="-1">${t('上移')}</button>` : ''}
        ${index < count - 1 ? `<button type="button" data-direction="1">${t('下移')}</button>` : ''}
      </div></details>`;
    }
    return `<div class="history-chart-option" data-item="${escapeHtml(id)}"><label class="check">
      <input type="checkbox"${checked ? ' checked' : ''}><span>${escapeHtml(name)}</span></label>${controls}</div>`;
  }

  function renderRows() {
    const checked = checkedIds();
    const selected = new Set(checked);
    checkedList.innerHTML = checked.map((id, index) => row(id, true, index, checked.length)).join('');
    availableList.innerHTML = [...candidates.keys()].filter(id => !selected.has(id)).map(id => row(id, false)).join('');
  }

  function move(id, to, direction) {
    const checked = checkedIds();
    const from = checked.indexOf(id);
    if (from < 0 || from === to || to < 0 || to >= checked.length) return;
    checked.splice(from, 1);
    checked.splice(to, 0, id);
    // Invisible selections keep their slots until their chart points return.
    let index = 0;
    draft = ids().map(entry => candidates.has(entry) ? checked[index++] : entry);
    renderRows();
    const item = checkedList.querySelector(`[data-item="${CSS.escape(id)}"]`);
    if (direction) {
      item.querySelector('details').open = true;
      (item.querySelector(`[data-direction="${direction}"]`) ?? item.querySelector('button')).focus();
    } else {
      item.querySelector('summary').focus({ preventScroll: true });
    }
  }

  enablePlanDrag(dialog, move, {
    listSelector: '[data-chart-checked]', itemSelector: '.history-chart-option', scrollSelector: '.history-chart-options',
  });
  dialog.addEventListener('change', event => {
    if (!event.target.matches('input[type=checkbox]')) return;
    const id = event.target.closest('[data-item]').dataset.item;
    draft = event.target.checked ? [...ids(), id] : ids().filter(entry => entry !== id);
    renderRows();
    dialog.querySelector(`[data-item="${CSS.escape(id)}"] input`).focus();
  });
  dialog.addEventListener('click', event => {
    const button = event.target.closest('[data-direction]');
    if (button) {
      const id = button.closest('[data-item]').dataset.item;
      move(id, checkedIds().indexOf(id) + Number(button.dataset.direction), button.dataset.direction);
    }
    if (startedOutside && outside(event) && !done.disabled) dialog.close();
    startedOutside = false;
  });
  function outside(event) {
    if (event.target !== dialog) return false;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
  }
  dialog.addEventListener('pointerdown', event => { startedOutside = outside(event); });
  dialog.addEventListener('cancel', event => { if (done.disabled) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    const trigger = opener?.isConnected ? opener : document.querySelector(`[aria-controls="${CSS.escape(dialog.id)}"]`);
    trigger?.focus({ preventScroll: true });
    checkedList.replaceChildren();
    availableList.replaceChildren();
    candidates = original = draft = opener = null;
  });
  done.addEventListener('click', async () => {
    if (done.disabled) return;
    if (!draft) { dialog.close(); return; }
    const selected = checkedIds().length ? draft : [];
    const same = selected.length === original.length && selected.every((id, i) => id === original[i]);
    // Explicitly clearing a list with no default matches still saves [].
    if (same && (hadSetting || selected.length > 0)) { dialog.close(); return; }
    done.disabled = true;
    dialog.inert = true;
    errorMessage.hidden = true;
    try {
      await save(selected);
      dialog.close();
    } catch (error) {
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
    } finally {
      dialog.inert = false;
      done.disabled = false;
    }
  });
  return {
    open(state, choices, button) {
      candidates = choices;
      original = historyChartIds(state);
      hadSetting = Object.hasOwn(state.profile, 'historyChartIds');
      draft = null;
      opener = button;
      startedOutside = false;
      errorMessage.hidden = true;
      renderRows();
      dialog.showModal();
      dialog.querySelector('.history-chart-options').scrollTop = 0;
    },
  };
}
