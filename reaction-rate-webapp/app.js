'use strict';

const EXAMPLE_DATA = [
  { time: 0, concentration: 0.40 },
  { time: 5, concentration: 0.28 },
  { time: 10, concentration: 0.20 },
  { time: 15, concentration: 0.14 },
  { time: 20, concentration: 0.10 }
];

const state = {
  rows: [],
  results: null,
  bestModel: null
};

const elements = {
  inputTableBody: document.getElementById('inputTableBody'),
  resultTableBody: document.getElementById('resultTableBody'),
  transformTableBody: document.getElementById('transformTableBody'),
  inputMessage: document.getElementById('inputMessage'),
  statusBanner: document.getElementById('statusBanner'),
  resultSummary: document.getElementById('resultSummary'),
  calculationDetails: document.getElementById('calculationDetails'),
  modelSelect: document.getElementById('modelSelect'),
  predictionTime: document.getElementById('predictionTime'),
  predictionResult: document.getElementById('predictionResult'),
  predictBtn: document.getElementById('predictBtn')
};

const MODEL_META = {
  0: {
    name: '0차 반응',
    short: '0차',
    linear: '[A] = mt + b',
    yLabel: '[A]',
    transform: value => value,
    inverse: value => value,
    kFromSlope: slope => -slope,
    predictFromRegression: (regression, t) => regression.slope * t + regression.intercept,
    concentrationEquation: result => `[A] = ${formatSignedLine(result.regression.slope, result.regression.intercept, 't')}`,
    unit: 'M·s⁻¹'
  },
  1: {
    name: '1차 반응',
    short: '1차',
    linear: 'ln[A] = mt + b',
    yLabel: 'ln[A]',
    transform: value => Math.log(value),
    inverse: value => Math.exp(value),
    kFromSlope: slope => -slope,
    predictFromRegression: (regression, t) => Math.exp(regression.slope * t + regression.intercept),
    concentrationEquation: result => `[A] = ${formatNumber(Math.exp(result.regression.intercept), 6)}e^(${formatNumber(result.regression.slope, 6)}t)`,
    unit: 's⁻¹'
  },
  2: {
    name: '2차 반응',
    short: '2차',
    linear: '1/[A] = mt + b',
    yLabel: '1/[A]',
    transform: value => 1 / value,
    inverse: value => 1 / value,
    kFromSlope: slope => slope,
    predictFromRegression: (regression, t) => 1 / (regression.slope * t + regression.intercept),
    concentrationEquation: result => `[A] = 1 / (${formatSignedLine(result.regression.slope, result.regression.intercept, 't')})`,
    unit: 'M⁻¹·s⁻¹'
  }
};

function init() {
  bindEvents();
  loadExampleData(false);
  registerServiceWorker();
}

function bindEvents() {
  document.getElementById('loadExampleBtn').addEventListener('click', () => loadExampleData(true));
  document.getElementById('resetBtn').addEventListener('click', resetApp);
  document.getElementById('addRowBtn').addEventListener('click', () => addRow('', ''));
  document.getElementById('sortBtn').addEventListener('click', sortRows);
  document.getElementById('analyzeBtn').addEventListener('click', analyze);
  elements.modelSelect.addEventListener('change', renderCalculationDetails);
  elements.predictBtn.addEventListener('click', predictConcentration);
  elements.predictionTime.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !elements.predictBtn.disabled) predictConcentration();
  });
  document.querySelectorAll('.nav-item').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      const target = document.getElementById(button.dataset.target);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function loadExampleData(showMessage = true) {
  state.rows = EXAMPLE_DATA.map(item => ({ ...item }));
  renderInputRows();
  clearAnalysis();
  if (showMessage) setInputMessage('예시 데이터를 불러왔습니다.', 'success');
}

function resetApp() {
  state.rows = [
    { time: '', concentration: '' },
    { time: '', concentration: '' },
    { time: '', concentration: '' }
  ];
  renderInputRows();
  clearAnalysis();
  setInputMessage('입력값을 초기화했습니다.', 'success');
}

