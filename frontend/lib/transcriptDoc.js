/**
 * Builds a Word document (.doc, Word-compatible HTML) for an AI call: header, summary, answers,
 * and the transcript as a chat — AI agent on the left, customer on the right.
 * Runs in the browser with no extra dependency.
 */
const AGENT_RE = /^(agent|ai|assistant|bot)$/i;
const LINE_RE = /^(Agent|AI|Assistant|Bot|Customer|User)\s*:\s*(.*)$/i;

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/\n/g, '<br>');

export function parseTranscript(transcript) {
  return String(transcript || '').split('\n').filter((l) => l.trim()).map((line) => {
    const m = line.match(LINE_RE);
    if (!m) return { who: 'note', text: line.trim() };
    return { who: AGENT_RE.test(m[1]) ? 'agent' : 'customer', text: m[2] };
  });
}

function chatRows(lines) {
  return lines.map(({ who, text }) => {
    if (who === 'note') {
      return `<tr><td colspan="2" style="padding:4pt 0;text-align:center;color:#64748b;font-size:9pt;font-style:italic">${esc(text)}</td></tr>`;
    }
    const agent = who === 'agent';
    const bubble = `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;${agent ? '' : 'margin-left:auto;'}">
      <tr><td style="padding:6pt 9pt;border:1pt solid ${agent ? '#cbd5e1' : '#5B3FD6'};background:${agent ? '#F1F5F9' : '#5B3FD6'};color:${agent ? '#1e293b' : '#ffffff'}">
        <p style="margin:0 0 2pt 0;font-size:8pt;font-weight:bold;letter-spacing:.5pt;color:${agent ? '#5B3FD6' : '#E0DAFF'}">${agent ? 'AI AGENT' : 'CUSTOMER'}</p>
        <p style="margin:0;font-size:10.5pt;line-height:1.35">${esc(text)}</p>
      </td></tr></table>`;
    return agent
      ? `<tr><td width="65%" valign="top" style="padding:3pt 0">${bubble}</td><td width="35%"></td></tr>`
      : `<tr><td width="35%"></td><td width="65%" valign="top" align="right" style="padding:3pt 0">${bubble}</td></tr>`;
  }).join('\n');
}

function callSection(call, { answerLabels = [], formatDate = (d) => d } = {}) {
  const name = call.lead_name || `Lead #${call.lead_id}`;
  const when = call.started_at || call.created_at;
  const meta = [
    call.website_name || call.website_code,
    call.to_phone,
    when && formatDate(when),
    call.duration_seconds != null && `${Math.floor(call.duration_seconds / 60)}m ${String(call.duration_seconds % 60).padStart(2, '0')}s`,
    call.outcome_label,
  ].filter(Boolean).map(esc).join(' &nbsp;·&nbsp; ');
  const answers = answerLabels.filter(([k]) => call.answers?.[k]);
  const lines = parseTranscript(call.transcript);

  return `
  <h1>AI call with ${esc(name)}</h1>
  <p style="margin:0;color:#64748b;font-size:9.5pt">${meta}</p>
  ${call.summary ? `<h2>Summary</h2><p style="line-height:1.45">${esc(call.summary)}</p>` : ''}
  ${answers.length ? `<h2>Answers</h2><table cellpadding="4" style="border-collapse:collapse;width:100%">${answers.map(([k, l]) =>
    `<tr><td width="35%" style="border:1pt solid #E2E8F0;background:#F8FAFC;color:#64748b;font-size:10pt">${esc(l)}</td><td style="border:1pt solid #E2E8F0;font-size:10pt"><b>${esc(call.answers[k])}</b></td></tr>`).join('')}</table>` : ''}
  ${lines.length ? `<h2>Transcript</h2><table cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;width:100%">${chatRows(lines)}</table>` : ''}`;
}

/** One document; each call starts on a new page. */
export function buildCallsDocHtml(calls, opts = {}) {
  const title = opts.title || 'AI call transcripts';
  const pageBreak = '<br clear="all" style="page-break-before:always;mso-break-type:page-break">';
  const body = calls.map((c) => callSection(c, opts)).join(`\n${pageBreak}\n`);
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${esc(title)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>
  @page { size: A4; margin: 2cm 1.8cm; }
  body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; color: #1e293b; }
  h1 { font-size: 18pt; margin: 0 0 4pt 0; color: #160E33; }
  h2 { font-size: 11pt; margin: 16pt 0 6pt 0; color: #5B3FD6; text-transform: uppercase; letter-spacing: 1pt; border-bottom: 1pt solid #E2E8F0; padding-bottom: 3pt; }
</style></head>
<body>
${body}
</body></html>`;
}

export const buildCallDocHtml = (call, opts) => buildCallsDocHtml([call], opts);

const safe = (s) => String(s || '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');

function saveDoc(html, name) {
  const blob = new Blob(['﻿', html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCallDoc(call, opts) {
  const date = String(call.started_at || call.created_at || '').slice(0, 10);
  saveDoc(buildCallDocHtml(call, opts), `${safe(call.website_code || 'call')}-${safe(call.lead_name || `lead-${call.lead_id}`)}-${date}-transcript.doc`);
}

/** All calls in one .doc, one person per page. */
export function downloadCallsDoc(calls, { fileLabel = 'calls', ...opts } = {}) {
  const today = new Date().toISOString().slice(0, 10);
  saveDoc(buildCallsDocHtml(calls, opts), `${safe(fileLabel)}-transcripts-${today}.doc`);
}
