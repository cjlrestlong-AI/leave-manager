/** 觸發瀏覽器下載 */
export function downloadBlob(filename: string, content: string, mime = 'application/json'): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // 讓瀏覽器有時間開始下載再回收
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJSON(filename: string, data: unknown): void {
  downloadBlob(filename, JSON.stringify(data, null, 2), 'application/json');
}

function escapeCSVCell(val: string | number | null | undefined): string {
  const s = val == null ? '' : String(val);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** 匯出 CSV（附帶 UTF-8 BOM，讓 Excel 開啟繁體中文不亂碼） */
export function downloadCSV(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const lines = [
    headers.map(escapeCSVCell).join(','),
    ...rows.map((r) => r.map(escapeCSVCell).join(',')),
  ];
  downloadBlob(filename, `\uFEFF${lines.join('\r\n')}`, 'text/csv');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 往下走 fallback */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
