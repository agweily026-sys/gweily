export function downloadJsonFile(filename: string, data: unknown): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerDownload(filename, blob);
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  let str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  // Formula-injection safety prefix
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsvFile(
  filename: string,
  rows: Record<string, unknown>[],
  headers?: string[]
): void {
  if (rows.length === 0) {
    const empty = new Blob(['\uFEFF'], { type: 'text/csv;charset=utf-8' });
    triggerDownload(filename, empty);
    return;
  }
  const cols = headers && headers.length > 0 ? headers : Object.keys(rows[0]);
  const lines = [
    cols.map(escapeCsvCell).join(','),
    ...rows.map((r) => cols.map((c) => escapeCsvCell(r[c])).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  triggerDownload(filename, blob);
}

function triggerDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
