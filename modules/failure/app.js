(() => {
  'use strict';

  const REFERENCE_RATE = 3;
  const REFERENCE_INVERSE_RATE = 1 / REFERENCE_RATE;
  const DAY_MS = 86400000;
  const failureRoot = document.getElementById('failure-module');
  const $ = (id) => failureRoot.querySelector(`#${id}`);
  const ui = {
    csv: $('csv-file'), select: $('select-file'), run: $('run-code'), fileName: $('file-name'),
    loaded: $('loaded-status'), classification: $('classification-status'),
    equation: $('equation'), pillar: $('pillar-select'), graph: $('graph'), feedback: $('feedback'),
    saveGraph: $('save-graph'), exportSafe: $('export-safe'),
    exportUnsafe: $('export-unsafe'), exportReport: $('export-report')
  };
  let sourceFile = null;
  let results = [];
  let resultById = new Map();
  let activeResult = null;

  drawChart(ui.graph, null);

  ui.select.addEventListener('click', () => ui.csv.click());
  ui.csv.addEventListener('change', () => {
    sourceFile = ui.csv.files?.[0] || null;
    ui.fileName.textContent = sourceFile ? sourceFile.name : 'No CSV file selected';
    clearResults();
    ui.run.disabled = !sourceFile;
    setFeedback(sourceFile ? 'CSV selected. Click Run to analyze it.' : '');
  });
  ui.run.addEventListener('click', runAnalysis);
  ui.pillar.addEventListener('change', () => showResult(resultById.get(ui.pillar.value)));
  ui.saveGraph.addEventListener('click', saveCurrentGraph);
  ui.exportSafe.addEventListener('click', () => exportCategory('Safe'));
  ui.exportUnsafe.addEventListener('click', () => exportCategory('Unsafe'));
  ui.exportReport.addEventListener('click', exportReport);

  function setFeedback(message, error = false) {
    ui.feedback.textContent = message || '';
    ui.feedback.className = `feedback${message ? (error ? ' error' : ' success') : ''}`;
  }

  function clearResults() {
    results = [];
    resultById = new Map();
    activeResult = null;
    ui.loaded.textContent = '';
    ui.classification.textContent = '';
    ui.equation.textContent = 'Select a CSV file, then click Run.';
    ui.pillar.replaceChildren(new Option('No results', ''));
    ui.pillar.disabled = true;
    ui.saveGraph.disabled = true;
    ui.exportSafe.disabled = true;
    ui.exportUnsafe.disabled = true;
    ui.exportReport.disabled = true;
    drawChart(ui.graph, null);
  }

  async function runAnalysis() {
    if (!sourceFile) {
      setFeedback('Select a CSV file first.', true);
      return;
    }
    ui.run.disabled = true;
    ui.run.textContent = 'Running…';
    clearResults();
    setFeedback('Reading the CSV and fitting the pillar trends…');
    try {
      const csvText = await sourceFile.text();
      results = analyzeCsv(csvText);
      resultById = new Map(results.map((result) => [result.pillarId, result]));
      ui.loaded.textContent = `CSV file loaded: ${sourceFile.name}`;

      const safe = results.filter((result) => result.safetyStatus === 'Safe');
      const unsafe = results.filter((result) => result.safetyStatus === 'Unsafe');
      ui.classification.innerHTML = `${results.length} pillars analyzed — ${safe.length} Safe: ${escapeHtml(safe.map((r) => r.pillarId).join(', ') || 'None')}<br>${unsafe.length} Unsafe: ${escapeHtml(unsafe.map((r) => r.pillarId).join(', ') || 'None')}`;

      ui.pillar.replaceChildren();
      const ordered = [...safe, ...unsafe, ...results.filter((r) => r.safetyStatus === 'Unclassified')];
      for (const result of ordered) {
        ui.pillar.add(new Option(`${result.safetyStatus} — ${result.pillarId}`, result.pillarId));
      }
      ui.pillar.disabled = ordered.length === 0;
      ui.saveGraph.disabled = ordered.length === 0;
      ui.exportReport.disabled = ordered.length === 0;
      ui.exportSafe.disabled = safe.length === 0;
      ui.exportUnsafe.disabled = unsafe.length === 0;

      if (!results.length) {
        ui.equation.textContent = 'No pillar IDs were found in the CSV file.';
        setFeedback('No pillar IDs were found.', true);
        return;
      }
      const first = results[0];
      ui.pillar.value = first.pillarId;
      showResult(first);
      setFeedback(`Analysis complete: ${results.length} pillar${results.length === 1 ? '' : 's'} processed.`);
    } catch (error) {
      setFeedback(error.message || String(error), true);
    } finally {
      ui.run.disabled = !sourceFile;
      ui.run.textContent = 'Run';
    }
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    const input = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (quoted) {
        if (ch === '"' && input[i + 1] === '"') { field += '"'; i++; }
        else if (ch === '"') quoted = false;
        else field += ch;
      } else if (ch === '"' && field.length === 0) quoted = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && input[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.some((part) => part.trim() !== '')) rows.push(row);
        row = [];
      } else field += ch;
    }
    row.push(field);
    if (row.some((part) => part.trim() !== '')) rows.push(row);
    if (quoted) throw new Error('The CSV contains an unclosed quoted field.');
    if (!rows.length) throw new Error('The CSV file is empty.');
    return rows;
  }

  function parseDate(value) {
    const match = String(value).trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (!match) return null;
    const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date;
  }

  function analyzeCsv(text) {
    const rows = parseCsv(text);
    const headers = rows[0].map((value) => value.trim().replace(/^\uFEFF/, ''));
    const indexes = Object.fromEntries(headers.map((name, index) => [name, index]));
    const required = ['ID', 'Date', 'Rate'];
    const missing = required.filter((name) => !(name in indexes));
    if (missing.length) throw new Error(`The CSV must contain ID, Date, and Rate columns. Missing: ${missing.join(', ')}`);

    const records = [];
    const duplicates = new Set();
    const seenPairs = new Set();
    for (let i = 1; i < rows.length; i++) {
      const cells = rows[i];
      const id = String(cells[indexes.ID] ?? '').trim();
      const dateText = String(cells[indexes.Date] ?? '').trim();
      const rateText = String(cells[indexes.Rate] ?? '').trim();
      const date = parseDate(dateText);
      const rate = rateText === '' ? NaN : Number(rateText);
      if (!id || !date || !Number.isFinite(rate)) {
        throw new Error(`Invalid or missing ID, Date, or Rate in CSV row ${i + 1}. Check that dates use dd-mm-yyyy.`);
      }
      const key = `${id}\u0000${date.getTime()}`;
      if (seenPairs.has(key)) duplicates.add(`${id} on ${formatDate(date)}`);
      seenPairs.add(key);
      records.push({ pillarId: id, date, rate });
    }
    if (duplicates.size) throw new Error(`Duplicate ID/date pairs found: ${[...duplicates].join(', ')}`);

    const ids = [...new Set(records.map((record) => record.pillarId))];
    return ids.map((pillarId) => analyzePillar(pillarId, records.filter((record) => record.pillarId === pillarId)));
  }

  function analyzePillar(pillarId, allRows) {
    allRows.sort((a, b) => a.date - b.date);
    const data = allRows.filter((row) => row.rate > 0);
    const result = {
      pillarId,
      data,
      observationsUsed: data.length,
      nonpositiveRatesExcluded: allRows.length - data.length,
      safetyStatus: 'Unclassified',
      slope: NaN,
      intercept: NaN,
      rSquared: NaN,
      firstDate: null,
      lastDate: null,
      lineZeroCrossing: null,
      futureZeroCrossing: null,
      status: 'Insufficient data: need at least two distinct dates'
    };
    if (data.length < 2) return result;

    const firstDate = data[0].date;
    const lastDate = data[data.length - 1].date;
    const x = data.map((row) => (row.date - firstDate) / DAY_MS);
    const y = data.map((row) => 1 / row.rate);
    const xMean = mean(x), yMean = mean(y);
    const denominator = x.reduce((sum, value) => sum + (value - xMean) ** 2, 0);
    const slope = denominator ? x.reduce((sum, value, i) => sum + (value - xMean) * (y[i] - yMean), 0) / denominator : NaN;
    const intercept = yMean - slope * xMean;
    const fitted = x.map((value) => slope * value + intercept);
    const residualSs = y.reduce((sum, value, i) => sum + (value - fitted[i]) ** 2, 0);
    const totalSs = y.reduce((sum, value) => sum + (value - yMean) ** 2, 0);
    const rSquared = totalSs > 0 ? 1 - residualSs / totalSs : NaN;

    result.slope = slope;
    result.intercept = intercept;
    result.rSquared = rSquared;
    result.safetyStatus = slope >= 0 ? 'Safe' : 'Unsafe';
    result.firstDate = firstDate;
    result.lastDate = lastDate;

    const span = Math.max(...x) - Math.min(...x);
    const maxAbs = Math.max(...y.map(Math.abs));
    const flat = Math.abs(slope) * span <= 1e-12 * Math.max(maxAbs, 1e-12);
    if (flat) {
      result.status = 'Flat fit: no finite zero crossing';
      return result;
    }

    const crossingDays = -intercept / slope;
    const crossingMs = firstDate.getTime() + crossingDays * DAY_MS;
    if (!Number.isFinite(crossingMs) || Math.abs(crossingMs) > 8.64e15) {
      result.status = 'Zero crossing outside supported date range';
      return result;
    }
    const crossingDate = new Date(crossingMs);
    result.lineZeroCrossing = crossingDate;
    if (slope > 0) result.status = 'Rising fit: no future zero crossing';
    else if (crossingDate <= lastDate) result.status = 'Zero crossing on/before last survey';
    else {
      result.status = 'Future zero crossing';
      result.futureZeroCrossing = crossingDate;
    }
    return result;
  }

  function mean(values) { return values.reduce((sum, value) => sum + value, 0) / values.length; }
  function formatDate(date) {
    if (!date) return '';
    return `${String(date.getUTCDate()).padStart(2, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${date.getUTCFullYear()}`;
  }
  function formatGeneral(value) {
    if (!Number.isFinite(value)) return 'nan';
    if (value === 0) return '0';
    const abs = Math.abs(value);
    if (abs >= 1e7 || abs < 1e-4) return value.toExponential(6).replace(/\.?0+e/, 'e').replace('e+', 'e');
    return Number(value.toPrecision(7)).toString();
  }
  function formatEquation(result) {
    if (!result.firstDate || !Number.isFinite(result.slope)) return `${result.pillarId} (${result.safetyStatus}): ${result.status}`;
    return `${result.pillarId} (${result.safetyStatus}): 1/Rate = ${formatGeneral(result.slope)} × days + ${formatGeneral(result.intercept)}; days since ${formatDate(result.firstDate)}`;
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function showResult(result) {
    if (!result) return;
    activeResult = result;
    ui.equation.textContent = formatEquation(result);
    drawChart(ui.graph, result);
  }

  function drawChart(canvas, result) {
    const ctx = canvas.getContext('2d');
    const width = canvas.width, height = canvas.height;
    const scale = width / 1400;
    const pxSize = (value) => value * scale;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
    ctx.font = `${pxSize(21)}px Arial, sans-serif`; ctx.fillStyle = '#555'; ctx.textAlign = 'center';
    if (!result) {
      ctx.fillText('Select a CSV file, then click Run', width / 2, height / 2);
      return;
    }

    const left = pxSize(120), right = width - pxSize(45), top = pxSize(82), bottom = height - pxSize(138);
    const plotW = right - left, plotH = bottom - top;
    const data = result.data;
    ctx.font = `bold ${pxSize(28)}px Arial, sans-serif`; ctx.fillStyle = '#111'; ctx.textAlign = 'center';
    ctx.fillText(`Pillar ${result.pillarId} — ${result.safetyStatus}`, width / 2, pxSize(38));
    if (!data.length) {
      ctx.font = `${pxSize(20)}px Arial, sans-serif`; ctx.fillStyle = '#555';
      ctx.fillText('No positive rate observations are available to plot.', width / 2, height / 2);
      return;
    }

    let minX = data[0].date.getTime(), maxX = data[data.length - 1].date.getTime();
    if (result.futureZeroCrossing) maxX = Math.max(maxX, result.futureZeroCrossing.getTime());
    if (maxX === minX) { minX -= DAY_MS / 2; maxX += DAY_MS / 2; }
    const xSpan = maxX - minX;
    const yValues = [REFERENCE_INVERSE_RATE, ...data.map((row) => 1 / row.rate)];
    if (Number.isFinite(result.slope)) {
      yValues.push(result.intercept + result.slope * ((minX - result.firstDate.getTime()) / DAY_MS));
      yValues.push(result.intercept + result.slope * ((Math.min(result.lastDate.getTime(), maxX) - result.firstDate.getTime()) / DAY_MS));
    }
    const yMaxRaw = Math.max(...yValues, 0.25);
    const yMin = 0;
    const yMax = Math.max(0.5, Math.ceil(yMaxRaw / 0.25) * 0.25 + 0.125);
    const px = (dateMs) => left + (dateMs - minX) / xSpan * plotW;
    const py = (value) => bottom - (value - yMin) / (yMax - yMin) * plotH;

    ctx.lineWidth = pxSize(1.4); ctx.font = `${pxSize(21)}px Arial, sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let value = 0; value <= yMax + 1e-9; value = Number((value + 0.25).toFixed(8))) {
      const y = py(value);
      ctx.strokeStyle = '#d9d9d9'; ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      ctx.fillStyle = '#333'; ctx.fillText(value.toFixed(2), left - pxSize(12), y);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let i = 0; i <= 5; i++) {
      const dateMs = minX + xSpan * i / 5;
      const x = px(dateMs);
      ctx.strokeStyle = '#e5e5e5'; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
      ctx.save(); ctx.textAlign = i === 5 ? 'right' : 'center'; ctx.translate(i === 5 ? x - pxSize(6) : x, bottom + pxSize(16)); ctx.rotate(-Math.PI / 6);
      ctx.fillStyle = '#333'; ctx.fillText(formatDate(new Date(dateMs)), 0, 0); ctx.restore();
    }
    ctx.strokeStyle = '#222'; ctx.lineWidth = pxSize(2); ctx.beginPath(); ctx.moveTo(left, top); ctx.lineTo(left, bottom); ctx.lineTo(right, bottom); ctx.stroke();

    const thresholdY = py(REFERENCE_INVERSE_RATE);
    ctx.save(); ctx.strokeStyle = 'red'; ctx.lineWidth = pxSize(2.5); ctx.setLineDash([pxSize(11), pxSize(8)]);
    ctx.beginPath(); ctx.moveTo(left, thresholdY); ctx.lineTo(right, thresholdY); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#111'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.font = `${pxSize(20)}px Arial, sans-serif`;
    ctx.fillText(`THRESHOLD RATE = ${REFERENCE_RATE} mm/day`, left + pxSize(10), thresholdY - pxSize(6));
    const zeroY = py(0); ctx.strokeStyle = '#111'; ctx.lineWidth = pxSize(2); ctx.beginPath(); ctx.moveTo(left, zeroY); ctx.lineTo(right, zeroY); ctx.stroke();

    if (Number.isFinite(result.slope)) {
      ctx.strokeStyle = 'darkorange'; ctx.lineWidth = pxSize(3); ctx.beginPath();
      data.forEach((row, index) => {
        const fitted = result.slope * ((row.date.getTime() - result.firstDate.getTime()) / DAY_MS) + result.intercept;
        if (index === 0) ctx.moveTo(px(row.date.getTime()), py(fitted)); else ctx.lineTo(px(row.date.getTime()), py(fitted));
      });
      ctx.stroke();
      if (result.futureZeroCrossing) {
        const lastY = result.slope * ((result.lastDate.getTime() - result.firstDate.getTime()) / DAY_MS) + result.intercept;
        ctx.save(); ctx.strokeStyle = 'darkorange'; ctx.lineWidth = pxSize(3); ctx.setLineDash([pxSize(10), pxSize(8)]);
        ctx.beginPath(); ctx.moveTo(px(result.lastDate.getTime()), py(lastY)); ctx.lineTo(px(result.futureZeroCrossing.getTime()), py(0)); ctx.stroke(); ctx.restore();
        const crossX = px(result.futureZeroCrossing.getTime());
        ctx.strokeStyle = 'crimson'; ctx.lineWidth = pxSize(4); ctx.beginPath();
        ctx.moveTo(crossX - pxSize(10), zeroY - pxSize(10)); ctx.lineTo(crossX + pxSize(10), zeroY + pxSize(10));
        ctx.moveTo(crossX + pxSize(10), zeroY - pxSize(10)); ctx.lineTo(crossX - pxSize(10), zeroY + pxSize(10)); ctx.stroke();
        ctx.fillStyle = 'crimson'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.font = `${pxSize(21)}px Arial, sans-serif`;
        ctx.fillText(`Probable failure date: ${formatDate(result.futureZeroCrossing)}`, Math.min(right, crossX - pxSize(12)), zeroY - pxSize(30));
      }
    }
    for (const row of data) {
      const x = px(row.date.getTime()), y = py(1 / row.rate);
      ctx.beginPath(); ctx.arc(x, y, pxSize(8), 0, Math.PI * 2); ctx.fillStyle = 'royalblue'; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = pxSize(1.5); ctx.stroke();
    }

    // Keep the plot frame and every chart annotation proportional in screen and export images.
    ctx.save(); ctx.setLineDash([]); ctx.strokeStyle = '#111'; ctx.lineWidth = pxSize(3);
    ctx.strokeRect(left, top, plotW, plotH); ctx.restore();

    ctx.save(); ctx.fillStyle = '#111'; ctx.font = `${pxSize(27)}px Arial, sans-serif`; ctx.textAlign = 'center';
    ctx.fillText('Date (dd-mm-yyyy)', left + plotW / 2, height - pxSize(32));
    ctx.translate(pxSize(27), top + plotH / 2); ctx.rotate(-Math.PI / 2); ctx.fillText('1 / Rate', 0, 0); ctx.restore();
    drawLegend(ctx, result, { left, right, top }, scale);
  }

  function drawLegend(ctx, result, plot, scale) {
    const size = (value) => value * scale;
    const items = [{ label: 'Observed 1/Rate', color: 'royalblue', shape: 'dot' }];
    if (Number.isFinite(result?.slope)) items.push({ label: `Best-fit line (R² = ${Number.isFinite(result.rSquared) ? result.rSquared.toFixed(3) : 'nan'})`, color: 'darkorange', shape: 'line' });
    if (result?.futureZeroCrossing) items.push({ label: 'Linear extrapolation', color: 'darkorange', shape: 'dash' });
    items.push({ label: '1 / Rate = 0.33', color: 'red', shape: 'dash' });
    ctx.font = `${size(20)}px Arial, sans-serif`;
    const padX = size(16), padY = size(14), swatchWidth = size(36), rowHeight = size(34);
    const labelWidth = Math.max(...items.map((item) => ctx.measureText(item.label).width));
    const boxWidth = padX * 2 + swatchWidth + size(10) + labelWidth;
    const boxHeight = padY * 2 + items.length * rowHeight;
    const boxX = plot.right - boxWidth - size(12);
    const boxY = plot.top + size(12);
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.strokeStyle = '#bdbdbd'; ctx.lineWidth = size(1.4);
    ctx.fillRect(boxX, boxY, boxWidth, boxHeight); ctx.strokeRect(boxX, boxY, boxWidth, boxHeight);
    for (const item of items) {
      const y = boxY + padY + items.indexOf(item) * rowHeight + rowHeight / 2;
      const x = boxX + padX;
      if (item.shape === 'dot') { ctx.fillStyle = item.color; ctx.beginPath(); ctx.arc(x + size(9), y, size(8), 0, 2 * Math.PI); ctx.fill(); }
      else {
        ctx.save(); ctx.strokeStyle = item.color; ctx.lineWidth = size(4);
        if (item.shape === 'dash') ctx.setLineDash([size(7), size(5)]);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + size(26), y); ctx.stroke(); ctx.restore();
      }
      ctx.fillStyle = '#222'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(item.label, x + swatchWidth + size(10), y);
    }
    ctx.restore();
  }

  function renderHighRes(result, width = 1800) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.round(width * 0.52);
    drawChart(canvas, result);
    return canvas;
  }

  async function saveCurrentGraph() {
    if (!activeResult) return;
    const fileName = `Pillar_${safeFileName(activeResult.pillarId)}.jpg`;
    try {
      const handle = await chooseSaveLocation(fileName, 'image/jpeg', ['.jpg', '.jpeg'], 'JPEG image');
      const blob = await canvasBlob(renderHighRes(activeResult, 3000), 'image/jpeg', 0.95);
      await saveBlob(blob, fileName, handle);
      setFeedback(handle ? `Graph saved: ${fileName}` : `Graph downloaded: ${fileName}`);
    } catch (error) {
      if (error.name === 'AbortError') setFeedback('Graph save cancelled.');
      else setFeedback(`Could not save graph: ${error.message}`, true);
    }
  }

  async function exportCategory(classification) {
    const filtered = results.filter((result) => result.safetyStatus === classification);
    if (!filtered.length) { setFeedback(`There are no ${classification.toLowerCase()} pillar graphs to export.`, true); return; }
    if (typeof JSZip === 'undefined') { setFeedback('The Word export library did not load. Check your internet connection and refresh.', true); return; }
    const title = classification === 'Safe' ? 'Safe Pillar Graphs' : 'Unsafe pillar Graphs';
    const fileName = `${title.replace(/[^A-Za-z0-9]+/g, '_')}.docx`;
    try {
      const handle = await chooseSaveLocation(fileName, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ['.docx'], 'Word document');
      const blob = await createGraphDocument(filtered, title);
      await saveBlob(blob, fileName, handle);
      setFeedback(`Saved ${filtered.length} ${classification.toLowerCase()} pillar graphs to ${fileName}.`);
    } catch (error) {
      if (error.name === 'AbortError') setFeedback('Graph document save cancelled.');
      else setFeedback(`Could not export the Word file: ${error.message}`, true);
    }
  }

  async function createGraphDocument(items, title) {
    const zip = new JSZip();
    const imageRels = [];
    const tableRows = [];
    const widthEmu = 2743200;
    const heightEmu = Math.round(widthEmu * 5.2 / 10);
    for (let rowStart = 0; rowStart < items.length; rowStart += 2) {
      const cells = [];
      for (let col = 0; col < 2; col++) {
        const index = rowStart + col;
        let content = '<w:p/>';
        if (index < items.length) {
          const item = items[index];
          const imageName = `graph_${String(index + 1).padStart(3, '0')}.png`;
          const relId = `rId${index + 1}`;
          const png = await canvasBlob(renderHighRes(item, 1800), 'image/png');
          zip.file(`word/media/${imageName}`, await png.arrayBuffer());
          imageRels.push(`<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${imageName}"/>`);
          const alt = xmlEscape(`Pillar ${item.pillarId} graph`);
          content = `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${widthEmu}" cy="${heightEmu}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${index + 1}" name="${alt}" descr="${alt}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${index + 1}" name="${alt}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
        }
        cells.push(`<w:tc><w:tcPr><w:tcW w:w="4513" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${content}</w:tc>`);
      }
      tableRows.push(`<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.join('')}</w:tr>`);
    }
    const titleXml = xmlEscape(title);
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body><w:p><w:pPr><w:jc w:val="center"/><w:keepNext/><w:spacing w:after="120"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t>${titleXml}</w:t></w:r></w:p><w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblLayout w:type="fixed"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="4513"/><w:gridCol w:w="4513"/></w:tblGrid>${tableRows.join('')}</w:tbl><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
    const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    const documentRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${imageRels.join('')}</Relationships>`;
    zip.file('[Content_Types].xml', contentTypes);
    zip.file('_rels/.rels', rootRels);
    zip.file('word/document.xml', documentXml);
    zip.file('word/_rels/document.xml.rels', documentRels);
    return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
  }

  async function exportReport() {
    if (!results.length) return;
    if (typeof ExcelJS === 'undefined') { setFeedback('Excel export library did not load. Check your internet connection and refresh.', true); return; }
    const fileName = 'pillar_failure_prediction_report.xlsx';
    try {
      const handle = await chooseSaveLocation(fileName, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ['.xlsx'], 'Excel workbook');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Prediction Report');
      const columns = [
        ['pillarId', 'ID'], ['safetyStatus', 'Classification'], ['observationsUsed', 'Observations used'],
        ['slope', 'Slope'], ['intercept', 'Intercept'], ['rSquared', 'R²'],
        ['firstDate', 'First fit date'], ['lastDate', 'Last fit date'],
        ['futureZeroCrossing', 'Future zero-crossing date'], ['status', 'Status']
      ];
      sheet.columns = columns.map(([key, header]) => ({ key, header }));
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
      sheet.getRow(1).height = 22;
      sheet.getRow(1).eachCell((cell) => {
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0070C0' } };
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
        cell.border = thinBorder();
      });
      for (const result of results) {
        const row = sheet.addRow({
          pillarId: result.pillarId,
          safetyStatus: result.safetyStatus,
          observationsUsed: result.observationsUsed,
          slope: Number.isFinite(result.slope) ? result.slope : null,
          intercept: Number.isFinite(result.intercept) ? result.intercept : null,
          rSquared: Number.isFinite(result.rSquared) ? result.rSquared : null,
          firstDate: formatDate(result.firstDate),
          lastDate: formatDate(result.lastDate),
          futureZeroCrossing: formatDate(result.futureZeroCrossing),
          status: result.status
        });
        row.eachCell({ includeEmpty: true }, (cell) => {
          cell.font = { name: 'Calibri', size: 11 };
          cell.alignment = { horizontal: 'left', vertical: 'middle' };
          cell.border = thinBorder();
        });
      }
      sheet.columns.forEach((column) => {
        let max = 0;
        column.eachCell({ includeEmpty: true }, (cell) => { max = Math.max(max, String(cell.value ?? '').length); });
        column.width = max + 2;
      });
      const buffer = await workbook.xlsx.writeBuffer();
      await saveBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName, handle);
      setFeedback(handle ? `Formatted Excel report saved: ${fileName}` : `Formatted Excel report downloaded: ${fileName}`);
    } catch (error) {
      if (error.name === 'AbortError') setFeedback('Report save cancelled.');
      else setFeedback(`Could not export the Excel report: ${error.message}`, true);
    }
  }

  function thinBorder() {
    const edge = { style: 'thin', color: { argb: 'FF000000' } };
    return { top: edge, left: edge, bottom: edge, right: edge };
  }
  function xmlEscape(value) {
    return String(value).replace(/[<>&"']/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[ch]));
  }
  function safeFileName(value) {
    return String(value).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'pillar';
  }
  function canvasBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not create the image file.')), type, quality));
  }
  async function chooseSaveLocation(name, mimeType, extensions, description) {
    if (typeof window.showSaveFilePicker !== 'function') return null;
    return window.showSaveFilePicker({ suggestedName: name, types: [{ description, accept: { [mimeType]: extensions } }] });
  }
  async function saveBlob(blob, name, handle) {
    if (handle) {
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return;
    }
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

})();
