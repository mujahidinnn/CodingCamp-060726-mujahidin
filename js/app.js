/**
 * FinTrack – app.js
 * Vanilla JS transaction tracker with LocalStorage
 * Features: CRUD, sorting, filtering, spending limit alert, dark/light mode,
 *           Chart.js analytics (category doughnut, monthly bar, income vs expense)
 */

// ============================================================
//  Constants & Storage Keys
// ============================================================
const STORAGE_KEY   = 'fintrack_transactions';
const LIMIT_KEY     = 'fintrack_limit';
const THEME_KEY     = 'fintrack_theme';

// ============================================================
//  State
// ============================================================
let transactions   = [];     // Array of transaction objects
let editingId      = null;   // ID of the transaction currently being edited
let pendingDeleteId = null;  // ID queued for modal-confirmed deletion
let spendingLimit  = 0;      // Monthly spending limit (0 = disabled)

// ============================================================
//  DOM References
// ============================================================
const form            = document.getElementById('transactionForm');
const inputDesc       = document.getElementById('txDescription');
const inputAmount     = document.getElementById('txAmount');
const selectType      = document.getElementById('txType');
const selectCategory  = document.getElementById('txCategory');
const inputDate       = document.getElementById('txDate');
const submitBtn       = document.getElementById('submitBtn');
const cancelEditBtn   = document.getElementById('cancelEditBtn');

const totalIncomeEl   = document.getElementById('totalIncome');
const totalExpenseEl  = document.getElementById('totalExpense');
const totalBalanceEl  = document.getElementById('totalBalance');

const limitInput      = document.getElementById('spendingLimit');
const saveLimitBtn    = document.getElementById('saveLimit');
const limitStatus     = document.getElementById('limitStatus');
const limitAlert      = document.getElementById('limitAlert');
const limitAlertMsg   = document.getElementById('limitAlertMsg');

const filterType      = document.getElementById('filterType');
const filterCategory  = document.getElementById('filterCategory');
const sortBy          = document.getElementById('sortBy');
const clearAllBtn     = document.getElementById('clearAll');

const txList          = document.getElementById('txList');
const emptyState      = document.getElementById('emptyState');

const themeToggle     = document.getElementById('themeToggle');
const themeIcon       = document.getElementById('themeIcon');

const modalOverlay    = document.getElementById('modalOverlay');
const modalCancel     = document.getElementById('modalCancel');
const modalConfirm    = document.getElementById('modalConfirm');

// ============================================================
//  Chart DOM References
// ============================================================
const chartTabs           = document.querySelectorAll('.chart-tab');
const chartPanels         = document.querySelectorAll('.chart-panel');

const canvasCategory      = document.getElementById('chartCategory');
const canvasMonthly       = document.getElementById('chartMonthly');
const canvasBalance       = document.getElementById('chartBalance');

const chartWrapCategory   = document.getElementById('chartWrapCategory');
const chartWrapMonthly    = document.getElementById('chartWrapMonthly');
const chartWrapBalance    = document.getElementById('chartWrapBalance');

const chartEmptyCategory  = document.getElementById('chartEmptyCategory');
const chartEmptyMonthly   = document.getElementById('chartEmptyMonthly');
const chartEmptyBalance   = document.getElementById('chartEmptyBalance');

// Chart.js instances (kept so we can destroy & recreate on data changes)
let chartInstanceCategory = null;
let chartInstanceMonthly  = null;
let chartInstanceBalance  = null;

// ============================================================
//  Helpers
// ============================================================
/** Generate a simple unique ID */
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Format number as Rupiah */
function formatRupiah(amount) {
  return 'Rp ' + Number(amount).toLocaleString('id-ID');
}

/** Get current month key "YYYY-MM" */
function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** Return emoji for category */
const CATEGORY_EMOJI = {
  Food: '🍔', Transport: '🚗', Shopping: '🛍️', Health: '💊',
  Entertainment: '🎮', Education: '📚', Salary: '💼', Other: '📦'
};
function categoryEmoji(cat) {
  return CATEGORY_EMOJI[cat] || '📦';
}

