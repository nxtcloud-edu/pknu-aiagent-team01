const MAX_FILE_BYTES = 10 * 1024 * 1024;
class PageLimitError extends Error {}

async function readWord(bytes) {
  const { unzipSync } = await import('fflate');
  // 본문만 풀고 첨부 이미지와 외부 참조는 읽지 않는다.
  const path = 'word/document.xml';
  const files = unzipSync(bytes, {
    filter: entry => entry.name === path && entry.originalSize <= MAX_FILE_BYTES,
  });
  if (!files[path]) throw new Error('Invalid DOCX');
  const xml = new TextDecoder().decode(files[path]);
  if (xml.includes('<!DOCTYPE')) throw new Error('Invalid XML');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.documentElement.localName !== 'document') throw new Error('Invalid Word document');
  const ns = doc.documentElement.namespaceURI;
  const text = [];
  for (const node of doc.getElementsByTagNameNS(ns, '*')) {
    switch (node.localName) {
      case 't': text.push(node.textContent); break;
      case 'tab': text.push('\t'); break;
      case 'p': case 'br': case 'cr': text.push('\n'); break;
    }
  }
  return text.join('');
}

async function readPdf(bytes) {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data: bytes, isEvalSupported: false });
  try {
    const document = await task.promise;
    if (document.numPages > 100) throw new PageLimitError();
    const pages = [];
    for (let i = 1; i <= document.numPages; i++) {
      const page = await document.getPage(i);
      const { items } = await page.getTextContent();
      pages.push(items.map(item => item.str + (item.hasEOL ? '\n' : '')).join(''));
      page.cleanup();
    }
    return pages.join('\n');
  } finally {
    await task.destroy();
  }
}

export async function readResume(file) {
  if (!/\.(pdf|docx)$/i.test(file.name)) throw new Error('PDF 또는 Word(.docx) 파일을 선택해 주세요. 구형 .doc 파일은 .docx로 다시 저장해 주세요.');
  if (file.size > MAX_FILE_BYTES) throw new Error('10MB 이하의 파일을 선택해 주세요.');
  const pdf = /\.pdf$/i.test(file.name);
  let text;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    text = await (pdf ? readPdf(bytes) : readWord(bytes));
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error('암호가 없는 PDF를 선택해 주세요.');
    if (error instanceof PageLimitError) throw new Error('100페이지 이하의 PDF를 선택해 주세요.');
    throw new Error('파일을 읽지 못했습니다. 파일 형식과 암호 설정을 확인하거나 직접 입력해 주세요.');
  }
  text = text.replace(/\0/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) throw new Error('텍스트를 찾지 못했습니다. 스캔본은 문자 인식 후 저장하거나 직접 입력해 주세요.');
  return text;
}
