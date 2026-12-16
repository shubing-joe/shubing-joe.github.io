'use strict';
const byId = id => document.getElementById(id);
const allCases = new Map();
let current;
let matchedOnly = false;

function gap(counts) {
  return counts[0] - counts[1];
}

function explain([yes, no, skipped]) {
  return `${yes} 是 / ${no} 否 / ${skipped} 未分析`;
}

function showCase(key, saveLink) {
  current = allCases.get(key);
  const {h, p, full, matched} = current;
  const title = `假设 ${h} · 参与者 ${p}`;
  byId('case').textContent = title;
  for (const button of byId('cells').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', button.dataset.key === key);
  }
  const direction = gap(full) * gap(matched);
  const result = direction < 0 ? '多数方向翻转' : direction === 0 ? '有一组票数持平' : '多数方向相同';
  byId('finding').textContent = `${title}　${result}\n完整表　${explain(full)}\n匹配后　${explain(matched)}`;
  byId('permalink').href = `#${key}`;
  if (saveLink) history.replaceState(null, '', `#${key}`);
  showCounts();
}

function showCounts() {
  const {full, matched} = current;
  const counts = matchedOnly ? matched : full;
  byId('matrixFull').setAttribute('aria-pressed', !matchedOnly);
  byId('matrixMatched').setAttribute('aria-pressed', matchedOnly);
  byId('size').textContent = `${counts.reduce((a,b) => a + b)} 个团队`;
  byId('full').setAttribute('aria-pressed', !matchedOnly);
  byId('matched').setAttribute('aria-pressed', matchedOnly);
  const dots = [];
  const categories = ['yes','no','skip'];
  for (const [index, category] of categories.entries()) {
    for (let i = 0; i < full[index]; i++) {
      const dot = document.createElement('i');
      dot.className = category;
      if (i >= matched[index]) dot.classList.add(matchedOnly ? 'excluded' : 'pending');
      dots.push(dot);
    }
  }
  byId('dots').replaceChildren(...dots);
  ['numYes','numNo','numSkip'].forEach((id, index) => byId(id).textContent = counts[index]);
  const difference = gap(counts);
  const lead = difference ? `“${difference > 0 ? '是' : '否'}”多 ${Math.abs(difference)} 票。` : '双方票数相同。';
  byId('caption').textContent = lead + (matchedOnly ? '虚线圆圈标出合并时被排除的 5 支团队。' : '每点一队，外圈标出方法表缺少的 5 支团队。');
  for (const button of byId('cells').querySelectorAll('button')) {
    const row = allCases.get(button.dataset.key);
    const value = gap(matchedOnly ? row.matched : row.full);
    button.textContent = value > 0 ? `+${value}` : value;
    button.className = value === 0 ? 'tie' : (value < 0 ? 'neg' : 'pos') + Math.min(4, Math.ceil(Math.abs(value) / 7));
    button.setAttribute('aria-label', `假设 ${row.h} 参与者 ${row.p}，人数差 ${value}`);
  }
}

function label(text) {
  const span = document.createElement('span');
  span.textContent = text;
  byId('cells').append(span);
}

async function start() {
  const response = await fetch('./results.json');
  if (!response.ok) throw new Error('Missing results');
  const {cases} = await response.json();
  if (cases.length !== 40) throw new Error('Incomplete table');
  label('');
  for (let i=1; i<=10; i++) label(i);
  for (const row of cases) {
    const key = `h${row.h}-p${row.p}`;
    allCases.set(key, row);
    if (row.p === 1) label(`H${row.h}`);
    const button = document.createElement('button');
    button.dataset.key = key;
    button.addEventListener('click', () => showCase(key, true));
    byId('cells').append(button);
  }
  for (const mode of ['full', 'matched', 'matrixFull', 'matrixMatched']) {
    byId(mode).addEventListener('click', () => {
      matchedOnly = mode === 'matched' || mode === 'matrixMatched';
      showCounts();
    });
  }
  const hash = location.hash.slice(1);
  showCase(allCases.has(hash) ? hash : 'h3-p5', false);
  window.addEventListener('hashchange', () => {
    const key = location.hash.slice(1);
    if (allCases.has(key)) {
      showCase(key, false);
      byId('experiment').scrollIntoView({block:'center'});
    }
  });
}
start().catch(() => {
  byId('caption').textContent = '汇总数据暂时无法加载，请刷新页面。';
  byId('finding').textContent = '下方提供原始数据和复算脚本。';
  byId('full').disabled = byId('matched').disabled = true;
});