// ============================================================
//  LocalStorage
// ============================================================
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    transactions = raw ? JSON.parse(raw) : [];
  } catch {
    transactions = [];
  }

  const rawLimit = localStorage.getItem(LIMIT_KEY);
  spendingLimit = rawLimit ? Number(rawLimit) : 0;
  if (spendingLimit > 0) {
    limitInput.value = spendingLimit;
    updateLimitStatus();
  }

  const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
  applyTheme(savedTheme);
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

function saveLimit() {
  localStorage.setItem(LIMIT_KEY, spendingLimit);
}

// ============================================================
//  Theme
// ============================================================
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
  localStorage.setItem(THEME_KEY, theme);
  // Redraw charts so colors match the new theme
  renderCharts();
}

themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

// ============================================================
//  Form: Set Today's Date as Default
// ============================================================
function setDefaultDate() {
  const today = new Date().toISOString().slice(0, 10);
  inputDate.value = today;
}

// ============================================================
//  Form Validation
// ============================================================
function clearValidation() {
  ['txDescription', 'txAmount', 'txDate'].forEach(id => {
    document.getElementById(id).classList.remove('invalid');
  });
  ['errDescription', 'errAmount', 'errDate'].forEach(id => {
    document.getElementById(id).textContent = '';
  });
}

function validateForm() {
  clearValidation();
  let valid = true;

  if (!inputDesc.value.trim()) {
    document.getElementById('errDescription').textContent = 'Description is required.';
    inputDesc.classList.add('invalid');
    valid = false;
  }

  const amt = parseFloat(inputAmount.value);
  if (!inputAmount.value || isNaN(amt) || amt <= 0) {
    document.getElementById('errAmount').textContent = 'Enter a valid amount greater than 0.';
    inputAmount.classList.add('invalid');
    valid = false;
  }

  if (!inputDate.value) {
    document.getElementById('errDate').textContent = 'Date is required.';
    inputDate.classList.add('invalid');
    valid = false;
  }

  return valid;
}

// ============================================================
//  CRUD Operations
// ============================================================
function addTransaction(data) {
  const tx = {
    id:          uid(),
    description: data.description,
    amount:      data.amount,
    type:        data.type,
    category:    data.category,
    date:        data.date,
    createdAt:   Date.now()
  };
  transactions.unshift(tx);
  saveTransactions();
  renderAll();
}

function updateTransaction(id, data) {
  const idx = transactions.findIndex(t => t.id === id);
  if (idx === -1) return;
  transactions[idx] = { ...transactions[idx], ...data };
  saveTransactions();
  renderAll();
}

function deleteTransaction(id) {
  transactions = transactions.filter(t => t.id !== id);
  saveTransactions();
  renderAll();
}

// ============================================================
//  Form Submission
// ============================================================
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!validateForm()) return;

  const data = {
    description: inputDesc.value.trim(),
    amount:      parseFloat(inputAmount.value),
    type:        selectType.value,
    category:    selectCategory.value,
    date:        inputDate.value
  };

  if (editingId) {
    updateTransaction(editingId, data);
    exitEditMode();
  } else {
    addTransaction(data);
  }

  form.reset();
  setDefaultDate();
});

// ============================================================
//  Edit Mode
// ============================================================
function enterEditMode(tx) {
  editingId = tx.id;
  inputDesc.value         = tx.description;
  inputAmount.value       = tx.amount;
  selectType.value        = tx.type;
  selectCategory.value    = tx.category;
  inputDate.value         = tx.date;
  submitBtn.textContent   = '✏️ Update Transaction';
  cancelEditBtn.hidden    = false;

  // Scroll to form on mobile
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  inputDesc.focus();
}

function exitEditMode() {
  editingId               = null;
  submitBtn.textContent   = 'Add Transaction';
  cancelEditBtn.hidden    = true;
  clearValidation();
}

