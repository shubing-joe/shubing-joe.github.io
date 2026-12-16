'use strict';
const el = id => document.getElementById(id);
const tables = {A:null, B:null};
const initialNotice = el('notice').textContent;
let summary;

function parseTable(text) {
  if (!text.trim() || text.includes('\0')) throw Error('文件为空或编码不受支持。');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closed = false;
  let delimiter = '';
  let cells = 0;
  function finishField() {
    if (++cells > 1500000 || row.length >= 2000) throw Error('单表最多 2000 列、150 万个单元格。');
    row.push(field);
    field = '';
    closed = false;
  }
  function finishRow() {
    if (!row.length && !field.length && !closed) return;
    finishField();
    if (rows.length && row.length !== rows[0].length) throw Error(`第 ${rows.length+1} 条记录与表头列数不同。`);
    if (rows.length > 100000) throw Error('文件超过 10 万条记录。');
    rows.push(row);
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
      continue;
    }
    if (!delimiter && !rows.length && [',',';','\t'].includes(c)) delimiter = c;
    if (c === '\r' || c === '\n') {
      finishRow();
      if (c === '\r' && text[i+1] === '\n') i++;
    } else if (c === delimiter) finishField();
    else if (closed) throw Error('引号结束后出现意外字符。');
    else if (c === '"') {
      if (field) throw Error('字段内的引号需要成对转义。');
      quoted = true;
    } else field += c;
  }
  if (quoted) throw Error('文件中有未闭合的引号。');
  finishRow();
  const header = rows.shift();
  if (!header || header.some(k => !k.trim()) || new Set(header).size !== header.length) {
    throw Error('列名需要非空且唯一。');
  }
  return {header,rows};
}

function indexTable(table, column) {
  const freq = new Map();
  let empty = 0;
  for (const row of table.rows) {
    const value = row[column];
    if (!value.trim()) empty++;
    else freq.set(value, (freq.get(value) || 0) + 1);
  }
  return {freq, empty};
}

function compare(a, b, leftColumn, rightColumn, group) {
  const left = indexTable(a, leftColumn);
  const right = indexTable(b, rightColumn);
  const issues = [];
  const groups = new Map();
  let joined = 0;
  let dropped = left.empty;
  let unused = right.empty;
  let duplicates = 0;
  for (const key of new Set([...left.freq.keys(), ...right.freq.keys()])) {
    const l = left.freq.get(key) || 0;
    const r = right.freq.get(key) || 0;
    if (l > 1 || r > 1) duplicates++;
    if (!l) unused += r;
    if (!r) dropped += l;
    if (l !== 1 || r !== 1) issues.push([key, l, r, l*r]);
    joined += l*r;
  }
  if (group >= 0) {
    for (const row of a.rows) {
      const name = row[group];
      const count = groups.get(name) || {name,before:0,after:0};
      count.before++;
      count.after += right.freq.get(row[leftColumn]) || 0;
      groups.set(name, count);
    }
  }
  const report = {
    leftRows:a.rows.length, rightRows:b.rows.length, joinedRows:joined,
    leftUnmatched:dropped, rightUnmatched:unused, repeatedLeftRows:joined-a.rows.length+dropped,
    duplicateKeys:duplicates, emptyLeft:left.empty, emptyRight:right.empty,
    categories:Array.from(groups.values()).sort((x,y) => Math.abs(y.before-y.after) - Math.abs(x.before-x.after)),
  };
  return {report,issues};
}