function addRow(time = '', concentration = '') {
  syncRowsFromInputs();
  state.rows.push({ time, concentration });
  renderInputRows();
}

function renderInputRows() {
  elements.inputTableBody.innerHTML = '';
  state.rows.forEach((row, index) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${index + 1}</td>
      <td><input class="time-input" type="number" step="any" min="0" value="${escapeAttribute(row.time)}" aria-label="${index + 1}번째 시간" /></td>
      <td><input class="concentration-input" type="number" step="any" min="0" value="${escapeAttribute(row.concentration)}" aria-label="${index + 1}번째 농도" /></td>
      <td><button class="delete-row" type="button" aria-label="${index + 1}번째 행 삭제">⌫</button></td>
    `;
    tr.querySelector('.delete-row').addEventListener('click', () => deleteRow(index));
    elements.inputTableBody.appendChild(tr);
  });
}

function deleteRow(index) {
  syncRowsFromInputs();
  if (state.rows.length <= 3) {
    setInputMessage('최소 3개 행은 유지해야 합니다.', 'error');
    return;
  }
  state.rows.splice(index, 1);
  renderInputRows();
  clearAnalysis();
}

function syncRowsFromInputs() {
  const timeInputs = [...document.querySelectorAll('.time-input')];
  const concentrationInputs = [...document.querySelectorAll('.concentration-input')];
  state.rows = timeInputs.map((input, index) => ({
    time: input.value,
    concentration: concentrationInputs[index].value
  }));
}

function sortRows() {
  syncRowsFromInputs();
  const parsed = state.rows.map(row => ({
    time: row.time === '' ? '' : Number(row.time),
    concentration: row.concentration === '' ? '' : Number(row.concentration)
  }));
  parsed.sort((a, b) => {
    if (a.time === '') return 1;
    if (b.time === '') return -1;
    return a.time - b.time;
  });
  state.rows = parsed;
  renderInputRows();
  setInputMessage('시간 기준으로 정렬했습니다.', 'success');
}

function validateAndReadData() {
  syncRowsFromInputs();
  const clean = [];
  for (let i = 0; i < state.rows.length; i += 1) {
    const row = state.rows[i];
    if (row.time === '' && row.concentration === '') continue;
    const time = Number(row.time);
    const concentration = Number(row.concentration);
    if (!Number.isFinite(time) || !Number.isFinite(concentration)) {
      throw new Error(`${i + 1}번째 행의 시간과 농도를 숫자로 입력하세요.`);
    }
    if (time < 0) throw new Error(`${i + 1}번째 행의 시간은 0 이상이어야 합니다.`);
    if (concentration <= 0) throw new Error(`${i + 1}번째 행의 농도는 0보다 커야 합니다.`);
    clean.push({ time, concentration });
  }
  if (clean.length < 3) throw new Error('분석하려면 유효한 데이터가 최소 3개 필요합니다.');
  clean.sort((a, b) => a.time - b.time);
  const duplicate = clean.some((item, index) => index > 0 && item.time === clean[index - 1].time);
  if (duplicate) throw new Error('같은 시간값이 중복되어 있습니다. 각 시간은 서로 달라야 합니다.');
  return clean;
}

function linearRegression(xValues, yValues) {
  const n = xValues.length;
  const meanX = average(xValues);
  const meanY = average(yValues);
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < n; i += 1) {
    numerator += (xValues[i] - meanX) * (yValues[i] - meanY);
    denominator += (xValues[i] - meanX) ** 2;
  }
  if (Math.abs(denominator) < 1e-15) throw new Error('시간값의 변화가 없어 회귀직선을 계산할 수 없습니다.');
  const slope = numerator / denominator;
  const intercept = meanY - slope * meanX;
  const predicted = xValues.map(x => slope * x + intercept);
  const residuals = yValues.map((y, i) => y - predicted[i]);
  const sse = residuals.reduce((sum, r) => sum + r ** 2, 0);
  const sst = yValues.reduce((sum, y) => sum + (y - meanY) ** 2, 0);
  const r2 = Math.abs(sst) < 1e-15 ? 1 : 1 - sse / sst;
  return { n, meanX, meanY, numerator, denominator, slope, intercept, predicted, residuals, sse, r2 };
}

function evaluateModel(order, data) {
  const meta = MODEL_META[order];
  const xValues = data.map(item => item.time);
  const transformed = data.map(item => meta.transform(item.concentration));
  const regression = linearRegression(xValues, transformed);
  const predictedConcentrations = xValues.map(t => meta.predictFromRegression(regression, t));
  const concentrationResiduals = data.map((item, i) => item.concentration - predictedConcentrations[i]);
  const concentrationSSE = concentrationResiduals.reduce((sum, value) => sum + value ** 2, 0);
  const k = meta.kFromSlope(regression.slope);
  return {
    order,
    meta,
    data,
    transformed,
    regression,
    predictedConcentrations,
    concentrationResiduals,
    concentrationSSE,
    k,
    validK: k >= 0
  };
}

function analyze() {
  try {
    const data = validateAndReadData();
    state.rows = data.map(item => ({ ...item }));
    renderInputRows();
    const results = [0, 1, 2].map(order => evaluateModel(order, data));
    const physicallyValid = results.filter(result => result.validK);
    const candidates = physicallyValid.length ? physicallyValid : results;
    const bestModel = [...candidates].sort((a, b) => a.concentrationSSE - b.concentrationSSE)[0];
    state.results = results;
    state.bestModel = bestModel;

    renderTransformTable(data);
    renderResults(results, bestModel);
    elements.modelSelect.disabled = false;
    elements.modelSelect.value = String(bestModel.order);
    renderCalculationDetails();
    elements.predictBtn.disabled = false;
    renderCharts(data, results, bestModel);
    setStatus('success', `분석 완료! ${bestModel.meta.name} 모델이 가장 적합합니다.`, `농도 기준 잔차제곱합이 가장 작고, 결정계수 R²는 ${formatNumber(bestModel.regression.r2, 6)}입니다.`);
    setInputMessage('', 'success');
    document.getElementById('result-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    setStatus('error', '분석할 수 없습니다.', error.message);
    setInputMessage(error.message, 'error');
  }
}

function renderTransformTable(data) {
  elements.transformTableBody.innerHTML = data.map(item => `
    <tr>
      <td>${formatNumber(item.time, 4)}</td>
      <td>${formatNumber(item.concentration, 6)}</td>
      <td>${formatNumber(Math.log(item.concentration), 6)}</td>
      <td>${formatNumber(1 / item.concentration, 6)}</td>
    </tr>
  `).join('');
}

function renderResults(results, bestModel) {
  elements.resultTableBody.innerHTML = results.map(result => {
    const invalid = !result.validK;
    return `
      <tr class="${result.order === bestModel.order ? 'best-model' : ''}">
        <td>${result.meta.name}</td>
        <td>${result.meta.linear}</td>
        <td>${formatNumber(result.k, 8)} ${result.meta.unit}</td>
        <td>${formatNumber(result.regression.r2, 8)}</td>
        <td>${formatScientific(result.concentrationSSE)}</td>
        <td>${invalid ? '기울기 부적합' : result.order === bestModel.order ? '최적' : '비교'}</td>
      </tr>
    `;
  }).join('');

  const secondBest = [...results].filter(item => item.order !== bestModel.order).sort((a, b) => a.concentrationSSE - b.concentrationSSE)[0];
  const ratio = secondBest && bestModel.concentrationSSE > 0 ? secondBest.concentrationSSE / bestModel.concentrationSSE : Infinity;
  elements.resultSummary.classList.remove('muted');
  elements.resultSummary.innerHTML = `입력 자료는 검토한 0차·1차·2차 모델 중 <strong>${bestModel.meta.name}</strong>에 가장 잘 부합합니다. ` +
    `두 번째 모델보다 농도 기준 오차가 ${Number.isFinite(ratio) ? formatNumber(ratio, 2) + '배 작습니다.' : '뚜렷하게 작습니다.'}`;
}

function renderCalculationDetails() {
  if (!state.results) return;
  const order = Number(elements.modelSelect.value);
  const result = state.results.find(item => item.order === order);
  const r = result.regression;
  elements.calculationDetails.classList.remove('muted');
  elements.calculationDetails.innerHTML = `
    <div class="calculation-equation">${result.meta.yLabel} = ${formatSignedLine(r.slope, r.intercept, 't')}</div>
    <dl>
      <dt>자료 개수</dt><dd>${r.n}</dd>
      <dt>시간 평균</dt><dd>${formatNumber(r.meanX, 8)}</dd>
      <dt>${result.meta.yLabel} 평균</dt><dd>${formatNumber(r.meanY, 8)}</dd>
      <dt>기울기 분자</dt><dd>${formatNumber(r.numerator, 10)}</dd>
      <dt>기울기 분모</dt><dd>${formatNumber(r.denominator, 10)}</dd>
      <dt>기울기 m</dt><dd>${formatNumber(r.slope, 10)}</dd>
      <dt>절편 b</dt><dd>${formatNumber(r.intercept, 10)}</dd>
      <dt>속도상수 k</dt><dd>${formatNumber(result.k, 10)} ${result.meta.unit}</dd>
      <dt>결정계수 R²</dt><dd>${formatNumber(r.r2, 10)}</dd>
      <dt>변환값 잔차제곱합</dt><dd>${formatScientific(r.sse)}</dd>
      <dt>농도 기준 잔차제곱합</dt><dd>${formatScientific(result.concentrationSSE)} M²</dd>
      <dt>농도 예측식</dt><dd>${result.meta.concentrationEquation(result)}</dd>
    </dl>
  `;
}

function predictConcentration() {
  if (!state.bestModel) return;
  const time = Number(elements.predictionTime.value);
  if (!Number.isFinite(time) || time < 0) {
    elements.predictionResult.className = 'prediction-result';
    elements.predictionResult.innerHTML = '<span style="color:#b91c1c">예측 시간은 0 이상의 숫자여야 합니다.</span>';
    return;
  }
  const model = state.bestModel;
  const concentration = model.meta.predictFromRegression(model.regression, time);
  if (!Number.isFinite(concentration) || concentration < 0) {
    elements.predictionResult.className = 'prediction-result';
    elements.predictionResult.innerHTML = '<span style="color:#b91c1c">선택한 시간에서는 물리적으로 유효한 농도를 계산할 수 없습니다.</span>';
    return;
  }
  let extra = '';
  if (model.order === 1 && model.k > 0) extra = `반감기: ${formatNumber(Math.log(2) / model.k, 4)} s`;
  elements.predictionResult.className = 'prediction-result';
  elements.predictionResult.innerHTML = `
    <div>
      <span>${formatNumber(time, 4)}초에서의 예측 농도</span>
      <strong>${formatNumber(concentration, 7)} M</strong>
      <small>${model.meta.name} 기준 · ${extra || model.meta.concentrationEquation(model)}</small>
    </div>
  `;
}

function clearAnalysis() {
  state.results = null;
  state.bestModel = null;
  elements.resultTableBody.innerHTML = '<tr><td colspan="6" class="placeholder-cell">분석 결과가 여기에 표시됩니다.</td></tr>';
  elements.transformTableBody.innerHTML = '<tr><td colspan="4" class="placeholder-cell">분석 후 변환값이 표시됩니다.</td></tr>';
  elements.resultSummary.className = 'result-summary muted';
  elements.resultSummary.textContent = '입력 데이터를 분석하면 최적 모델과 판단 근거가 표시됩니다.';
  elements.calculationDetails.className = 'calculation-details muted';
  elements.calculationDetails.textContent = '분석 후 평균, 기울기, 절편, 직선식과 속도상수가 표시됩니다.';
  elements.modelSelect.disabled = true;
  elements.predictBtn.disabled = true;
  elements.predictionResult.className = 'prediction-result muted';
  elements.predictionResult.textContent = '분석을 완료하면 선택된 모델로 농도를 예측할 수 있습니다.';
  setStatus('muted', '분석 전입니다.', '시간과 농도를 입력한 뒤 ‘분석 시작’을 누르세요.');
  ['concentrationChart', 'zeroChart', 'firstChart', 'secondChart', 'residualChart'].forEach(id => drawEmptyChart(document.getElementById(id), '분석 후 그래프가 표시됩니다.'));
}

function renderCharts(data, results, bestModel) {
  const times = data.map(item => item.time);
  const concentrations = data.map(item => item.concentration);
  const denseTimes = makeDenseRange(Math.min(...times), Math.max(...times), 80);

  drawLineChart(document.getElementById('concentrationChart'), {
    x: times,
    points: concentrations,
    lines: results.map((result, index) => ({
      x: denseTimes,
      y: denseTimes.map(t => result.meta.predictFromRegression(result.regression, t)),
      label: result.meta.short,
      className: `series-${index}`
    })),
    xLabel: '시간 (s)',
    yLabel: '농도 (M)',
    zeroLine: false
  });

  [0, 1, 2].forEach((order, index) => {
    const result = results.find(item => item.order === order);
    const svg = document.getElementById(['zeroChart', 'firstChart', 'secondChart'][index]);
    const yValues = result.transformed;
    const minT = Math.min(...times);
    const maxT = Math.max(...times);
    drawLineChart(svg, {
      x: times,
      points: yValues,
      lines: [{
        x: [minT, maxT],
        y: [result.regression.slope * minT + result.regression.intercept, result.regression.slope * maxT + result.regression.intercept],
        label: '회귀선',
        className: 'regression-line'
      }],
      xLabel: '시간 (s)',
      yLabel: result.meta.yLabel,
      zeroLine: false
    });
  });

  drawLineChart(document.getElementById('residualChart'), {
    x: times,
    points: bestModel.concentrationResiduals,
    lines: [],
    xLabel: '시간 (s)',
    yLabel: '잔차 (M)',
    zeroLine: true
  });
}

function drawEmptyChart(svg, text) {
  const width = 320;
  const height = 235;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.innerHTML = `<rect x="0" y="0" width="${width}" height="${height}" rx="8" fill="#ffffff" />
    <text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#94a3b8" font-size="13">${text}</text>`;
}

function drawLineChart(svg, options) {
  const width = 320;
  const height = 235;
  const margin = { top: 18, right: 16, bottom: 42, left: 48 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const allX = [...options.x, ...options.lines.flatMap(line => line.x)];
  const allY = [...options.points, ...options.lines.flatMap(line => line.y)].filter(Number.isFinite);
  if (!allX.length || !allY.length) return drawEmptyChart(svg, '표시할 데이터가 없습니다.');
  let minX = Math.min(...allX);
  let maxX = Math.max(...allX);
  let minY = Math.min(...allY);
  let maxY = Math.max(...allY);
  if (options.zeroLine) {
    minY = Math.min(minY, 0);
    maxY = Math.max(maxY, 0);
  }
  const xPad = (maxX - minX || 1) * 0.05;
  const yPad = (maxY - minY || 1) * 0.12;
  minX -= xPad; maxX += xPad; minY -= yPad; maxY += yPad;
  const sx = x => margin.left + ((x - minX) / (maxX - minX)) * plotW;
  const sy = y => margin.top + plotH - ((y - minY) / (maxY - minY)) * plotH;
  const ticks = 4;
  const colors = ['#f59e0b', '#10b981', '#7c3aed', '#0ea5e9'];

  let content = `<rect x="0" y="0" width="${width}" height="${height}" rx="8" fill="#fff" />`;
  for (let i = 0; i <= ticks; i += 1) {
    const tx = minX + (maxX - minX) * i / ticks;
    const ty = minY + (maxY - minY) * i / ticks;
    const xPos = sx(tx);
    const yPos = sy(ty);
    content += `<line x1="${xPos}" y1="${margin.top}" x2="${xPos}" y2="${margin.top + plotH}" stroke="#eef2f7" />`;
    content += `<line x1="${margin.left}" y1="${yPos}" x2="${margin.left + plotW}" y2="${yPos}" stroke="#eef2f7" />`;
    content += `<text x="${xPos}" y="${height - 22}" text-anchor="middle" fill="#64748b" font-size="10">${formatAxis(tx)}</text>`;
    content += `<text x="${margin.left - 7}" y="${yPos + 3}" text-anchor="end" fill="#64748b" font-size="10">${formatAxis(ty)}</text>`;
  }
  content += `<line x1="${margin.left}" y1="${margin.top + plotH}" x2="${margin.left + plotW}" y2="${margin.top + plotH}" stroke="#94a3b8" />`;
  content += `<line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotH}" stroke="#94a3b8" />`;
  if (options.zeroLine && minY <= 0 && maxY >= 0) {
    content += `<line x1="${margin.left}" y1="${sy(0)}" x2="${margin.left + plotW}" y2="${sy(0)}" stroke="#64748b" stroke-dasharray="4 4" />`;
  }
  options.lines.forEach((line, index) => {
    const points = line.x.map((x, i) => `${sx(x)},${sy(line.y[i])}`).join(' ');
    content += `<polyline points="${points}" fill="none" stroke="${colors[index % colors.length]}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />`;
  });
  options.x.forEach((x, i) => {
    content += `<circle cx="${sx(x)}" cy="${sy(options.points[i])}" r="3.5" fill="#2563eb" stroke="#fff" stroke-width="1.5" />`;
  });
  content += `<text x="${margin.left + plotW / 2}" y="${height - 4}" text-anchor="middle" fill="#475569" font-size="10.5">${options.xLabel}</text>`;
  content += `<text x="13" y="${margin.top + plotH / 2}" text-anchor="middle" transform="rotate(-90 13 ${margin.top + plotH / 2})" fill="#475569" font-size="10.5">${options.yLabel}</text>`;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.innerHTML = content;
}

function setStatus(type, title, description) {
  elements.statusBanner.className = `status-banner ${type}`;
  elements.statusBanner.querySelector('.status-icon').textContent = type === 'success' ? '✓' : type === 'error' ? '!' : 'i';
  elements.statusBanner.querySelector('strong').textContent = title;
  elements.statusBanner.querySelector('span').textContent = description;
}

function setInputMessage(message, type) {
  elements.inputMessage.textContent = message;
  elements.inputMessage.style.color = type === 'success' ? '#15803d' : '#b91c1c';
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function makeDenseRange(min, max, count) {
  if (min === max) return [min];
  return Array.from({ length: count }, (_, index) => min + (max - min) * index / (count - 1));
}

function formatNumber(value, digits = 6) {
  if (!Number.isFinite(value)) return '계산 불가';
  const abs = Math.abs(value);
  if (abs !== 0 && (abs >= 1e6 || abs < 1e-5)) return value.toExponential(4);
  return Number(value.toFixed(digits)).toString();
}

function formatScientific(value) {
  if (!Number.isFinite(value)) return '계산 불가';
  return value === 0 ? '0' : value.toExponential(6);
}

function formatAxis(value) {
  const abs = Math.abs(value);
  if (abs >= 1000 || (abs > 0 && abs < 0.01)) return value.toExponential(1);
  return Number(value.toFixed(2)).toString();
}

function formatSignedLine(slope, intercept, variable) {
  const sign = intercept >= 0 ? '+' : '-';
  return `${formatNumber(slope, 8)}${variable} ${sign} ${formatNumber(Math.abs(intercept), 8)}`;
}

function escapeAttribute(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
}

init();