cancelEditBtn.addEventListener('click', () => {
  exitEditMode();
  form.reset();
  setDefaultDate();
});

// ============================================================
//  Delete Modal
// ============================================================
function openDeleteModal(id) {
  pendingDeleteId = id;
  modalOverlay.hidden = false;
  modalConfirm.focus();
}

function closeDeleteModal() {
  pendingDeleteId = null;
  modalOverlay.hidden = true;
}

modalCancel.addEventListener('click', closeDeleteModal);
modalConfirm.addEventListener('click', () => {
  if (pendingDeleteId) {
    deleteTransaction(pendingDeleteId);
    closeDeleteModal();
  }
});

// Close modal on overlay click
modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeDeleteModal();
});

// Close modal on Escape key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modalOverlay.hidden) closeDeleteModal();
});

// ============================================================
//  Clear All
// ============================================================
clearAllBtn.addEventListener('click', () => {
  if (transactions.length === 0) return;
  if (!confirm('Delete ALL transactions? This cannot be undone.')) return;
  transactions = [];
  saveTransactions();
  renderAll();
});

// ============================================================
//  Spending Limit
// ============================================================
saveLimitBtn.addEventListener('click', () => {
  const val = parseFloat(limitInput.value);
  spendingLimit = isNaN(val) || val < 0 ? 0 : val;
  saveLimit();
  updateLimitStatus();
  renderAll();
});

function updateLimitStatus() {
  if (spendingLimit <= 0) {
    limitStatus.textContent = 'No limit set.';
    return;
  }
  limitStatus.textContent = `Limit: ${formatRupiah(spendingLimit)} / month`;
}

/** Calculate total expenses for the current month */
function currentMonthExpenses() {
  const key = currentMonthKey();
  return transactions
    .filter(t => t.type === 'expense' && t.date.startsWith(key))
    .reduce((sum, t) => sum + t.amount, 0);
}

function checkSpendingLimit() {
  if (spendingLimit <= 0) {
    limitAlert.classList.add('alert--hidden');
    return;
  }
  const monthlyExp = currentMonthExpenses();
  if (monthlyExp >= spendingLimit) {
    limitAlertMsg.textContent =
      `Monthly spending (${formatRupiah(monthlyExp)}) has reached or exceeded your limit of ${formatRupiah(spendingLimit)}!`;
    limitAlert.classList.remove('alert--hidden');
  } else if (monthlyExp >= spendingLimit * 0.8) {
    limitAlertMsg.textContent =
      `Heads up! You've used ${formatRupiah(monthlyExp)} of your ${formatRupiah(spendingLimit)} monthly limit (${Math.round(monthlyExp / spendingLimit * 100)}%).`;
    limitAlert.classList.remove('alert--hidden');
  } else {
    limitAlert.classList.add('alert--hidden');
  }
}

// ============================================================
//  Summary Totals
// ============================================================
function renderSummary() {
  const income  = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const balance = income - expense;

  totalIncomeEl.textContent  = formatRupiah(income);
  totalExpenseEl.textContent = formatRupiah(expense);
  totalBalanceEl.textContent = formatRupiah(balance);

  // Color balance dynamically
  totalBalanceEl.style.color = balance < 0
    ? 'var(--color-expense)'
    : balance > 0
      ? 'var(--color-income)'
      : 'var(--color-primary)';
}

// ============================================================
//  Filter & Sort
// ============================================================
function getFilteredSorted() {
  const typeVal     = filterType.value;
  const categoryVal = filterCategory.value;
  const sortVal     = sortBy.value;

  let list = [...transactions];

  // Filter
  if (typeVal !== 'all') {
    list = list.filter(t => t.type === typeVal);
  }
  if (categoryVal !== 'all') {
    list = list.filter(t => t.category === categoryVal);
  }

  // Sort
  switch (sortVal) {
    case 'date-desc':
      list.sort((a, b) => new Date(b.date) - new Date(a.date) || b.createdAt - a.createdAt);
      break;
    case 'date-asc':
      list.sort((a, b) => new Date(a.date) - new Date(b.date) || a.createdAt - b.createdAt);
      break;
    case 'amount-desc':
      list.sort((a, b) => b.amount - a.amount);
      break;
    case 'amount-asc':
      list.sort((a, b) => a.amount - b.amount);
      break;
    case 'category-asc':
      list.sort((a, b) => a.category.localeCompare(b.category));
      break;
  }

  return list;
}