function node(tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function renderTable(id, title, labels, rows) {
  const block = el(id);
  block.replaceChildren();
  if (!rows.length) return;
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  labels.forEach(label => header.append(node('th',label)));
  const body = table.createTBody();
  for (const data of rows.slice(0,20)) {
    const tr = body.insertRow();
    data.forEach(value => tr.append(node('td', value === '' ? '（空值）' : value)));
  }
  block.append(node('h3',`${title} · ${rows.length}`), table);
}

function update() {
  summary = undefined;
  el('report').hidden = true;
  if (!tables.A || !tables.B) {
    for (const id of ['stats','groups','problems']) el(id).replaceChildren();
    el('notice').textContent = initialNotice;
    return;
  }
  const {report,issues} = compare(tables.A, tables.B, +el('keyA').value, +el('keyB').value, +el('group').value);
  summary = report;
  el('notice').textContent = `左表空键 ${report.emptyLeft} 行，右表空键 ${report.emptyRight} 行，均计入未匹配。右表重复匹配使结果额外产生 ${report.repeatedLeftRows} 行。`;
  const stats = [['内连接后行数',report.joinedRows],['左表未匹配行',report.leftUnmatched],['右表未匹配行',report.rightUnmatched],['重复键数',report.duplicateKeys]];
  el('stats').replaceChildren(...stats.map(([label,total]) => {
    const box = node('div',label);
    box.append(node('b',total.toLocaleString('zh-CN')));
    return box;
  }));
  renderTable('groups','分类计数',['类别','左表','合并后','变化'],report.categories.map(c=>[c.name,c.before,c.after,c.after-c.before]));
  renderTable('problems','未匹配或重复的非空键',['键值','左表行','右表行','合并后'],issues);
  el('report').hidden = false;
}

function assign(side, table, description) {
  tables[side] = table;
  const key = el('key'+side);
  const header = table?.header || [];
  key.replaceChildren(...header.map((name,i)=>new Option(name, i)));
  key.disabled = !table;
  if (!table) key.add(new Option('请先选择文件'));
  el('info'+side).textContent = table ? `${description} · ${table.rows.length} 行，${header.length} 列` : description;
  if (side === 'A') {
    el('group').replaceChildren(new Option('只看总行数','-1'), ...header.map((name,i)=>new Option(name,i)));
    el('group').disabled = !table;
  }
  const other = side === 'A' ? 'B' : 'A';
  if (table && tables[other]) {
    const otherHeader = tables[other].header[+el('key'+other).value];
    const index = header.indexOf(otherHeader);
    if (index >= 0) key.value = String(index);
  }
  update();
}

async function loadFile(side) {
  const input = el('file'+side);
  const file = input.files[0];
  assign(side,null,'读取中…');
  if (!file) return assign(side,null,'请选择文件');
  try {
    if (file.size > 10 * 1024 * 1024) throw Error('文件大于 10 MiB。');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (file !== input.files[0]) return;
    let encoding = 'utf-8';
    if (bytes[0] === 255 && bytes[1] === 254) encoding = 'utf-16le';
    if (bytes[0] === 254 && bytes[1] === 255) encoding = 'utf-16be';
    const text = new TextDecoder(encoding,{fatal:true}).decode(bytes);
    assign(side,parseTable(text),'已读取');
  } catch (err) {
    if (file === input.files[0]) assign(side,null,err instanceof TypeError ? '无法解码，请另存为 UTF-8 文本。' : err.message);
  }
}

for (const side of ['A','B']) {
  el('file'+side).onchange = () => loadFile(side);
  el('key'+side).onchange = update;
}
el('group').onchange = update;
el('clear').onclick = () => {
  for (const side of ['A','B']) {
    el('file'+side).value = '';
    assign(side,null,'首行需要有列名');
  }
};
el('example').onclick = () => {
  el('clear').click();
  assign('A',parseTable('编号,初判\nA,通过\nB,未通过\nC,未通过\nD,通过\nE,未通过'), '示例记录');
  assign('B',parseTable('编号,来源\nA,组一\nA,组二\nB,组二\nD,组一\nE,组三'), '示例记录');
  el('group').value = '1';
  update();
  el('report').scrollIntoView({block:'nearest'});
};
el('save').onclick = () => {
  if (!summary) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(summary,null,2)], {type:'application/json'}));
  link.download = 'join-summary.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
