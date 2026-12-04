/**
 * CivicVote — Pure Vanilla JS CSV Parser & Exporter (RFC-4180 Compliant)
 * File: js/csv.js
 */
(function (global) {
  'use strict';

  function parseCSV(text) {
    const rows = [];
    let currentRow = [];
    let currentVal = '';
    let inQuotes = false;

    const clean = String(text || '').replace(/^\uFEFF/, ''); // Strip UTF-8 BOM

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          currentVal += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          currentVal += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          currentRow.push(currentVal.trim());
          currentVal = '';
        } else if (ch === '\r' && next === '\n') {
          currentRow.push(currentVal.trim());
          if (currentRow.some((cell) => cell !== '')) rows.push(currentRow);
          currentRow = [];
          currentVal = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          currentRow.push(currentVal.trim());
          if (currentRow.some((cell) => cell !== '')) rows.push(currentRow);
          currentRow = [];
          currentVal = '';
        } else {
          currentVal += ch;
        }
      }
    }

    if (currentVal.length > 0 || currentRow.length > 0) {
      currentRow.push(currentVal.trim());
      if (currentRow.some((cell) => cell !== '')) rows.push(currentRow);
    }

    if (rows.length < 2) return [];

    const headers = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'));
    return rows.slice(1).map((vals) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = vals[idx] !== undefined ? vals[idx] : '';
      });
      return obj;
    });
  }

  function escapeCell(value) {
    const str = value === null || value === undefined ? '' : String(value);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function downloadCSV(filename, headers, rows) {
    const lines = [
      headers.map(escapeCell).join(','),
      ...rows.map((row) => row.map(escapeCell).join(','))
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  global.CSVUtils = {
    parseCSV,
    downloadCSV
  };
})(window);