// ============================================================
//  Render Transaction List
// ============================================================
function renderList() {
  const list = getFilteredSorted();
  txList.innerHTML = '';

  if (list.length === 0) {
    emptyState.classList.add('visible');
    return;
  }
  emptyState.classList.remove('visible');

  const monthlyExp  = currentMonthExpenses();
  const isOverLimit = spendingLimit > 0 && monthlyExp >= spendingLimit;

  list.forEach(tx => {
    const isExpense    = tx.type === 'expense';
    const sign         = isExpense ? '-' : '+';
    const amountClass  = isExpense ? 'tx-item__amount--expense' : 'tx-item__amount--income';
    const itemClass    = isExpense ? 'tx-item--expense' : 'tx-item--income';
    const overClass    = isExpense && isOverLimit ? ' tx-item--over-limit' : '';
    const formattedDate = new Date(tx.date + 'T00:00:00').toLocaleDateString('id-ID', {
      day: '2-digit', month: 'short', year: 'numeric'
    });

    const li = document.createElement('li');
    li.className = `tx-item ${itemClass}${overClass}`;
    li.dataset.id = tx.id;
    li.innerHTML = `
      <div class="tx-item__left">
        <span class="tx-item__description" title="${escapeHtml(tx.description)}">${escapeHtml(tx.description)}</span>
        <div class="tx-item__meta">
          <span class="tx-item__badge">${categoryEmoji(tx.category)} ${escapeHtml(tx.category)}</span>
          <span>${formattedDate}</span>
        </div>
      </div>
      <div class="tx-item__right">
        <span class="tx-item__amount ${amountClass}">${sign} ${formatRupiah(tx.amount)}</span>
        <div class="tx-item__actions">
          <button
            class="btn btn--ghost btn--sm"
            aria-label="Edit ${escapeHtml(tx.description)}"
            data-action="edit"
            data-id="${tx.id}"
          >✏️</button>
          <button
            class="btn btn--danger btn--sm"
            aria-label="Delete ${escapeHtml(tx.description)}"
            data-action="delete"
            data-id="${tx.id}"
          >🗑️</button>
        </div>
      </div>
    `;
    txList.appendChild(li);
  });
}

// Prevent XSS when inserting text into HTML
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Event delegation for edit / delete buttons
txList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id     = btn.dataset.id;
  const action = btn.dataset.action;

  if (action === 'edit') {
    const tx = transactions.find(t => t.id === id);
    if (tx) enterEditMode(tx);
  } else if (action === 'delete') {
    openDeleteModal(id);
  }
});

// ============================================================
//  Filter / Sort Change Listeners
// ============================================================
[filterType, filterCategory, sortBy].forEach(el => {
  el.addEventListener('change', renderList);
});

// ============================================================
//  Master Render
// ============================================================
function renderAll() {
  renderSummary();
  checkSpendingLimit();
  renderList();
  renderCharts();
}

// ============================================================
//  Charts — helpers
// ============================================================

/**
 * Read a CSS custom property value from :root (works for both themes
 * since the DOM already has the correct theme attribute applied).
 */
function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Shared Chart.js defaults derived from the current theme */
function chartDefaults() {
  const textColor   = cssVar('--color-text');
  const mutedColor  = cssVar('--color-text-muted');
  const borderColor = cssVar('--color-border');
  const surfaceColor = cssVar('--color-surface');
  return { textColor, mutedColor, borderColor, surfaceColor };
}

/** Palette for category slices – works on both light and dark */
const CATEGORY_COLORS = {
  Food:          '#f97316',
  Transport:     '#0ea5e9',
  Shopping:      '#a855f7',
  Health:        '#10b981',
  Entertainment: '#f43f5e',
  Education:     '#3b82f6',
  Salary:        '#16a34a',
  Other:         '#94a3b8'
};

/** Destroy an existing chart instance safely before recreating */
function destroyChart(instance) {
  if (instance) {
    try { instance.destroy(); } catch (_) { /* already destroyed */ }
  }
  return null;
}

// ============================================================
//  Chart Tab Switching
// ============================================================
chartTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    // Update tab active states
    chartTabs.forEach(t => {
      t.classList.remove('chart-tab--active');
      t.setAttribute('aria-selected', 'false');
    });
    tab.classList.add('chart-tab--active');
    tab.setAttribute('aria-selected', 'true');

    // Show matching panel
    const target = tab.dataset.chart;
    chartPanels.forEach(panel => {
      panel.classList.add('chart-panel--hidden');
    });
    document.getElementById(`chartPanel${capitalize(target)}`).classList.remove('chart-panel--hidden');
  });
});

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// ============================================================
//  Chart 1 – Expense by Category (Doughnut)
// ============================================================
function renderChartCategory() {
  chartInstanceCategory = destroyChart(chartInstanceCategory);

  // Aggregate expenses by category
  const totals = {};
  transactions.filter(t => t.type === 'expense').forEach(t => {
    totals[t.category] = (totals[t.category] || 0) + t.amount;
  });

  const categories = Object.keys(totals);
  const hasData    = categories.length > 0;

  chartEmptyCategory.classList.toggle('hidden', hasData);
  chartWrapCategory.classList.toggle('visible', hasData);

  if (!hasData) return;

  const { textColor, borderColor, surfaceColor } = chartDefaults();
  const labels  = categories.map(c => `${CATEGORY_EMOJI[c] || '📦'} ${c}`);
  const data    = categories.map(c => totals[c]);
  const colors  = categories.map(c => CATEGORY_COLORS[c] || '#94a3b8');

  chartInstanceCategory = new Chart(canvasCategory, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: colors.map(c => c + 'cc'),  // slight transparency
        borderColor:     colors,
        borderWidth: 2,
        hoverOffset: 8
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color:     textColor,
            padding:   14,
            font:      { size: 12, family: 'Segoe UI, system-ui, sans-serif' },
            boxWidth:  12,
            boxHeight: 12
          }
        },
        tooltip: {
          backgroundColor: surfaceColor,
          titleColor:      textColor,
          bodyColor:       textColor,
          borderColor:     borderColor,
          borderWidth:     1,
          padding:         10,
          callbacks: {
            label: (ctx) => {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const pct   = ((ctx.parsed / total) * 100).toFixed(1);
              return `  ${formatRupiah(ctx.parsed)}  (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

// ============================================================
//  Chart 2 – Monthly Income vs Expense (Bar)
// ============================================================
function renderChartMonthly() {
  chartInstanceMonthly = destroyChart(chartInstanceMonthly);

  if (transactions.length === 0) {
    chartEmptyMonthly.classList.remove('hidden');
    chartWrapMonthly.classList.remove('visible');
    return;
  }

  // Build a map: { "2025-06": { income: 0, expense: 0 }, … }
  const monthMap = {};
  transactions.forEach(t => {
    const key = t.date.slice(0, 7); // "YYYY-MM"
    if (!monthMap[key]) monthMap[key] = { income: 0, expense: 0 };
    monthMap[key][t.type] += t.amount;
  });

  // Sort months chronologically, keep last 12
  const sortedKeys = Object.keys(monthMap).sort().slice(-12);
  const hasData = sortedKeys.length > 0;

  chartEmptyMonthly.classList.toggle('hidden', hasData);
  chartWrapMonthly.classList.toggle('visible', hasData);
  if (!hasData) return;

  const labels  = sortedKeys.map(k => {
    const [year, month] = k.split('-');
    return new Date(Number(year), Number(month) - 1).toLocaleDateString('id-ID', {
      month: 'short', year: '2-digit'
    });
  });

  const { textColor, mutedColor, borderColor, surfaceColor } = chartDefaults();

  chartInstanceMonthly = new Chart(canvasMonthly, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Income',
          data:  sortedKeys.map(k => monthMap[k].income),
          backgroundColor: '#16a34acc',
          borderColor:     '#16a34a',
          borderWidth: 1,
          borderRadius: 4,
          borderSkipped: false
        },
        {
          label: 'Expense',
          data:  sortedKeys.map(k => monthMap[k].expense),
          backgroundColor: '#dc2626cc',
          borderColor:     '#dc2626',
          borderWidth: 1,
          borderRadius: 4,
          borderSkipped: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          ticks:  { color: mutedColor, font: { size: 12 } },
          grid:   { color: borderColor + '55' }
        },
        y: {
          ticks: {
            color: mutedColor,
            font:  { size: 12 },
            callback: (v) => 'Rp ' + Number(v).toLocaleString('id-ID', { notation: 'compact', maximumFractionDigits: 1 })
          },
          grid: { color: borderColor + '55' },
          beginAtZero: true
        }
      },
      plugins: {
        legend: {
          position: 'top',
          labels: {
            color: textColor,
            font:  { size: 13 },
            boxWidth:  12,
            boxHeight: 12,
            padding: 16
          }
        },
        tooltip: {
          backgroundColor: surfaceColor,
          titleColor:      textColor,
          bodyColor:       textColor,
          borderColor:     borderColor,
          borderWidth:     1,
          padding:         10,
          callbacks: {
            label: (ctx) => `  ${ctx.dataset.label}: ${formatRupiah(ctx.parsed.y)}`
          }
        }
      }
    }
  });
}

// ============================================================
//  Chart 3 – Overall Income vs Expense (Doughnut)
// ============================================================
function renderChartBalance() {
  chartInstanceBalance = destroyChart(chartInstanceBalance);

  const income  = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const hasData = income > 0 || expense > 0;

  chartEmptyBalance.classList.toggle('hidden', hasData);
  chartWrapBalance.classList.toggle('visible', hasData);
  if (!hasData) return;

  const { textColor, borderColor, surfaceColor } = chartDefaults();

  chartInstanceBalance = new Chart(canvasBalance, {
    type: 'doughnut',
    data: {
      labels: ['Income', 'Expense'],
      datasets: [{
        data:            [income, expense],
        backgroundColor: ['#16a34acc', '#dc2626cc'],
        borderColor:     ['#16a34a',   '#dc2626'],
        borderWidth: 2,
        hoverOffset: 8
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color:   textColor,
            padding: 16,
            font:    { size: 12, family: 'Segoe UI, system-ui, sans-serif' },
            boxWidth:  12,
            boxHeight: 12
          }
        },
        tooltip: {
          backgroundColor: surfaceColor,
          titleColor:      textColor,
          bodyColor:       textColor,
          borderColor:     borderColor,
          borderWidth:     1,
          padding:         10,
          callbacks: {
            label: (ctx) => {
              const total = income + expense;
              const pct   = total > 0 ? ((ctx.parsed / total) * 100).toFixed(1) : '0.0';
              return `  ${formatRupiah(ctx.parsed)}  (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

// ============================================================
//  Render All Charts
// ============================================================
function renderCharts() {
  // Guard: Chart.js might not be loaded yet (CDN race on very slow connections)
  if (typeof Chart === 'undefined') return;
  renderChartCategory();
  renderChartMonthly();
  renderChartBalance();
}

// ============================================================
//  Init
// ============================================================
(function init() {
  loadFromStorage();
  setDefaultDate();
  renderAll();
})();
